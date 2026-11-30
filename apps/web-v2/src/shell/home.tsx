'use client';

import Link from 'next/link';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Message,
  PageHeader,
  SectionCard,
} from '@/components';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { landingPath, rolesInWords } from './nav';
import { SignedIn, useMe, useSignOut } from './session';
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
  const signOut = useSignOut();
  const loaded = useLoad(async (): Promise<Card[]> => {
    const dashboard = expectStatus(
      await api.auth.dashboard(),
      200,
      "We couldn't load your conferences.",
    );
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
  }, []);

  return (
    <div className={shell.frame}>
      <header className={shell.bar}>
        <div className={shell.barGroup}>
          <Link href="/" className={shell.home} aria-current="page">
            Home
          </Link>
        </div>
        <div className={shell.barGroup}>
          <span className={shell.who}>{me.name}</span>
          <Button kind="quiet" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>
      <main className={shell.main}>
        <div className={shell.column}>
          <PageHeader title="Your conferences" lead={`Signed in as ${me.email}`} />
          {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
          {loaded.state === 'loading' ? (
            <SectionCard>
              <p className={shell.text} role="status">
                Loading your conferences…
              </p>
            </SectionCard>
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
