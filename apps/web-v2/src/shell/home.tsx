'use client';

import { LoadFailure } from '@/components/load-failure';
import { useState, type ReactNode } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  PageHeader,
  SectionCard,
  Loading,
} from '@/components';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { RUNS_REVIEWS, landingPath, rolesInWords } from './nav';
import { SignedIn, useMe } from './session';
import { PendingInvitations } from './pending-invitations';
import Link from 'next/link';
import { PersonalWorkspace } from './personal';
import { Initials, ListSearch, SummaryCards } from '@/running/work-list';
import { Glyph } from '@/components/glyph';
import s from './personal.module.css';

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
  const [filter, setFilter] = useState('All conferences');
  const [query, setQuery] = useState('');
  const loaded = useLoad(
    async () => {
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
      return {
        admin: dashboard.canCreateConference,
        cards: [...cards.values()].sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    [],
    { remember: 'home' },
  );

  const cards = loaded.data?.cards ?? [];
  const admin = loaded.data?.admin ?? false;
  const groups = [
    { label: 'All conferences', icon: 'Overview', detail: 'Across all roles', rows: cards },
    {
      label: 'Managing',
      icon: 'People',
      detail: 'Chair or organiser',
      rows: cards.filter((c) => RUNS_REVIEWS.some((role) => c.roles.includes(role))),
    },
    {
      label: 'My papers',
      icon: 'My papers',
      detail: 'Papers submitted',
      rows: cards.filter((c) => c.papers),
      total: cards.reduce((sum, c) => sum + c.papers, 0),
    },
    {
      label: 'Reviews to do',
      icon: 'Reviews',
      detail: 'Outstanding assignments',
      rows: cards.filter((c) => c.reviewsDue),
      total: cards.reduce((sum, c) => sum + c.reviewsDue, 0),
    },
  ];
  const visible = groups
    .find((g) => g.label === filter)!
    .rows.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const address = (c: Card) => landingPath(c.id, c.roles, {}) ?? '/c/' + c.id;
  return (
    <PersonalWorkspace
      admin={admin}
      conferences={cards.map((c) => ({ label: c.name, href: address(c) }))}
    >
      <div className={shell.column}>
        <PageHeader title="Your conferences" lead={`Signed in as ${me.email}`}>
          {admin && (
            <ButtonLink kind="main" href="/conferences/new">
              <Glyph name="Create a conference" /> Create a conference
            </ButtonLink>
          )}
        </PageHeader>
        <PendingInvitations onAnswered={loaded.reload} />
        {loaded.state === 'failed' && <LoadFailure {...loaded} />}
        {loaded.state === 'loading' && (
          <Loading label="Loading your conferences" shape="cards" count={2} />
        )}
        {loaded.state === 'ready' &&
          (cards.length === 0 ? (
            <SectionCard>
              <EmptyState
                illustration="startConference"
                title="No conferences yet"
                text={
                  admin
                    ? 'Create your first conference to start setting dates.'
                    : 'To submit a paper, open the submit link the conference gave you.'
                }
              />
            </SectionCard>
          ) : (
            <div>
              <SummaryCards
                loading={false}
                cards={groups.map((g) => ({
                  ...g,
                  count: g.total ?? g.rows.length,
                  active: g.label === filter,
                  select: () => setFilter(g.label),
                }))}
              />
              <div className={s.directory}>
                <div className={s.toolbar}>
                  <strong aria-live="polite">
                    {visible.length} {visible.length === 1 ? 'conference' : 'conferences'}
                  </strong>
                  <ListSearch label="Search conferences" value={query} onChange={setQuery} />
                </div>
                {visible.map((card) => (
                  <section key={card.id} className={s.conference}>
                    <Initials name={card.name} />
                    <div className={s.name}>
                      <h2>{card.name}</h2>
                      <span>{rolesInWords(card.roles)}.</span>
                    </div>
                    <div className={s.actions}>
                      {card.papers > 0 && (
                        <Badge tone="action">
                          {card.papers} {card.papers === 1 ? 'paper' : 'papers'}
                        </Badge>
                      )}
                      {card.reviewsDue > 0 && (
                        <Badge tone="attention">
                          {card.reviewsDue} {card.reviewsDue === 1 ? 'review' : 'reviews'} to do
                        </Badge>
                      )}
                      <Link
                        className={s.updates}
                        href={'/c/' + card.id + '/updates'}
                        aria-label={'Updates for ' + card.name}
                      >
                        <Glyph name="Messages" />
                        Updates
                      </Link>
                      <ButtonLink kind="second" href={address(card)}>
                        Open <Glyph name="Arrow" size={16} />
                      </ButtonLink>
                    </div>
                  </section>
                ))}
                {!visible.length && (
                  <EmptyState
                    illustration="noResults"
                    title="No matching conferences"
                    text={
                      query
                        ? 'Try another conference name.'
                        : 'Choose All conferences to see your full list.'
                    }
                  >
                    {' '}
                    <Button
                      onClick={() => {
                        setQuery('');
                        setFilter('All conferences');
                      }}
                    >
                      Show all conferences
                    </Button>
                  </EmptyState>
                )}
              </div>
            </div>
          ))}
      </div>
    </PersonalWorkspace>
  );
}

/** Home: one card per conference the person is part of, before they enter any of them. */
export function Home({ guest }: { guest: ReactNode }) {
  return (
    <SignedIn guest={guest}>
      <Conferences />
    </SignedIn>
  );
}
