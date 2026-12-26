import { redirect } from 'next/navigation';
import { isSubmitToken } from '@/lib/submit-link';

// Consume the old query parameter once, without copying it into the new query.
export function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token');
  redirect(isSubmitToken(token) ? `/submit/${token}` : '/submit/invalid');
}
