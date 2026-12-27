'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader, Tabs } from '@/components';
import { useConference } from '@/shell/conference-shell';
import work from '@/running/work-list.module.css';
import { AuditLog } from './audit';
import { EmailSettings } from './email';
import { Dates } from './dates';
import { Features } from './features';
import s from './settings.module.css';
import { Fees } from './fees';
import { Integrations } from './integrations';
import { LookSettings } from './look';
import { ReviewForm } from './review-form';
import { Tracks } from './tracks';

const SECTIONS = [
  { key: 'dates', label: 'Dates and phases' },
  { key: 'email', label: 'Email' },
  { key: 'features', label: 'Features' },
  { key: 'review-form', label: 'Review form' },
  { key: 'fees', label: 'Fees' },
  { key: 'tracks', label: 'Tracks' },
  { key: 'look', label: 'Appearance' },
  { key: 'integrations', label: 'Integrations' },
  { key: 'audit', label: 'Audit log' },
] as const;
type Section = (typeof SECTIONS)[number]['key'];

/** Settings: how the conference is set up. For organisers and above. */
export function Settings() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const wanted = params.get('section');
  // Integrations has a section only while the feature is on.
  const sections = SECTIONS.filter(
    (item) => item.key !== 'integrations' || conference.modules.integrations === true,
  );
  const section: Section = sections.some((item) => item.key === wanted)
    ? (wanted as Section)
    : 'dates';

  return (
    <div className={work.page + ' ' + s.settings}>
      <PageHeader title="Settings" lead={conference.name} />
      <Tabs
        label="Settings sections"
        options={sections.map((item) => ({ key: item.key, label: item.label }))}
        current={section}
        onChange={(next) =>
          router.replace(
            next === 'dates'
              ? `/c/${conference.id}/settings`
              : `/c/${conference.id}/settings?section=${next}`,
            { scroll: false },
          )
        }
      />
      <div className={s.content}>
        {section === 'dates' ? <Dates /> : null}
        {section === 'email' ? <EmailSettings key={conference.id} /> : null}
        {section === 'features' ? <Features /> : null}
        {section === 'review-form' ? <ReviewForm /> : null}
        {section === 'fees' ? <Fees /> : null}
        {section === 'tracks' ? <Tracks /> : null}
        {section === 'look' ? <LookSettings /> : null}
        {section === 'integrations' ? <Integrations /> : null}
        {section === 'audit' ? <AuditLog /> : null}
      </div>
    </div>
  );
}
