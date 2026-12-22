import type { Metadata } from 'next';
import { productName } from '@/lib/product';
import { Landing } from '../landing';

export const metadata: Metadata = { title: productName + ' | Academic conference management' };

// A stable public address for sharing the product tour, even with signed-in visitors.
export default function WelcomePage() {
  return <Landing />;
}
