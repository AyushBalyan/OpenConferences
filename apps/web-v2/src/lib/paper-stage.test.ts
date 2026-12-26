import { describe, expect, it } from 'vitest';
import { nextStepFor, stepsFor, type StageFacts } from './paper-stage';

const NOW = new Date('2026-12-01T12:00:00Z');
const LATER = '2026-12-20T12:00:00Z';
const EARLIER = '2026-11-20T12:00:00Z';

function facts(over: Partial<StageFacts> = {}): StageFacts {
  return {
    status: 'UNDER_REVIEW',
    decision: null,
    latestCycleId: 'cycle-1',
    revisionDueAt: null,
    finalVersionDueAt: LATER,
    finalVersionIn: false,
    responseOpen: false,
    responseDueAt: null,
    registration: null,
    modules: { revisions: true, finalVersions: true, registration: false },
    now: NOW,
    ...over,
  };
}

const states = (input: StageFacts) => stepsFor(input).map((step) => `${step.key}:${step.state}`);

describe('where a paper is', () => {
  it('is in review after submitting, with nothing to do', () => {
    const input = facts({ status: 'SUBMITTED' });
    expect(states(input)).toEqual(['submitted:done', 'review:now', 'decision:later']);
    expect(nextStepFor(input).action).toBeNull();
    expect(nextStepFor(input).title).toBe('Nothing for you to do right now');
  });

  it('asks for a response while the response is open and no decision is made', () => {
    const next = nextStepFor(facts({ responseOpen: true, responseDueAt: LATER }));
    expect(next.action?.section).toBe('response');
    expect(next.dueAt).toBe(LATER);
  });

  it('asks for the revision, with its date, when one is asked for', () => {
    const input = facts({
      decision: { outcome: 'MAJOR_REVISION', roundId: 'cycle-1' },
      revisionDueAt: LATER,
    });
    expect(states(input)).toEqual([
      'submitted:done',
      'review:done',
      'revise:now',
      'decision:later',
    ]);
    expect(nextStepFor(input).action?.section).toBe('revision');
    expect(nextStepFor(input).dueAt).toBe(LATER);
  });

  it('says the revision date has passed, and offers no button', () => {
    const next = nextStepFor(
      facts({
        decision: { outcome: 'MINOR_REVISION', roundId: 'cycle-1' },
        revisionDueAt: EARLIER,
      }),
    );
    expect(next.action).toBeNull();
    expect(next.tone).toBe('late');
  });

  it('goes back to "in review" once the revision is uploaded', () => {
    const input = facts({
      decision: { outcome: 'MINOR_REVISION', roundId: 'cycle-1' },
      latestCycleId: 'cycle-2',
    });
    expect(states(input)).toEqual(['submitted:done', 'review:now', 'decision:later']);
    expect(nextStepFor(input).action).toBeNull();
  });

  it('never asks for a revision when revisions are switched off', () => {
    const input = facts({
      decision: { outcome: 'MINOR_REVISION', roundId: 'cycle-1' },
      modules: { revisions: false, finalVersions: true, registration: false },
    });
    expect(states(input)).not.toContain('revise:now');
    expect(nextStepFor(input).action).toBeNull();
  });

  it('asks an accepted paper to register first, then for the final version', () => {
    const accepted = facts({
      status: 'DECISION_MADE',
      decision: { outcome: 'ACCEPT', roundId: 'cycle-1' },
      registration: { status: 'PENDING', deadlineAt: LATER },
      modules: { revisions: true, finalVersions: true, registration: true },
    });
    expect(states(accepted)).toEqual([
      'submitted:done',
      'review:done',
      'decision:done',
      'register:now',
      'final:now',
    ]);
    expect(nextStepFor(accepted).action?.section).toBe('registration');

    const paid = { ...accepted, registration: { status: 'PAID', deadlineAt: LATER } };
    expect(nextStepFor(paid).action?.section).toBe('final-version');
    expect(states(paid)).toContain('register:done');

    const done = { ...paid, status: 'CAMERA_READY' as const, finalVersionIn: true };
    expect(nextStepFor(done).action).toBeNull();
    expect(nextStepFor(done).tone).toBe('good');
    expect(states(done)).toContain('final:done');
  });

  it('does not offer an upload before a final deadline is set', () => {
    const next = nextStepFor(
      facts({
        status: 'DECISION_MADE',
        decision: { outcome: 'ACCEPT', roundId: 'cycle-1' },
        finalVersionDueAt: null,
      }),
    );
    expect(next.action).toBeNull();
    expect(next.title).toContain('deadline');
  });
  it('offers a response in a new cycle after revision', () => {
    expect(
      nextStepFor(
        facts({
          decision: { outcome: 'MAJOR_REVISION', roundId: 'cycle-1' },
          latestCycleId: 'cycle-2',
          responseOpen: true,
        }),
      ).action?.section,
    ).toBe('response');
  });
  it('shows no step for a module that is off', () => {
    const input = facts({
      status: 'DECISION_MADE',
      decision: { outcome: 'ACCEPT', roundId: 'cycle-1' },
      modules: { revisions: false, finalVersions: false, registration: false },
    });
    expect(states(input)).toEqual(['submitted:done', 'review:done', 'decision:done']);
    expect(nextStepFor(input).title).toBe('You are all set');
  });

  it('says so when the paper was not accepted or was withdrawn', () => {
    const rejected = facts({
      status: 'DECISION_MADE',
      decision: { outcome: 'REJECT', roundId: 'cycle-1' },
    });
    expect(nextStepFor(rejected).title).toBe('Your paper was not accepted');
    expect(states(rejected)).toEqual(['submitted:done', 'review:done', 'decision:done']);
    expect(nextStepFor(facts({ status: 'WITHDRAWN' })).tone).toBe('late');
    expect(nextStepFor(facts({ status: 'WITHDRAWN_NONPAYMENT' })).text).toMatch(/not paid/);
  });
});
