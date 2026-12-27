import { productName } from '@/lib/product';
import type { ReactNode } from 'react';
import { Glyph } from '@/components/glyph';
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
          <span>
            <Glyph name="Logo" size={21} />
          </span>
          {productName}
        </div>
        {children}
      </div>
    </main>
  );
}
