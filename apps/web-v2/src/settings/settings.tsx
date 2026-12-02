'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader, Tabs } from '@/components';
import { useConference } from '@/shell/conference-shell';
import shell from '@/shell/shell.module.css';
import { Dates } from './dates';
import { Features } from './features';
import { Fees } from './fees';
import { LookSettings } from './look';
import { ReviewForm } from './review-form';
import { Tracks } from './tracks';

const SECTIONS = [
  { key: 'dates', label: 'Dates and phases' },
  { key: 'features', label: 'Features' },
  { key: 'review-form', label: 'Review form' },
  { key: 'fees', label: 'Fees' },
  { key: 'tracks', label: 'Tracks' },
  { key: 'look', label: 'Look' },
] as const;
type Section = (typeof SECTIONS)[number]['key'];

/** Settings: how the conference is set up. For organisers and above. */
export function Settings() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const wanted = params.get('section');
  const section: Section = SECTIONS.some((item) => item.key === wanted)
    ? (wanted as Section)
    : 'dates';

  return (
    <div className={shell.column}>
      <PageHeader title="Settings" lead={`How ${conference.name} is set up.`} />
      <Tabs
        label="Settings sections"
        options={SECTIONS.map((item) => ({ key: item.key, label: item.label }))}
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
      {section === 'dates' ? <Dates /> : null}
      {section === 'features' ? <Features /> : null}
      {section === 'review-form' ? <ReviewForm /> : null}
      {section === 'fees' ? <Fees /> : null}
      {section === 'tracks' ? <Tracks /> : null}
      {section === 'look' ? <LookSettings /> : null}
    </div>
  );
}
