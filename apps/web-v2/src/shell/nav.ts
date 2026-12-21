import type { ConferenceModuleKey } from '@openconferences/schemas';
import type { NavEntry } from '@/components';

/**
 * The menu inside a conference, as agreed in
 * docs/redesign/INFORMATION_ARCHITECTURE.md section 2. An item appears when
 * the person holds one of its roles and its module, if it has one, is on.
 */
export type Role = 'AUTHOR' | 'REVIEWER' | 'CHAIR' | 'ORGANIZER' | 'ORG_ADMIN' | 'PLATFORM_ADMIN';

/** Chair and above: the people who run reviews and decisions. */
export const RUNS_REVIEWS: ReadonlyArray<Role> = [
  'CHAIR',
  'ORGANIZER',
  'ORG_ADMIN',
  'PLATFORM_ADMIN',
];
/** Organiser and above: the people who run the conference. */
export const RUNS_CONFERENCE: ReadonlyArray<Role> = ['ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN'];

interface Item {
  key: string;
  label: string;
  /** The address after `/c/<conferenceId>`. */
  path: string;
  roles: ReadonlyArray<Role>;
  module?: ConferenceModuleKey;
  section?: NavEntry['section'];
  /** "mine" items are a person's own work; the rest run the conference. */
  group: 'mine' | 'conference';
  /**
   * False until the screen is built, so the menu never offers a page that
   * does not exist. Flip it in the pull request that adds the screen.
   */
  built: boolean;
}

export const NAV_ITEMS: ReadonlyArray<Item> = [
  {
    key: 'my-papers',
    label: 'My papers',
    path: '/papers',
    roles: ['AUTHOR'],
    group: 'mine',
    built: true,
  },
  {
    key: 'submit',
    label: 'Submit a paper',
    path: '/submit',
    roles: ['AUTHOR'],
    section: 'submissions',
    group: 'mine',
    built: true,
  },
  {
    key: 'my-reviews',
    label: 'My reviews',
    path: '/my-reviews',
    roles: ['REVIEWER'],
    section: 'reviews',
    group: 'mine',
    built: true,
  },
  {
    key: 'overview',
    label: 'Overview',
    path: '',
    roles: RUNS_REVIEWS,
    group: 'conference',
    built: true,
  },
  {
    key: 'analytics',
    label: 'Analytics',
    path: '/analytics',
    roles: RUNS_REVIEWS,
    group: 'conference',
    built: true,
  },
  {
    key: 'submissions',
    label: 'Submissions',
    path: '/submissions',
    roles: RUNS_REVIEWS,
    section: 'submissions',
    group: 'conference',
    built: true,
  },
  {
    key: 'reviews',
    label: 'Reviews',
    path: '/reviews',
    roles: RUNS_REVIEWS,
    section: 'reviews',
    group: 'conference',
    built: true,
  },
  {
    key: 'decisions',
    label: 'Decisions',
    path: '/decisions',
    roles: RUNS_REVIEWS,
    section: 'decisions',
    group: 'conference',
    built: true,
  },
  {
    key: 'registration',
    label: 'Registration',
    path: '/registration',
    roles: RUNS_CONFERENCE,
    module: 'registration',
    section: 'registration',
    group: 'conference',
    built: true,
  },
  {
    key: 'messages',
    label: 'Messages',
    path: '/messages',
    roles: RUNS_REVIEWS,
    group: 'conference',
    built: true,
  },
  {
    key: 'people',
    label: 'People',
    path: '/people',
    roles: RUNS_REVIEWS,
    group: 'conference',
    built: true,
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    roles: RUNS_CONFERENCE,
    group: 'conference',
    built: true,
  },
];

export interface NavGroup {
  /** Shown above the group when a person has both their own work and a conference to run. */
  title: string | null;
  entries: NavEntry[];
}

function allowed(
  item: Item,
  roles: ReadonlyArray<string>,
  modules: Partial<Record<string, boolean>>,
) {
  if (!item.roles.some((role) => roles.includes(role))) return false;
  return item.module ? modules[item.module] === true : true;
}

/** Every item a person may see, built or not. The roles table is tested against this. */
export function allowedItems(
  roles: ReadonlyArray<string>,
  modules: Partial<Record<string, boolean>>,
): Item[] {
  return NAV_ITEMS.filter((item) => allowed(item, roles, modules));
}

/** The menu to show: allowed items whose screens exist, in at most two groups. */
export function navFor(
  conferenceId: string,
  roles: ReadonlyArray<string>,
  modules: Partial<Record<string, boolean>>,
): NavGroup[] {
  const items = allowedItems(roles, modules).filter((item) => item.built);
  const entry = (item: Item): NavEntry => ({
    href: `/c/${conferenceId}${item.path}`,
    label: item.label,
    section: item.section,
  });
  const mine = items.filter((item) => item.group === 'mine').map(entry);
  const conference = items.filter((item) => item.group === 'conference').map(entry);
  const both = mine.length > 0 && conference.length > 0;
  return [
    { title: both ? 'My work' : null, entries: mine },
    { title: both ? 'The conference' : null, entries: conference },
  ].filter((group) => group.entries.length > 0);
}

/** Where a person lands inside a conference: the first screen of theirs that exists. */
export function landingPath(
  conferenceId: string,
  roles: ReadonlyArray<string>,
  modules: Partial<Record<string, boolean>>,
): string | null {
  const items = allowedItems(roles, modules).filter((item) => item.built);
  const runs = RUNS_REVIEWS.some((role) => roles.includes(role));
  const first =
    (runs ? items.find((item) => item.group === 'conference') : undefined) ??
    items.find((item) => item.key === 'my-reviews') ??
    items[0];
  return first ? `/c/${conferenceId}${first.path}` : null;
}

const ROLE_WORDS: Record<Role, string> = {
  AUTHOR: 'author',
  REVIEWER: 'reviewer',
  CHAIR: 'chair',
  ORGANIZER: 'organiser',
  ORG_ADMIN: 'organisation admin',
  PLATFORM_ADMIN: 'platform admin',
};
const ROLE_ORDER: Role[] = [
  'PLATFORM_ADMIN',
  'ORG_ADMIN',
  'ORGANIZER',
  'CHAIR',
  'REVIEWER',
  'AUTHOR',
];

/** "You are an organiser and an author", most senior role first. */
/** "a chair and a reviewer"; empty when there is no role to name. */
export function rolesAsNouns(roles: ReadonlyArray<string>): string {
  const words = ROLE_ORDER.filter((role) => roles.includes(role)).map((role) => ROLE_WORDS[role]);
  if (words.length === 0) return '';
  const article = (word: string) => (/^[aeio]/.test(word) ? `an ${word}` : `a ${word}`);
  const listed = words.map(article);
  const last = listed.pop()!;
  return listed.length > 0 ? `${listed.join(', ')} and ${last}` : last;
}

export function rolesInWords(roles: ReadonlyArray<string>): string {
  const nouns = rolesAsNouns(roles);
  return nouns ? `You are ${nouns}` : 'You have no role here';
}

/** Only an address inside this app may follow a sign-in; anything else is ignored. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  if (next.startsWith('/account/')) return null;
  return next;
}
