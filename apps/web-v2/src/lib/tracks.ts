import type { z } from 'zod';
import type { trackSchema } from '@openconferences/schemas';
import { api, expectStatus, PAGE_SIZE } from './browser-api';

export type Track = z.infer<typeof trackSchema>;

/** Authors and organisers see the same active tracks, including later pages. */
export async function loadTracks(id: string): Promise<Track[]> {
  const tracks: Track[] = [];
  let cursor: string | undefined;
  do {
    const page = expectStatus(
      await api.conferences.listTracks({
        params: { id },
        query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      }),
      200,
      "We couldn't load the tracks.",
    );
    tracks.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return tracks;
}
