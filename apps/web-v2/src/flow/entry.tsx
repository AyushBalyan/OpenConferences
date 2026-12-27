import { productName } from '@/lib/product';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand-mark';
import flow from './flow.module.css';
import ui from './participant.module.css';

export function ParticipantEntry({ children }: { children: ReactNode }) {
  return (
    <main
      data-workspace=""
      data-theme="sage"
      data-style="soft"
      className={flow.page + ' ' + ui.landing}
    >
      <div className={flow.narrow}>
        <div className={ui.brand}>
          <BrandMark />
          {productName}
        </div>
        {children}
      </div>
    </main>
  );
}
