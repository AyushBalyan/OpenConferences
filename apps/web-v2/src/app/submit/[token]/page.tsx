import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountEntry } from '@/flow/account-entry';
import { SubmissionActions } from '@/flow/submission-entry';
import { Glyph } from '@/components/glyph';
import { formatDeadline, readSubmitLink, safeWebsite } from '@/lib/submit-link';
import s from '@/flow/submission-entry.module.css';

export const metadata: Metadata = { title: 'Submit a paper', referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

export default async function SubmitLandingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await readSubmitLink(token);
  if (!result.ok) {
    const invalid = result.reason === 'invalid';
    return (
      <AccountEntry showContext={false}>
        <div className={s.entry}>
          <span className={s.symbol}>
            <Glyph name={invalid ? 'Submissions' : 'Clock'} size={26} />
          </span>
          <h1>{invalid ? "This submit link isn't valid" : "We couldn't open this submit link"}</h1>
          <p>
            {invalid
              ? 'This link may have been replaced. Ask the organisers for the latest submission link.'
              : 'We couldn’t reach the conference. Please try again in a moment.'}
          </p>
          {invalid ? (
            <Link className={s.primary} href="/">
              Go to Home <Glyph name="Arrow" />
            </Link>
          ) : (
            <a className={s.primary} href={`/submit/${token}`}>
              Try again <Glyph name="Arrow" />
            </a>
          )}
        </div>
      </AccountEntry>
    );
  }
  const { link } = result;
  const website = safeWebsite(link.websiteUrl);
  const open = link.state === 'OPEN';
  const upcoming = link.state === 'NOT_OPEN_YET';
  const date = formatDeadline(
    upcoming ? link.submissionsOpenAt : link.submissionsCloseAt,
    link.timeZone,
  );
  return (
    <AccountEntry showContext={false}>
      <div className={s.entry}>
        <div className={s.heading}>
          <span className={s.status} data-open={open}>
            {open ? 'Open for submissions' : upcoming ? 'Opening soon' : 'Submissions closed'}
          </span>
          {link.organizationName && (
            <p>
              {link.organizationName}
              {open ? ' invites submissions to' : ''}
            </p>
          )}
          <h1>{link.conferenceName}</h1>
        </div>
        {date && (
          <div className={s.date}>
            <span className={s.symbol}>
              <Glyph name="Calendar" size={22} />
            </span>
            <div>
              <span>
                {open ? 'Submissions close' : upcoming ? 'Submissions open' : 'Submissions closed'}
              </span>
              <strong>{date}</strong>
            </div>
          </div>
        )}
        {open ? (
          <>
            <div className={s.prepare}>
              <h2>What you’ll need</h2>
              <ul>
                <li>
                  <Glyph name="My papers" /> A title and abstract to start your draft
                </li>
                <li>
                  <Glyph name="People" /> Your co-authors’ names and emails
                </li>
                <li>
                  <Glyph name="Submissions" /> One manuscript PDF before you submit
                </li>
              </ul>
            </div>
            <SubmissionActions token={token} />
          </>
        ) : (
          <>
            <p>
              {upcoming
                ? 'Return to this link when submissions open.'
                : 'This conference is no longer accepting new papers. If you’ve already submitted, you can follow your paper from Home.'}
            </p>
            <Link className={s.primary} href="/">
              Go to Home <Glyph name="Arrow" />
            </Link>
          </>
        )}
        {website && (
          <a className={s.website} href={website.href} rel="noreferrer">
            Conference website · {website.label} <Glyph name="Arrow" size={16} />
          </a>
        )}
      </div>
    </AccountEntry>
  );
}
