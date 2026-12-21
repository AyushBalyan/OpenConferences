import { describe, expect, it } from 'vitest';
import { allowedItems, landingPath, navFor, rolesInWords, safeNext } from './nav';

const off = {};
const keys = (roles: string[], modules: Record<string, boolean> = off) =>
  allowedItems(roles, modules).map((item) => item.key);

/** The sidebar table in docs/redesign/INFORMATION_ARCHITECTURE.md, section 2. */
describe('who may see which menu item', () => {
  it('gives an author their papers and the submission form', () => {
    expect(keys(['AUTHOR'])).toEqual(['my-papers', 'submit']);
  });

  it('gives a reviewer their reviews', () => {
    expect(keys(['REVIEWER'])).toEqual(['my-reviews']);
  });

  it('gives a chair reviews and decisions, but no money and no settings', () => {
    expect(keys(['CHAIR'], { registration: true })).toEqual([
      'overview',
      'analytics',
      'submissions',
      'reviews',
      'decisions',
      'messages',
      'people',
    ]);
  });

  it('gives an organiser everything a chair has, plus registration and settings', () => {
    expect(keys(['ORGANIZER'], { registration: true })).toEqual([
      'overview',
      'analytics',
      'submissions',
      'reviews',
      'decisions',
      'registration',
      'messages',
      'people',
      'settings',
    ]);
    expect(keys(['ORG_ADMIN'], { registration: true })).toEqual(
      keys(['ORGANIZER'], { registration: true }),
    );
  });

  it('hides a module that is off from everyone', () => {
    expect(keys(['ORGANIZER'], { registration: false })).not.toContain('registration');
    expect(keys(['ORGANIZER'])).not.toContain('registration');
  });

  it('adds up several roles', () => {
    expect(keys(['CHAIR', 'AUTHOR', 'REVIEWER'])).toEqual([
      'my-papers',
      'submit',
      'my-reviews',
      'overview',
      'analytics',
      'submissions',
      'reviews',
      'decisions',
      'messages',
      'people',
    ]);
  });
});

describe('the menu that is shown', () => {
  it('offers only screens that exist', () => {
    const shown = navFor('c1', ['AUTHOR'], off).flatMap((group) => group.entries);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.map((entry) => entry.href)).toContain('/c/c1/submit');
    for (const entry of shown) expect(entry.href.startsWith('/c/c1')).toBe(true);
  });

  it('has no group titles for a person with one kind of work', () => {
    for (const group of navFor('c1', ['AUTHOR'], off)) expect(group.title).toBeNull();
  });

  it('lands an author on a screen of their own', () => {
    expect(landingPath('c1', ['AUTHOR'], off)).toMatch(/^\/c\/c1\//);
    expect(landingPath('c1', [], off)).toBeNull();
  });
});

describe('words and addresses', () => {
  it('says roles in words, most senior first', () => {
    expect(rolesInWords(['AUTHOR'])).toBe('You are an author');
    expect(rolesInWords(['AUTHOR', 'CHAIR'])).toBe('You are a chair and an author');
    expect(rolesInWords(['REVIEWER', 'ORGANIZER', 'AUTHOR'])).toBe(
      'You are an organiser, a reviewer and an author',
    );
    expect(rolesInWords([])).toBe('You have no role here');
  });

  it('follows a sign-in only to an address inside the app', () => {
    expect(safeNext('/c/1/submit?paper=2')).toBe('/c/1/submit?paper=2');
    expect(safeNext('//elsewhere.example')).toBeNull();
    expect(safeNext('https://elsewhere.example')).toBeNull();
    expect(safeNext('/\\elsewhere.example')).toBeNull();
    expect(safeNext('/account/sign-in')).toBeNull();
    expect(safeNext(null)).toBeNull();
  });
});
