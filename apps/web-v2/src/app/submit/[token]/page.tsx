import type { Metadata } from 'next';
import { ButtonLink, Illustration, Message, SectionCard } from '@/components';
import flow from '@/flow/flow.module.css';
import { formatDay, readSubmitLink, safeWebsite } from '@/lib/submit-link';

export const metadata: Metadata = { title: 'Submit a paper' };

// Read on every visit: whether submissions are open changes with the clock.
export const dynamic = 'force-dynamic';

/** The page behind a conference's submit link. Anyone may open it; it names the conference. */
export default async function SubmitLandingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await readSubmitLink(token);

  if (!result.ok) {
    return (
      <main className={flow.page}>
        <div className={flow.narrow}>
          <SectionCard>
            <div className={flow.center}>
              <Illustration name="notFound" />
            </div>
            <h1 className={flow.title}>
              {result.reason === 'invalid'
                ? "This submit link isn't valid"
                : "We couldn't open this submit link"}
            </h1>
            <p className={flow.text}>
              {result.reason === 'invalid'
                ? 'It may have been replaced. Ask the conference organisers for the current link.'
                : 'Something went wrong on our side. Try again in a minute.'}
            </p>
          </SectionCard>
        </div>
      </main>
    );
  }

  const { link } = result;
  const website = safeWebsite(link.websiteUrl);
  const opens = formatDay(link.submissionsOpenAt, link.timeZone);
  const closes = formatDay(link.submissionsCloseAt, link.timeZone);
  const query = `?submit=${encodeURIComponent(token)}`;

  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        <SectionCard>
          <div className={flow.spread}>
            <div className={flow.grow}>
              <p className={flow.kicker}>{link.organizationName} invites submissions to</p>
              <h1 className={flow.title}>{link.conferenceName}</h1>
            </div>
            <Illustration name="paperSubmitted" />
          </div>

          {link.state === 'OPEN' ? (
            <>
              {closes ? (
                <dl className={flow.facts}>
                  <div className={`${flow.fact} ${flow.factNow}`}>
                    <dt>Submissions close</dt>
                    <dd>{closes}</dd>
                  </div>
                </dl>
              ) : null}
              <p className={flow.text}>
                You submit one PDF with a title, an abstract and your co-authors. You can save a
                draft and come back before the deadline.
              </p>
              <div className={flow.row}>
                <ButtonLink kind="main" href={`/account/create${query}`}>
                  Create an account to submit
                </ButtonLink>
                <ButtonLink href={`/account/sign-in${query}`}>I have an account</ButtonLink>
              </div>
            </>
          ) : (
            <Message tone="attention">
              {link.state === 'NOT_OPEN_YET'
                ? opens
                  ? `Submissions open on ${opens}. Come back to this link then.`
                  : 'Submissions are not open yet. Come back to this link later.'
                : closes
                  ? `Submissions closed on ${closes}.`
                  : 'Submissions are closed.'}
            </Message>
          )}

          {website ? (
            <p className={flow.text}>
              The call for papers, topics and fees are on the conference&apos;s own site:{' '}
              <a href={website.href} rel="noreferrer">
                {website.label}
              </a>
            </p>
          ) : null}
        </SectionCard>
      </div>
    </main>
  );
}
