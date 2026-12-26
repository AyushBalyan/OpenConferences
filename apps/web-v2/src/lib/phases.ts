import { CONFERENCE_PHASES } from '@openconferences/schemas';

/** What a dated phase of a conference is called. */
export function phaseName(kind: string): string {
  return (CONFERENCE_PHASES as Record<string, { label: string }>)[kind]?.label ?? kind;
}

export type PhaseState = 'done' | 'now' | 'later';

export interface Phase {
  kind: string;
  opensAt: string | null;
  closesAt: string | null;
}

/** Past its closing date is done; open and not closed is now; anything else is later. */
export function phaseState(phase: Phase, now: Date): PhaseState {
  const time = now.getTime();
  if (phase.closesAt && new Date(phase.closesAt).getTime() < time) return 'done';
  if (!phase.opensAt || new Date(phase.opensAt).getTime() <= time) return 'now';
  return 'later';
}

/**
 * The phases to light up as "now". Several can be open at once (reviews run
 * while registration is open), but a phase with no opening date only counts
 * as now when nothing before it is still to come.
 */
export function phaseStates(phases: ReadonlyArray<Phase>, now: Date): PhaseState[] {
  const states = phases.map((phase) => phaseState(phase, now));
  let waiting = false;
  return states.map((state, index) => {
    if (state === 'now' && !phases[index]!.opensAt && waiting) return 'later';
    if (state !== 'done') waiting = true;
    return state;
  });
}
