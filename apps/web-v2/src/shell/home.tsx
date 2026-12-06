'use client';

import { useState } from 'react';
import {
  Badge,
  ButtonLink,
  EmptyState,
  Message,
  PageHeader,
  SectionCard,
  Loading,
} from '@/components';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { landingPath, rolesInWords } from './nav';
import { SignedIn, useMe } from './session';
import { PendingInvitations } from './pending-invitations';
import { TopBar } from './top-bar';
import shell from './shell.module.css';

interface Card {
  id: string;
  name: string;
  roles: string[];
  papers: number;
  reviewsDue: number;
}

function Conferences() {
  const me = useMe();
  const [admin, setAdmin] = useState(false);
  const loaded = useLoad(
    async (): Promise<Card[]> => {
      const dashboard = expectStatus(
        await api.auth.dashboard(),
        200,
        "We couldn't load your conferences.",
      );
      // An admin of an organisation creates its conferences and keeps its profile.
      setAdmin(dashboard.canCreateConference);
      const cards = new Map<string, Card>();
      for (const item of [
        ...dashboard.organizerConferences,
        ...dashboard.reviewerConferences,
        ...dashboard.authorConferences,
      ]) {
        const card = cards.get(item.id) ?? {
          id: item.id,
          name: item.name,
          roles: [],
          papers: 0,
          reviewsDue: 0,
        };
        card.roles = [...new Set([...card.roles, ...item.myRoles])];
        cards.set(item.id, card);
      }
      for (const paper of dashboard.authoredPapers) {
        const card = cards.get(paper.conferenceId);
        if (card) card.papers += 1;
      }
      for (const assignment of dashboard.reviewerAssignments) {
        const card = cards.get(assignment.conferenceId);
        if (card && assignment.status !== 'COMPLETED') card.reviewsDue += 1;
      }
      return [...cards.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
    [],
    { remember: 'home' },
  );

  return (
    <div className={shell.frame}>
      <TopBar onHome />
      <main className={shell.main}>
        <div className={shell.column}>
          <PageHeader title="Your conferences" lead={`Signed in as ${me.email}`}>
            {admin ? (
              <>
                <ButtonLink kind="second" href="/organisation">
                  Organisation
                </ButtonLink>
                <ButtonLink kind="main" href="/conferences/new">
                  Create a conference
                </ButtonLink>
              </>
            ) : null}
          </PageHeader>
          <PendingInvitations onAnswered={loaded.reload} />
          {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
          {loaded.state === 'loading' ? (
            <Loading label="Loading your conferences" shape="cards" count={2} />
          ) : null}
          {loaded.state === 'ready' && loaded.data.length === 0 ? (
            <SectionCard>
              <EmptyState
                illustration="startConference"
                title="No conferences yet"
                text="To submit a paper, open the submit link the conference gave you."
              />
            </SectionCard>
          ) : null}
          {loaded.state === 'ready' && loaded.data.length > 0 ? (
            <div className={shell.cards}>
              {loaded.data.map((card) => {
                const target = landingPath(card.id, card.roles, {});
                return (
                  <SectionCard key={card.id} title={card.name}>
                    <p className={shell.text}>{rolesInWords(card.roles)}.</p>
                    <div className={shell.cardRow}>
                      <div className={shell.barGroup}>
                        {card.papers > 0 ? (
                          <Badge tone="action">
                            {card.papers} {card.papers === 1 ? 'paper' : 'papers'}
                          </Badge>
                        ) : null}
                        {card.reviewsDue > 0 ? (
                          <Badge tone="attention">
                            {card.reviewsDue} {card.reviewsDue === 1 ? 'review' : 'reviews'} to do
                          </Badge>
                        ) : null}
                      </div>
                      <ButtonLink kind="main" href={target ?? `/c/${card.id}`}>
                        Open
                      </ButtonLink>
                    </div>
                  </SectionCard>
                );
              })}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

/** Home: one card per conference the person is part of, before they enter any of them. */
export function Home() {
  return (
    <SignedIn>
      <Conferences />
    </SignedIn>
  );
}
