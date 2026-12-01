import type { Metadata } from 'next';
import { MyPapers } from '@/papers/my-papers';

export const metadata: Metadata = { title: 'My papers' };

export default function Page() {
  return <MyPapers />;
}
