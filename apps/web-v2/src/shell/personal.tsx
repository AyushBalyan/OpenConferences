'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode } from 'react';
import { NavMenu } from '@/components';
import { Workspace, useWorkspaceMode } from './workspace';
import shell from './shell.module.css';

export function PersonalWorkspace({
  children,
  admin = false,
  conferences = [],
}: {
  children: ReactNode;
  admin?: boolean;
  conferences?: { href: string; label: string }[];
}) {
  const path = usePathname();
  const [mode, setDark] = useWorkspaceMode();
  const dark = mode ?? false;
  const entries = [
    { href: '/account', label: 'My account' },
    ...(admin ? [{ href: '/organisation', label: 'Organisation' }] : []),
  ];
  const links = [
    { href: '/', label: 'Home' },
    ...entries,
    ...(admin ? [{ href: '/conferences/new', label: 'Create a conference' }] : []),
    ...conferences,
  ];
  return (
    <div
      className={shell.frame}
      data-workspace=""
      data-style="soft"
      data-theme={dark ? 'sagenight' : 'sage'}
    >
      <Workspace
        personal
        links={links}
        current={links.find((entry) => entry.href === path)?.label ?? 'Home'}
        conference=""
        role="Personal workspace"
        switcher={null}
        bell={null}
        dark={dark}
        toggle={() => setDark(!dark)}
        menu={
          <div>
            <p className={shell.groupTitle}>Workspace</p>
            <NavMenu label="Workspace" entries={entries} currentHref={path} />
          </div>
        }
      >
        {children}
      </Workspace>
    </div>
  );
}
