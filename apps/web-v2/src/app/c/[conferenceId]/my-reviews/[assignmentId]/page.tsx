import type { Metadata } from 'next';
import { ReviewForm } from '@/reviews/review-form';

export const metadata: Metadata = { title: 'Review' };

export default async function Page({
  params,
}: {
  params: Promise<{ conferenceId: string; assignmentId: string }>;
}) {
  const { conferenceId, assignmentId } = await params;
  return <ReviewForm conferenceId={conferenceId} assignmentId={assignmentId} />;
}
