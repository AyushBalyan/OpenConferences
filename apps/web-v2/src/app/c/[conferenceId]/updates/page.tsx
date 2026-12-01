import type { Metadata } from 'next';
import { Updates } from '@/account/updates';

export const metadata: Metadata = { title: 'Updates' };

export default function Page() {
  return <Updates />;
}
