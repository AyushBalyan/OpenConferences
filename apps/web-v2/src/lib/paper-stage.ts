/**
 * Where a paper is and the one thing its author has to do next, worked out
 * from what the API returns. The paper page draws its steps strip and its
 * "next step" card from this and nothing else
 * (docs/redesign/INFORMATION_ARCHITECTURE.md, section 3).
 */

export type Outcome = 'ACCEPT' | 'REJECT' | 'MINOR_REVISION' | 'MAJOR_REVISION';

export interface StageFacts {
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'DECISION_MADE'
    | 'CAMERA_READY'
    | 'WITHDRAWN'
    | 'WITHDRAWN_NONPAYMENT';
  /** The newest decision that was sent to the authors, if any. */
  decision: { outcome: Outcome; roundId: string } | null;
  /** The paper's newest review cycle. */
  latestCycleId: string | null;
  revisionDueAt: string | null;
  finalVersionDueAt: string | null;
  /** True when a clean final version has been uploaded. */
  finalVersionIn: boolean;
  /** True when the authors may write or change a response to the reviews now. */
  responseOpen: boolean;
  responseDueAt: string | null;
  /** The paper's registration, when the registration module is on and one exists. */
  registration: { status: string; deadlineAt: string | null } | null;
  modules: { revisions: boolean; finalVersions: boolean; registration: boolean };
  now: Date;
}

export type SectionId =
  | 'decision'
  | 'revision'
  | 'response'
  | 'registration'
  | 'final-version'
  | 'reviews'
  | 'submission';

export interface Step {
  key: 'submitted' | 'review' | 'decision' | 'revise' | 'register' | 'final';
  label: string;
  state: 'done' | 'now' | 'later';
}

export interface NextStep {
  title: string;
  text: string;
  /** The section that does it, and the words on the button that jumps there. */
  action: { section: SectionId; label: string } | null;
  dueAt: string | null;
  tone: 'attention' | 'good' | 'late' | 'plain';
}

const PAID = ['PAID', 'AWAITING_VERIFICATION'];
const REGISTRATION_OVER = ['CANCELLED', 'REFUNDED', 'DISCARDED_NONPAYMENT'];

function passed(iso: string | null, now: Date): boolean {
  return iso !== null && new Date(iso).getTime() < now.getTime();
}

export function isWithdrawn(facts: Pick<StageFacts, 'status'>): boolean {
  return facts.status === 'WITHDRAWN' || facts.status === 'WITHDRAWN_NONPAYMENT';
}

/** A revision was asked for and has not been uploaded yet. */
export function revisionPending(facts: StageFacts): boolean {
  const asked =
    facts.decision?.outcome === 'MINOR_REVISION' || facts.decision?.outcome === 'MAJOR_REVISION';
  // Uploading the revision opens the next review cycle, so the decision then
  // belongs to an earlier cycle than the paper's newest.
  const uploaded =
    asked && facts.latestCycleId !== null && facts.decision?.roundId !== facts.latestCycleId;
  return asked && !uploaded && facts.modules.revisions && facts.status === 'UNDER_REVIEW';
}

/** The decision that stands now: a "revise" stops standing once the revision is back in review. */
function standing(facts: StageFacts): Outcome | null {
  if (!facts.decision) return null;
  const { outcome } = facts.decision;
  if (outcome === 'ACCEPT' || outcome === 'REJECT') return outcome;
  return revisionPending(facts) ? outcome : null;
}

export function isAccepted(facts: StageFacts): boolean {
  return (
    facts.decision?.outcome === 'ACCEPT' &&
    (facts.status === 'DECISION_MADE' || facts.status === 'CAMERA_READY')
  );
}

export function needsRegistration(facts: StageFacts): boolean {
  return (
    isAccepted(facts) &&
    facts.modules.registration &&
    facts.registration !== null &&
    !PAID.includes(facts.registration.status) &&
    !REGISTRATION_OVER.includes(facts.registration.status)
  );
}

export function needsFinalVersion(facts: StageFacts): boolean {
  return isAccepted(facts) && facts.modules.finalVersions && !facts.finalVersionIn;
}

/** The strip of steps across the top of the paper page. */
export function stepsFor(facts: StageFacts): Step[] {
  const outcome = standing(facts);
  const revising = revisionPending(facts);
  const accepted = isAccepted(facts);
  const decided = outcome === 'ACCEPT' || outcome === 'REJECT';
  const steps: Step[] = [
    { key: 'submitted', label: 'Submitted', state: 'done' },
    { key: 'review', label: 'In review', state: decided || revising ? 'done' : 'now' },
  ];
  if (revising) steps.push({ key: 'revise', label: 'Revise', state: 'now' });
  steps.push({
    key: 'decision',
    label: 'Decision',
    state: decided ? 'done' : 'later',
  });
  if (accepted && facts.modules.registration && facts.registration) {
    steps.push({
      key: 'register',
      label: 'Register',
      state: needsRegistration(facts) ? 'now' : 'done',
    });
  }
  if (accepted && facts.modules.finalVersions) {
    steps.push({
      key: 'final',
      label: 'Final version',
      state: needsFinalVersion(facts) ? 'now' : 'done',
    });
  }
  return steps;
}

/** The single thing to do now, or a plain statement that there is nothing to do. */
export function nextStepFor(facts: StageFacts): NextStep {
  const nothing = (title: string, text: string, tone: NextStep['tone'] = 'plain'): NextStep => ({
    title,
    text,
    action: null,
    dueAt: null,
    tone,
  });

  if (facts.status === 'WITHDRAWN')
    return nothing('This paper was withdrawn', 'There is nothing more to do.', 'late');
  if (facts.status === 'WITHDRAWN_NONPAYMENT')
    return nothing(
      'This paper was withdrawn',
      'Its registration was not paid in time. Write to the organisers if this is a mistake.',
      'late',
    );

  if (facts.responseOpen && (!facts.decision || facts.decision.roundId !== facts.latestCycleId))
    return {
      title: 'Respond to the reviews',
      text: 'The reviews of your paper are in. You may answer them before the decision is made.',
      action: { section: 'response', label: 'Write your response' },
      dueAt: facts.responseDueAt,
      tone: 'attention',
    };

  if (revisionPending(facts)) {
    if (passed(facts.revisionDueAt, facts.now))
      return nothing(
        'The date for your revision has passed',
        'Write to the organisers if you still want to send a revised paper.',
        'late',
      );
    return {
      title: 'Upload your revised paper',
      text: 'The decision asks for changes. Upload the revised PDF with a note on what changed.',
      action: { section: 'revision', label: 'Go to your revision' },
      dueAt: facts.revisionDueAt,
      tone: 'attention',
    };
  }

  if (isAccepted(facts)) {
    if (needsRegistration(facts)) {
      if (passed(facts.registration?.deadlineAt ?? null, facts.now))
        return nothing(
          'The date to register has passed',
          'Write to the organisers if you still want to register this paper.',
          'late',
        );
      return {
        title: 'Register and pay',
        text: 'Your paper is accepted. Register it so it stays in the programme.',
        action: { section: 'registration', label: 'Go to registration' },
        dueAt: facts.registration?.deadlineAt ?? null,
        tone: 'attention',
      };
    }
    if (needsFinalVersion(facts)) {
      if (!facts.finalVersionDueAt)
        return nothing(
          'Waiting for the final version deadline',
          'You can upload the final PDF once the organisers set a deadline.',
        );
      if (passed(facts.finalVersionDueAt, facts.now))
        return nothing(
          'The date for the final version has passed',
          'Write to the organisers if you still need to send it.',
          'late',
        );
      return {
        title: 'Upload the final version',
        text: 'Your paper is accepted. Upload the version that will be published.',
        action: { section: 'final-version', label: 'Go to the final version' },
        dueAt: facts.finalVersionDueAt,
        tone: 'attention',
      };
    }
    return nothing(
      'You are all set',
      'Your paper is accepted and nothing is waiting on you.',
      'good',
    );
  }

  if (facts.decision?.outcome === 'REJECT')
    return nothing(
      'Your paper was not accepted',
      'The decision and the reviews that were shared with you are below.',
    );

  return nothing(
    'Nothing for you to do right now',
    facts.status === 'SUBMITTED'
      ? 'Reviewers read your paper once submissions close. We email you when there is news.'
      : 'Your paper is with the reviewers. We email you when there is news.',
  );
}
