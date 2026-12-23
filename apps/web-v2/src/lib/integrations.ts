import { initClient } from '@ts-rest/core';
import type { z } from 'zod';
import { integrationManagementContract } from '@openconferences/contracts';
import {
  INTEGRATION_SCOPES,
  SCOPE_DEPENDENCIES,
  type IntegrationScope,
  type integrationSchema,
} from '@openconferences/schemas';
import { apiBaseUrl } from './api';

export type Integration = z.infer<typeof integrationSchema>;
export type IntegrationKey = Integration['keys'][number];

/** The routes for managing access keys, which have their own contract. */
export const integrationsApi = initClient(integrationManagementContract, {
  baseUrl: apiBaseUrl,
  baseHeaders: {},
  credentials: 'include',
  api: async ({ path, method, headers, body }) => {
    const response = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const contentType = response.headers.get('content-type') ?? '';
    return {
      status: response.status,
      body: contentType.includes('json') ? await response.json() : await response.text(),
      headers: response.headers,
    };
  },
});

/** What each permission lets a bot do, in words. */
export const SCOPE_WORDS: Record<IntegrationScope, string> = {
  'papers:read': 'Read papers: titles, tracks and where each one stands',
  'authors:read': 'Read authors’ names and affiliations',
  'authors:contacts:read': 'Read authors’ email addresses',
  'reviewers:read': 'Read reviewers’ workload, without names',
  'reviewers:identity:read': 'Read reviewers’ names',
  'reviewers:contacts:read': 'Read reviewers’ email addresses',
  'assignments:read': 'Read who reviews which paper, and the dates',
  'assignments:write': 'Assign papers to reviewers, with a date',
  'invitations:read': 'Read reviewer invitation links',
  'invitations:write': 'Make and withdraw reviewer invitations',
  'invitations:responses:read': 'Read why a reviewer declined an invitation',
  'analytics:read': 'Read the conference’s figures',
  'finance:read': 'Read what has been paid',
  'registrations:read': 'Read registrations and billing contacts',
};

/** The permissions in their fixed order. */
function ordered(scopes: Iterable<IntegrationScope>): IntegrationScope[] {
  const wanted = new Set(scopes);
  return INTEGRATION_SCOPES.filter((scope) => wanted.has(scope));
}

/** Ticking a permission also ticks what it depends on. */
export function withScope(scopes: ReadonlyArray<IntegrationScope>, added: IntegrationScope) {
  const all = new Set<IntegrationScope>([...scopes, added]);
  for (const scope of all) for (const needed of SCOPE_DEPENDENCIES[scope] ?? []) all.add(needed);
  return ordered(all);
}

/** Unticking a permission also unticks everything that depended on it. */
export function withoutScope(scopes: ReadonlyArray<IntegrationScope>, removed: IntegrationScope) {
  const left = new Set<IntegrationScope>(scopes);
  left.delete(removed);
  let changed = true;
  while (changed) {
    changed = false;
    for (const scope of left) {
      if ((SCOPE_DEPENDENCIES[scope] ?? []).some((needed) => !left.has(needed))) {
        left.delete(scope);
        changed = true;
      }
    }
  }
  return ordered(left);
}

export type KeyState = 'active' | 'expired' | 'revoked';

export function keyState(
  key: Pick<IntegrationKey, 'revokedAt' | 'expiresAt'>,
  now: Date,
): KeyState {
  if (key.revokedAt) return 'revoked';
  return new Date(key.expiresAt) <= now ? 'expired' : 'active';
}

/** An integration can hold two working keys at once, so one can be swapped for another. */
export const ACTIVE_KEY_LIMIT = 2;

export function activeKeys(integration: Pick<Integration, 'keys'>, now: Date): number {
  return integration.keys.filter((key) => keyState(key, now) === 'active').length;
}

/** A dotted audit action as a sentence start: "role.granted" becomes "Role granted". */
export function actionInWords(action: string): string {
  const words = action
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^Api /, 'API ')
    .replace(/[._]+/g, ' ')
    .trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}

/** Keep nested changes readable, without displaying credential fields. */
export function auditFields(diff: Record<string, unknown> | null) {
  const format = (name: string, value: unknown) => {
    if (/password|secret|authorization|cookie|token|api[_-]?key|private[_-]?key/i.test(name))
      return '[hidden]';
    if (typeof value === 'string') return value.replace(/ocbot_v1\.[^\s"']+/g, '[hidden]');
    return value;
  };
  return Object.entries(diff ?? {}).map(([name, value]) => {
    const safe = format(name, value);
    const text =
      safe == null
        ? 'nothing'
        : typeof safe === 'object'
          ? JSON.stringify(safe, format, 2)
          : String(safe);
    return { name, text };
  });
}

export function diffLines(diff: Record<string, unknown> | null) {
  return auditFields(diff).map(({ name, text }) => `${name}: ${text}`);
}
