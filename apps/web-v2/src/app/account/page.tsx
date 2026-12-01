import type { Metadata } from 'next';
import { Profile } from '@/account/profile';

export const metadata: Metadata = { title: 'Profile and security' };

export default function Page() {
  return <Profile />;
}
