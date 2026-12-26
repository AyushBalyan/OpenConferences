import type { Metadata } from 'next';
import { MyReviews } from '@/reviews/my-reviews';

export const metadata: Metadata = { title: 'My reviews' };

export default function Page() {
  return <MyReviews />;
}
