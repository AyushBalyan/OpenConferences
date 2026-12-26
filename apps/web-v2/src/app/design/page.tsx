import type { Metadata } from 'next';
import { Showcase } from './showcase';

export const metadata: Metadata = { title: 'Core components · OpenConferences redesign' };

/** Shows every core component in every theme. A working reference, not a product screen. */
export default function DesignPage() {
  return <Showcase />;
}
