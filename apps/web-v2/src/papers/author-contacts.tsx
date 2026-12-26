import type { Authorship } from '@/lib/submission';
import { Initials } from '@/running/work-list';
import { RUNS_REVIEWS, type Role } from '@/shell/nav';
import { useConference } from '@/shell/conference-shell';
import styles from './papers.module.css';
import flow from '@/flow/flow.module.css';

export function AuthorContacts({ authors }: { authors: Authorship[] }) {
  const conference = useConference();
  if (!conference.myRoles.some((role) => RUNS_REVIEWS.includes(role as Role))) return null;
  return (
    <div role="list" aria-label="Author details">
      {authors.map((author) => (
        <div key={author.id} role="listitem" className={flow.author}>
          <Initials name={author.fullName} />
          <div className={styles.contact}>
            <strong>{author.fullName}</strong>
            <p className={flow.small}>{author.affiliation?.trim() || 'Affiliation not provided'}</p>
            <a href={`mailto:${author.email}`}>{author.email}</a>
          </div>
        </div>
      ))}
    </div>
  );
}
