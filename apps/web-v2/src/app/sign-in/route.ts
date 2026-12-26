import { redirect } from 'next/navigation';

export function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const invitation = searchParams.get('reviewerInvite');
  if (invitation) {
    searchParams.delete('reviewerInvite');
    searchParams.set('invitationToken', invitation);
    redirect('/invitation?' + searchParams.toString());
  }
  redirect('/account/sign-in' + (searchParams.size ? '?' + searchParams.toString() : ''));
}
