import Link from 'next/link';
import { Glyph } from '@/components/glyph';
import { productName } from '@/lib/product';
import { ProcessIllustration } from '@/design/process-illustration';
import { RoleIllustration } from '@/design/role-illustrations';
import { ConferenceKeynote, FooterFoliage } from '@/design/conference-keynote';
import keynote from '@/design/conference-keynote.module.css';
import { CampusPanorama } from '@/design/campus-panorama';
import { IllustratedLanding } from './illustrated-landing';
import { Preview } from './preview';
import s from './landing.module.css';

const roles = [
  [
    'Organisers',
    'Set submission dates, match reviewers to papers and track registration payments.',
  ],
  ['Authors', 'Save a draft, add co-authors and follow your paper through review and revision.'],
  ['Reviewers', 'Check deadlines, open assigned papers and return to a review you’ve started.'],
] as const;

const steps = [
  [
    'submission',
    'Open submissions',
    'Set the deadline and share a submission link. Authors can save a draft and add co-authors before submitting.',
  ],
  [
    'review',
    'Coordinate peer review',
    'Assign reviewers, check who has responded and follow up on outstanding reviews.',
  ],
  [
    'decision',
    'Share decisions',
    'Compare feedback and send each author an acceptance, revision request or decline letter.',
  ],
] as const;

const questions = [
  [
    'Who can create a conference?',
    'An organisation admin can create a conference from Home. If you’re organising an event, ask your organisation’s admin to create it and add you as an organiser.',
  ],
  [
    'How do I submit a paper?',
    'Use the submission link shared by your conference. Sign in or create an account through that link to open the submission form.',
  ],
  [
    'Where do I find a review invitation?',
    'Open the link in your invitation email, or sign in with the invited email address to see pending invitations on Home.',
  ],
  [
    'Can I use one account for multiple conferences?',
    'Yes. Home lists the conferences you’ve joined and shows your role in each. You can be an author at one conference and a reviewer at another.',
  ],
];

function Brand() {
  return (
    <a className={s.brand} href="#top">
      <span>
        <Glyph name="Logo" size={25} />
      </span>
      {productName}
    </a>
  );
}

export function Landing() {
  return (
    <IllustratedLanding>
      <header className={s.header}>
        <Brand />
        <nav aria-label="Explore">
          <a href="#demo">Product</a>
          <a href="#process">How it works</a>
          <a href="#roles">Who it’s for</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className={s.actions}>
          <Link href="/account/sign-in">Sign in</Link>
          <Link className={s.primary} href="/account/create">
            Get started <Glyph name="Arrow" size={17} />
          </Link>
        </div>
      </header>
      <main>
        <section className={s.hero}>
          <div className={s.intro}>
            <ConferenceKeynote />
            <h1>
              One home for your
              <br />
              <span>academic conference.</span>
            </h1>
            <p>
              Bring authors, reviewers and organisers together to manage submissions, peer review
              and registration.
            </p>
            <div className={s.actions}>
              <Link className={s.primary} href="/account/create">
                Create an account <Glyph name="Arrow" />
              </Link>
              <a href="#demo" className={s.secondary}>
                <Glyph name="Overview" size={17} />
                Explore demo
              </a>
            </div>
          </div>
          <Preview name={productName} />
        </section>
        <section id="roles" className={s.roles}>
          <h2>One conference, three perspectives.</h2>
          <div>
            {roles.map(([label, text]) => (
              <article key={label}>
                <RoleIllustration role={label} />
                <h3>{label}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="process" className={s.process}>
          <h2>From submission to decision</h2>
          <ol>
            {steps.map(([stage, title, body]) => (
              <li key={stage}>
                <ProcessIllustration stage={stage} />
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
          <figure className={s.paper}>
            <figcaption>
              Sample paper 246 · Maya Patel<strong>A shared vocabulary for sensor metadata</strong>
            </figcaption>
            <ul>
              <li>
                <Glyph name="Submit a paper" />
                Manuscript submitted <time>8 May</time>
              </li>
              <li>
                <Glyph name="Reviews" />3 reviews received <time>22 May</time>
              </li>
              <li>
                <Glyph name="Decisions" />
                Paper accepted <time>26 May</time>
              </li>
            </ul>
          </figure>
        </section>
        <section id="faq" className={s.faq}>
          <h2>Common questions</h2>
          <div>
            {questions.map(([title, body]) => (
              <details key={title}>
                <summary>{title}</summary>
                <p>{body}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={s.closing}>
          <CampusPanorama />
          <h2>Bring your conference together.</h2>
          <Link className={s.primary} href="/account/create">
            Create an account <Glyph name="Arrow" />
          </Link>
        </section>
      </main>
      <footer className={keynote.base}>
        <FooterFoliage />
        <div className={s.footer}>
          <Brand />
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/account/sign-in">Sign in</Link>
        </div>
        <FooterFoliage />
      </footer>
    </IllustratedLanding>
  );
}
