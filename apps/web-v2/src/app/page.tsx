import type { Metadata } from 'next';
import { Home } from '@/shell/home';
import { productName } from '@/lib/product';
import { Landing } from './landing';

export const metadata: Metadata = { title: productName + ' | Academic conference management' };

export default function HomePage() {
  return <Home guest={<Landing />} />;
}
