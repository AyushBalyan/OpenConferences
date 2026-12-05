'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  fetchAssignments,
  fetchBids,
  fetchConference,
  fetchMembers,
  fetchAllPaperSummaries,
  fetchReviewRounds,
} from '@/lib/api-client';
import { resolveActiveReviewRound } from '@/lib/review-rounds';
import type { BidValue, ReviewerAssignmentDto, ReviewRoundDto } from '@/lib/review-types';

export type BidRow = {
  paperId: string;
  paperTitle: string;
  paperSubmittedAt?: string | null;
  submissionNumber?: string | null;
  reviewerUserId: string;
  reviewerName: string;
  reviewerEmail: string;
  value: BidValue;
};

export const BID_RANK: Record<BidValue, number> = {
  EAGER: 0,
  YES: 1,
  MAYBE: 2,
  NO: 3,
  CONFLICT: 4,
};

type AssignmentsWorkspaceValue = {
  conferenceId: string;
  conferenceName: string;
  conferenceReviewDueAt: string | null;
  rounds: ReviewRoundDto[];
  roundId: string;
  setRoundId: (roundId: string) => void;
  selectedRound: ReviewRoundDto | undefined;
  assignments: (ReviewerAssignmentDto & {
    paperTitle?: string;
    paperSubmittedAt?: string | null;
    submissionNumber?: string | null;
    reviewerName?: string;
    reviewerEmail?: string;
    bidValue?: string | null;
    reviewProgress?: 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED';
  })[];
  bids: BidRow[];
  papers: { id: string; title: string; submissionNumber?: string | null }[];
  reviewers: { userId: string; name: string; email: string }[];
  assignmentKeys: Set<string>;
  bidsByPaper: { title: string; paperId: string; bids: BidRow[] }[];
  papersWithoutBids: { id: string; title: string; submissionNumber?: string | null }[];
  canCopyFromPrevious: boolean;
  loading: boolean;
  error: string | null;
  message: string | null;
  setError: (error: string | null) => void;
  setMessage: (message: string | null) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  refresh: () => Promise<void>;
  onRoundChange: (roundId: string) => Promise<void>;
  prefillAssignment: (paperId: string, reviewerUserId: string) => void;
  selectedPaper: string;
  setSelectedPaper: (paperId: string) => void;
  selectedReviewer: string;
  setSelectedReviewer: (reviewerUserId: string) => void;
  bidForReviewer: (paperId: string, reviewerUserId: string) => BidValue | undefined;
};

const AssignmentsWorkspaceContext = createContext<AssignmentsWorkspaceValue | null>(null);

export function useAssignmentsWorkspace() {
  const context = useContext(AssignmentsWorkspaceContext);
  if (!context) {
    throw new Error('useAssignmentsWorkspace must be used within AssignmentsWorkspaceProvider');
  }
  return context;
}

export function AssignmentsWorkspaceProvider({
  conferenceId,
  children,
}: {
  conferenceId: string;
  children: React.ReactNode;
}) {
  const [conferenceName, setConferenceName] = useState('');
  const [conferenceReviewDueAt, setConferenceReviewDueAt] = useState<string | null>(null);
  const [rounds, setRounds] = useState<ReviewRoundDto[]>([]);
  const [roundId, setRoundId] = useState('');
  const [assignments, setAssignments] = useState<AssignmentsWorkspaceValue['assignments']>([]);
  const [bids, setBids] = useState<BidRow[]>([]);
  const [papers, setPapers] = useState<
    { id: string; title: string; submissionNumber?: string | null }[]
  >([]);
  const [reviewers, setReviewers] = useState<{ userId: string; name: string; email: string }[]>([]);
  const [selectedPaper, setSelectedPaper] = useState('');
  const [selectedReviewer, setSelectedReviewer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const assignmentKeys = useMemo(
    () => new Set(assignments.map((a) => `${a.paperId}:${a.reviewerUserId}`)),
    [assignments],
  );

  const bidsByPaper = useMemo(() => {
    const grouped = new Map<string, { title: string; bids: BidRow[] }>();
    for (const bid of bids) {
      const entry = grouped.get(bid.paperId);
      if (entry) {
        entry.bids.push(bid);
      } else {
        grouped.set(bid.paperId, { title: bid.paperTitle, bids: [bid] });
      }
    }

    return [...grouped.values()]
      .map(({ title, bids: paperBids }) => ({
        title,
        paperId: paperBids[0]?.paperId ?? '',
        bids: [...paperBids].sort((a, b) => BID_RANK[a.value] - BID_RANK[b.value]),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [bids]);

  const papersWithoutBids = useMemo(() => {
    const paperIdsWithBids = new Set(bids.map((b) => b.paperId));
    return papers.filter((p) => !paperIdsWithBids.has(p.id));
  }, [bids, papers]);

  const selectedRound = rounds.find((round) => round.id === roundId);
  const canCopyFromPrevious =
    selectedRound != null &&
    selectedRound.roundNumber > 1 &&
    selectedRound.reviewStage !== 'DECIDED' &&
    selectedRound.reviewStage !== 'REVISION_REQUESTED';

  const refresh = useCallback(async () => {
    const [conference, roundList, paperList, members, bidList] = await Promise.all([
      fetchConference(conferenceId),
      fetchReviewRounds(conferenceId),
      fetchAllPaperSummaries(conferenceId),
      fetchMembers(conferenceId, 'REVIEWER'),
      fetchBids(conferenceId),
    ]);

    setConferenceName(conference.name);
    setConferenceReviewDueAt(conference.reviewDueAt ?? null);
    setPapers(
      paperList
        .filter((p) => p.status !== 'DRAFT' && !p.status.startsWith('WITHDRAWN'))
        .map((p) => ({ id: p.id, title: p.title, submissionNumber: p.submissionNumber })),
    );
    setReviewers(members.map((m) => ({ userId: m.userId, name: m.name, email: m.email })));
    setBids(
      bidList.map((b) => ({
        paperId: b.paperId,
        paperTitle: b.paperTitle ?? b.paperId,
        paperSubmittedAt: b.paperSubmittedAt,
        submissionNumber: b.submissionNumber,
        reviewerUserId: b.reviewerUserId,
        reviewerName: b.reviewerName ?? 'Unknown reviewer',
        reviewerEmail: b.reviewerEmail ?? '',
        value: b.value,
      })),
    );
    setRounds(roundList);

    const activeRound = resolveActiveReviewRound(roundList);
    if (activeRound) {
      setRoundId(activeRound.id);
      const data = await fetchAssignments(conferenceId, activeRound.id);
      setAssignments(data);
    } else {
      setRoundId('');
      setAssignments([]);
    }
    setError(null);
  }, [conferenceId]);

  const onRoundChange = useCallback(
    async (nextRoundId: string) => {
      setRoundId(nextRoundId);
      if (!nextRoundId) {
        setAssignments([]);
        return;
      }
      const data = await fetchAssignments(conferenceId, nextRoundId);
      setAssignments(data);
    },
    [conferenceId],
  );

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [refresh]);

  function bidForReviewer(paperId: string, reviewerUserId: string) {
    return bids.find((b) => b.paperId === paperId && b.reviewerUserId === reviewerUserId)?.value;
  }

  function prefillAssignment(paperId: string, reviewerUserId: string) {
    setSelectedPaper(paperId);
    setSelectedReviewer(reviewerUserId);
  }

  const value: AssignmentsWorkspaceValue = {
    conferenceId,
    conferenceName,
    conferenceReviewDueAt,
    rounds,
    roundId,
    setRoundId,
    selectedRound,
    assignments,
    bids,
    papers,
    reviewers,
    assignmentKeys,
    bidsByPaper,
    papersWithoutBids,
    canCopyFromPrevious,
    loading,
    error,
    message,
    setError,
    setMessage,
    busy,
    setBusy,
    refresh,
    onRoundChange,
    prefillAssignment,
    selectedPaper,
    setSelectedPaper,
    selectedReviewer,
    setSelectedReviewer,
    bidForReviewer,
  };

  return (
    <AssignmentsWorkspaceContext.Provider value={value}>
      {children}
    </AssignmentsWorkspaceContext.Provider>
  );
}
