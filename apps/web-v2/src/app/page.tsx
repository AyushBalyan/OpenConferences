import type { Metadata } from 'next';
import { Home } from '@/shell/home';

export const metadata: Metadata = { title: 'Your conferences' };

export default function HomePage() {
  return <Home />;
}
