import { InvitationArt, type InvitationScene } from '@/design/invitation-art';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { Glyph } from '@/components/glyph';
import { Campus } from '@/design/campus';
import { productName } from '@/lib/product';
import { SubmissionContext } from './submission-entry';
import { InvitationContext, AccountScene } from '@/invitation/panel';
import s from './account-entry.module.css';

export function AccountEntry({
  children,
  showContext = true,
  scene,
}: {
  children: ReactNode;
  showContext?: boolean;
  scene?: InvitationScene;
}) {
  const campus = <Campus planeClass={s.plane} />;
  return (
    <main className={s.page} data-workspace="" data-theme="sage" data-style="soft">
      <Link href="/welcome" className={s.brand}>
        <span>
          <Glyph name="Logo" size={26} />
        </span>
        {productName}
      </Link>
      <div className={s.scene}>
        {scene ? (
          <InvitationArt scene={scene} />
        ) : showContext ? (
          <Suspense fallback={campus}>
            <AccountScene>{campus}</AccountScene>
          </Suspense>
        ) : (
          campus
        )}
      </div>
      <div className={s.content}>
        {showContext && (
          <Suspense fallback={null}>
            <SubmissionContext />
            <InvitationContext />
          </Suspense>
        )}
        {children}
      </div>
      <footer className={s.footer}>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </main>
  );
}
