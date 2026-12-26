'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { transitionConferenceStatus } from '@/lib/api-client';
import { AuthorSubmitLinkCard } from '@/components/dashboard/author-submit-link-card';
import { useConferenceWorkspace } from '@/components/dashboard/conference-workspace';
import { SettingsPhasesPanel } from '@/components/dashboard/settings/settings-panels';

export default function SettingsPhasesPage() {
  const { conferenceId, conference, refresh } = useConferenceWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closed = conference && ['COMPLETED', 'ARCHIVED'].includes(conference.status);
  async function close(target: 'COMPLETED' | 'ARCHIVED') {
    if (
      !conference ||
      !window.confirm(
        `${target === 'COMPLETED' ? 'Mark as complete' : 'Archive'} — ${conference.name}? Submissions, reviews, invitations, registrations and reminders will stop. You cannot reopen this conference. Records and financial recovery will remain available.`,
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await transitionConferenceStatus(conferenceId, target);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update conference');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {!closed && (
        <>
          <AuthorSubmitLinkCard
            conferenceId={conferenceId}
            cfpOpen={conference?.status === 'CFP_OPEN'}
          />
          <SettingsPhasesPanel />
        </>
      )}
      {conference && (
        <Card>
          <CardHeader>
            <CardTitle>Conference status</CardTitle>
            <CardDescription>
              {closed
                ? `${conference.status === 'ARCHIVED' ? 'Archived' : 'Completed'}. Submissions, reviews, invitations, registrations and reminders are closed. Records remain available.`
                : 'Complete the conference when all deadlines have passed. Archive it when you only need historical access. Both actions permanently close the conference.'}
            </CardDescription>
          </CardHeader>
          {conference.status !== 'ARCHIVED' &&
            conference.myRoles.some((role) =>
              ['ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN'].includes(role),
            ) && (
              <CardContent className="flex flex-wrap gap-3">
                {!closed && (
                  <Button type="button" disabled={busy} onClick={() => void close('COMPLETED')}>
                    Mark as complete
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void close('ARCHIVED')}
                >
                  Archive conference
                </Button>
                {error && (
                  <p role="alert" className="text-sm text-rose-600">
                    {error}
                  </p>
                )}
              </CardContent>
            )}
        </Card>
      )}
    </div>
  );
}
