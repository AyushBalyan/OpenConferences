import type { Metadata } from 'next';
import { Submissions } from '@/running/submissions';

export const metadata: Metadata = { title: 'Submissions' };

export default function Page() {
  return <Submissions />;
}
