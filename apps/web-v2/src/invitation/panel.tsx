'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { InvitationArt } from '@/design/invitation-art';
import { ButtonLink } from '@/components';
import { Glyph } from '@/components/glyph';
import s from './invitation.module.css';

function useInvitationReturn() {
  const next = useSearchParams().get('next');
  return next?.startsWith('/invitation?invitationToken=');
}
export function AccountScene({ children }: { children: ReactNode }) {
  return useInvitationReturn() ? <InvitationArt scene="letter" /> : children;
}
export function InvitationContext() {
  if (!useInvitationReturn()) return null;
  return (
    <div className={s.identity}>
      <Glyph name="Messages" size={22} />
      <div>
        <strong>Reviewer invitation</strong>
        <div>Use the invited email address to accept.</div>
      </div>
    </div>
  );
}

export function Panel({
  title,
  label = 'Reviewer invitation',
  tone = 'neutral',
  children,
}: {
  title: string;
  label?: string;
  tone?: 'neutral' | 'accepted' | 'attention';
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className={s.panel} key={title}>
      <span className={s.label} data-tone={tone}>
        <Glyph name={tone === 'accepted' ? 'Decisions' : 'Messages'} size={17} />
        {label}
      </span>
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </div>
  );
}

export function HomeLink() {
  return <ButtonLink href="/">Go to Home</ButtonLink>;
}
