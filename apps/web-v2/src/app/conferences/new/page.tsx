import type { Metadata } from 'next';
import { CreateConference } from '@/organisation/create-conference';

export const metadata: Metadata = { title: 'Create a conference' };

export default function Page() {
  return <CreateConference />;
}
