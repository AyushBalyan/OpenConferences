'use client';

import { useState } from 'react';
import {
  Loading,
  BarList,
  ColumnChart,
  SegmentBar,
  Stat,
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  FileDrop,
  Illustration,
  ILLUSTRATION_NAMES,
  Message,
  Modal,
  NavMenu,
  OverviewHeader,
  PageHeader,
  QueueChips,
  LockedSection,
  SectionCard,
  SelectField,
  SidePanel,
  Tabs,
  TextArea,
  TextField,
  Toasts,
  ViewSwitch,
  type Column,
  type Toast,
} from '@/components';
import { BRAND_SAMPLES, brandStyle, fitBrandColour } from '@/design/brand';
import { DEFAULT_THEME, STYLES, THEME_KEYS, THEMES, type ThemeKey } from '@/design/themes';
import page from './design.module.css';

interface Paper {
  number: string;
  title: string;
  status: 'needs' | 'declined' | 'ready';
}

const PAPERS: Paper[] = [
  { number: '095', title: 'Sediment plumes seen from low-cost cameras', status: 'needs' },
  {
    number: '112',
    title: 'Tide-gauge anomaly detection with change-point models',
    status: 'declined',
  },
  { number: '041', title: 'Storm-surge ensembles on commodity GPUs', status: 'ready' },
];

const STATUS: Record<Paper['status'], { tone: 'attention' | 'late' | 'good'; label: string }> = {
  needs: { tone: 'attention', label: 'Needs 3' },
  declined: { tone: 'late', label: '1 declined' },
  ready: { tone: 'good', label: 'Ready to decide' },
};

const COLUMNS: Column<Paper>[] = [
  { key: 'paper', heading: 'Paper', cell: (row) => row.title },
  { key: 'number', heading: 'Number', cell: (row) => row.number },
  {
    key: 'status',
    heading: 'Status',
    cell: (row) => <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>,
  },
];

const QUEUES = [
  { key: 'all', label: 'All', count: 142 },
  { key: 'needs', label: 'Needs reviewers', count: 47 },
  { key: 'overdue', label: 'Overdue', count: 12 },
] as const;

const VIEWS = [
  { key: 'paper', label: 'By paper' },
  { key: 'reviewer', label: 'By reviewer' },
] as const;

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'recorded', label: 'Recorded' },
] as const;

const BRANDS = ['', ...BRAND_SAMPLES] as const;

/** Every component in every theme, with invented content. Not part of the product's menu. */
export function Showcase() {
  const [theme, setTheme] = useState<ThemeKey>(DEFAULT_THEME);
  const [brand, setBrand] = useState<string>('');
  const [queue, setQueue] = useState<(typeof QUEUES)[number]['key']>('needs');
  const [view, setView] = useState<(typeof VIEWS)[number]['key']>('paper');
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('pending');
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [email, setEmail] = useState('k.tanaka@');

  const fitted = brand ? fitBrandColour(brand, theme) : null;
  const open = PAPERS.find((paper) => paper.number === selected) ?? null;
  const emailError = /^\S+@\S+\.\S+$/.test(email)
    ? undefined
    : 'Enter the whole address, such as name@university.edu.';

  const save = () => {
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setToasts((list) => [
        ...list.slice(-2),
        { id: String(Date.now()), tone: 'good', text: 'Saved.' },
      ]);
    }, 900);
  };

  return (
    <div
      data-style={THEMES[theme].style}
      data-theme={theme}
      className={page.root}
      style={fitted ? brandStyle(fitted) : undefined}
    >
      <div className={page.column}>
        <PageHeader
          title="Core components"
          lead={`${STYLES[THEMES[theme].style].name}, ${THEMES[theme].name}`}
        >
          <div className={page.row}>
            <SelectField
              label="Theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value as ThemeKey)}
            >
              {THEME_KEYS.map((key) => (
                <option key={key} value={key}>
                  {STYLES[THEMES[key].style].name}: {THEMES[key].name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Brand colour"
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
              hint={fitted?.adjusted ? 'Adjusted so its text stays readable.' : undefined}
            >
              {BRANDS.map((value) => (
                <option key={value} value={value}>
                  {value === '' ? 'None' : value}
                </option>
              ))}
            </SelectField>
          </div>
        </PageHeader>

        <OverviewHeader
          kicker="Coastal Data Symposium 2027"
          title="Reviews are under way"
          text="259 of 426 in · due 12 Dec"
        >
          <Badge tone="attention">47 papers need reviewers</Badge>
        </OverviewHeader>

        <div className={page.grid}>
          <SectionCard title="Buttons">
            <div className={page.row}>
              <Button kind="main" busy={busy} onClick={save}>
                {busy ? 'Saving' : 'Save changes'}
              </Button>
              <Button>Second action</Button>
              <Button kind="quiet">Quiet action</Button>
              <Button kind="danger" onClick={() => setModal(true)}>
                Release reviewer
              </Button>
              <Button kind="main" disabled>
                Not available
              </Button>
            </div>
          </SectionCard>

          <SectionCard title="Chips, badges and switches">
            <QueueChips
              label="Filter papers"
              options={QUEUES}
              current={queue}
              onChange={setQueue}
            />
            <div className={page.row}>
              <Badge tone="good">Submitted</Badge>
              <Badge tone="late">Overdue by 3 days</Badge>
              <Badge tone="danger">Payment failed</Badge>
              <Badge>Not started</Badge>
              <Badge tone="action">2 in draft</Badge>
            </div>
            <div className={page.row}>
              <ViewSwitch label="View" options={VIEWS} current={view} onChange={setView} />
              <Tabs label="Decisions" options={TABS} current={tab} onChange={setTab} />
            </div>
          </SectionCard>

          <SectionCard title="Fields">
            <div className={page.fields}>
              <TextField
                label="Paper title"
                defaultValue="Tide-gauge anomaly detection"
                hint="As it should appear in the programme."
              />
              <TextField
                label="Email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                error={emailError}
              />
              <SelectField label="Track" defaultValue="sensing">
                <option value="sensing">Sensing</option>
                <option value="modelling">Modelling</option>
              </SelectField>
              <TextField label="Review deadline" type="date" defaultValue="2027-12-12" />
            </div>
            <TextArea label="Reason" placeholder="Overdue and not answering reminders" />
            <div className={page.row}>
              <Choice label="I am the corresponding author" defaultChecked />
              <Choice type="radio" name="decision" label="Accept" defaultChecked />
              <Choice type="radio" name="decision" label="Reject" />
            </div>
            <FileDrop
              label="Drop your PDF here, or choose a file"
              hint="PDF, up to 50 MB"
              accept="application/pdf"
              onFile={() => undefined}
            />
          </SectionCard>

          <LockedSection
            title="A locked section"
            editing={unlocked}
            onEdit={() => setUnlocked(true)}
          >
            <TextField
              label="Days to finish a review"
              hint="Locked until the pencil is pressed."
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
            {unlocked ? (
              <div className={page.row}>
                <Button kind="main" onClick={() => setUnlocked(false)}>
                  Save
                </Button>
                <Button kind="quiet" onClick={() => setUnlocked(false)}>
                  Cancel
                </Button>
              </div>
            ) : null}
          </LockedSection>

          <SectionCard title="Messages">
            <Message tone="good">4 papers assigned. 3 emails sent.</Message>
            <Message tone="danger">
              Couldn&apos;t save. Check your connection and try again.
            </Message>
            <Message tone="attention">This paper needs one more reviewer.</Message>
          </SectionCard>

          <SectionCard title="Menu">
            <div className={page.menu}>
              <NavMenu
                label="Conference"
                currentHref="/design"
                entries={[
                  { href: '/design#submissions', label: 'Submissions', section: 'submissions' },
                  { href: '/design', label: 'Reviews', section: 'reviews', count: 47 },
                  { href: '/design#decisions', label: 'Decisions', section: 'decisions' },
                  { href: '/design#registration', label: 'Registration', section: 'registration' },
                ]}
              />
            </div>
          </SectionCard>

          <SectionCard title="Empty state">
            <EmptyState
              illustration="noReviewers"
              title="Invite your first reviewers"
              text="Reviewers you invite appear here once they accept."
            >
              <Button kind="main">Invite reviewers</Button>
            </EmptyState>
          </SectionCard>
        </div>

        <div className={page.split}>
          <DataList
            caption="Papers that need reviewers"
            columns={COLUMNS}
            rows={PAPERS}
            rowKey={(row) => row.number}
            selectedKey={selected}
            onSelect={(row) => setSelected(row.number)}
            loading={busy}
            total={47}
            hasMore
            onReachEnd={() => undefined}
          />
          {open ? (
            <SidePanel
              kicker={`Paper ${open.number}`}
              title={open.title}
              onClose={() => setSelected(null)}
            >
              Details open in a sheet over the page. Press the dimmed part to close it.
            </SidePanel>
          ) : null}
        </div>

        <SectionCard
          title="Charts"
          text="A card can open with a coloured square, a line of text and a small drawing."
          mark="reviews"
          illustration="reviewSubmitted"
        >
          <Stat value="259 of 426" label="Reviews in" note="61% of the reviews assigned." />
          <SegmentBar
            label="Reviews by how far they are"
            parts={[
              { label: 'In', count: 259, tone: 'strong' },
              { label: 'Started, not sent', count: 41, tone: 'medium' },
              { label: 'Not started', count: 126, tone: 'light' },
              { label: 'Closed unfinished', count: 8, tone: 'muted' },
              { label: 'Overdue', count: 12, tone: 'alert' },
              { label: 'Waiting on you', count: 6, tone: 'attention' },
            ]}
          />
          <ColumnChart
            label="Papers submitted by day"
            unit={['paper', 'papers']}
            columns={[3, 1, 0, 4, 6, 2, 5, 9, 7, 12, 8, 15, 22, 31].map((count, index) => ({
              label: `${index + 1} Nov`,
              count,
            }))}
          />
          <BarList
            label="Reviewers with the most papers"
            rows={[
              { label: 'K. Tanaka', count: 9 },
              { label: 'A. Okonkwo', count: 7 },
              { label: 'M. Lindqvist', count: 4 },
            ]}
          />
        </SectionCard>

        <SectionCard title="Loading">
          <div className={page.row}>
            <Loading label="Loading lines" shape="lines" />
          </div>
          <Loading label="Loading a form" shape="form" count={2} />
          <Loading label="Loading cards" shape="cards" count={3} />
          <Loading label="Loading the overview" shape="overview" />
        </SectionCard>

        <SectionCard title="Illustrations">
          <div className={page.row}>
            {ILLUSTRATION_NAMES.map((name) => (
              <Illustration key={name} name={name} decorative={false} />
            ))}
          </div>
        </SectionCard>
      </div>

      <Modal
        open={modal}
        warning
        kicker="Release a reviewer"
        title="Take J. Pereira off this paper?"
        onClose={() => setModal(false)}
        actions={
          <>
            <Button onClick={() => setModal(false)}>Cancel</Button>
            <Button kind="danger" onClick={() => setModal(false)}>
              Release reviewer
            </Button>
          </>
        }
      >
        The paper drops to 1 of 3 reviewers and goes back to Needs reviewers.
      </Modal>
      <Toasts toasts={toasts} />
    </div>
  );
}
