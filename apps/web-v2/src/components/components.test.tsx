import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Badge,
  BarList,
  ColumnChart,
  SectionCard,
  SegmentBar,
  SidePanel,
  Button,
  DataList,
  EmptyState,
  Illustration,
  Loading,
  LockedSection,
  ILLUSTRATION_NAMES,
  Message,
  NavMenu,
  OptionCards,
  QueueChips,
  SelectField,
  Tabs,
  TextField,
} from './index';

const html = renderToStaticMarkup;

describe('Button', () => {
  it('is a plain button unless told otherwise', () => {
    expect(html(<Button>Save</Button>)).toContain('type="button"');
  });

  it('says it is busy and shows a spinner', () => {
    const markup = html(
      <Button kind="main" busy>
        Saving
      </Button>,
    );
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('<svg');
  });
});

describe('fields', () => {
  it('ties the label, hint and error to the field', () => {
    const markup = html(
      <TextField id="email" label="Email" hint="Work address" error="Enter the whole address." />,
    );
    expect(markup).toContain('<label for="email"');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('aria-describedby="email-hint email-error"');
    expect(markup).toContain('id="email-error"');
  });

  it('preserves external instructions when validation changes', () => {
    const markup = html(
      <TextField id="title" label="Title" aria-describedby="guide" error="Include a title" />,
    );
    expect(markup).toContain('aria-describedby="guide title-error"');
    expect(markup).toContain('aria-live="polite"');
  });

  it('leaves a valid field unmarked', () => {
    const markup = html(
      <SelectField id="track" label="Track">
        <option>Sensing</option>
      </SelectField>,
    );
    expect(markup).not.toContain('aria-invalid');
    expect(markup).not.toContain('aria-describedby');
  });
});

describe('controls', () => {
  const options = [
    { key: 'all', label: 'All', count: 142 },
    { key: 'needs', label: 'Needs reviewers', count: 47 },
  ] as const;

  it('marks exactly one queue chip as current', () => {
    const markup = html(
      <QueueChips label="Filter papers" options={options} current="needs" onChange={() => {}} />,
    );
    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(markup).toContain('aria-label="Filter papers"');
  });

  it('lets only the current tab take keyboard focus', () => {
    const markup = html(
      <Tabs label="Decisions" options={options} current="all" onChange={() => {}} />,
    );
    expect(markup.match(/tabindex="0"/g)).toHaveLength(1);
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it('writes a badge as text', () => {
    expect(html(<Badge tone="late">Overdue by 3 days</Badge>)).toContain('Overdue by 3 days');
  });
});

describe('DataList', () => {
  const columns = [{ key: 'title', heading: 'Paper', cell: (row: { title: string }) => row.title }];
  const rows = [{ title: 'First' }, { title: 'Second' }];

  it('marks the selected row and counts what is shown', () => {
    const markup = html(
      <DataList
        caption="Papers"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.title}
        selectedKey="Second"
        onSelect={() => {}}
        total={47}
        hasMore
        onReachEnd={() => {}}
      />,
    );
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(markup).toContain('Showing 2 of 47');
    // Scrolling loads more; the button does the same from the keyboard.
    expect(markup).toContain('Show more');
  });

  it('has no button once everything is loaded', () => {
    const markup = html(
      <DataList caption="Papers" columns={columns} rows={rows} rowKey={(row) => row.title} />,
    );
    expect(markup).not.toContain('Show more');
    expect(markup).not.toContain('Showing');
  });

  it('never reports no matches or offers pagination after a failed read', () => {
    const markup = html(
      <DataList
        caption="Papers"
        columns={columns}
        rows={[]}
        rowKey={(row) => row.title}
        failure={<Message tone="danger">Try again</Message>}
        empty="No papers"
        hasMore
        onReachEnd={() => {}}
      />,
    );
    expect(markup).toContain('Try again');
    expect(markup).not.toMatch(/No papers|Show more|<table/);
  });
  it('announces a single loading label and hides the placeholder rows', () => {
    const markup = html(
      <DataList
        caption="Papers"
        columns={columns}
        rows={[]}
        rowKey={(row) => row.title}
        loading
        empty="No papers"
      />,
    );
    expect(markup).toContain('Loading Papers');
    expect(markup).toContain('<tr aria-hidden="true">');
    expect(markup).not.toContain('No papers');
  });
  it('shows the empty state in place of an empty list', () => {
    const markup = html(
      <DataList
        caption="Papers"
        columns={columns}
        rows={[]}
        rowKey={(row) => row.title}
        empty={
          <EmptyState illustration="noPapers" title="No papers yet" text="They appear here." />
        }
      />,
    );
    expect(markup).toContain('No papers yet');
    expect(markup).not.toContain('<table');
  });
});

describe('messages and menu', () => {
  it('announces a problem as an alert and a success as a status', () => {
    expect(html(<Message tone="danger">Couldn&apos;t save.</Message>)).toContain('role="alert"');
    expect(html(<Message tone="good">Saved.</Message>)).toContain('role="status"');
  });

  it('marks the current menu item', () => {
    const markup = html(
      <NavMenu
        label="Conference"
        currentHref="/reviews"
        entries={[
          { href: '/submissions', label: 'Submissions' },
          { href: '/reviews', label: 'Reviews', count: 47 },
        ]}
      />,
    );
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain('47');
  });
});

describe('illustrations', () => {
  it('has sixteen drawings', () => {
    expect(ILLUSTRATION_NAMES).toHaveLength(16);
  });

  it.each(ILLUSTRATION_NAMES)('%s is hidden when decorative and named when not', (name) => {
    expect(html(<Illustration name={name} />)).toContain('aria-hidden="true"');
    expect(html(<Illustration name={name} decorative={false} />)).toMatch(/aria-label="[A-Z]/);
  });
});

describe('LockedSection', () => {
  it('disables everything inside and offers a named edit button while locked', () => {
    const markup = html(
      <LockedSection title="Dates" editing={false} onEdit={() => undefined}>
        <TextField label="Reviews are due" value="" onChange={() => undefined} />
      </LockedSection>,
    );
    expect(markup).toContain('aria-label="Edit dates"');
    expect(markup).toMatch(/<fieldset[^>]*disabled/);
  });

  it('unlocks its fields and drops the edit button while being edited', () => {
    const markup = html(
      <LockedSection title="Dates" editing onEdit={() => undefined}>
        <TextField label="Reviews are due" value="" onChange={() => undefined} />
      </LockedSection>,
    );
    expect(markup).not.toContain('aria-label="Edit dates"');
    expect(markup).not.toMatch(/<fieldset[^>]*disabled/);
  });

  it('has no edit button for someone who may only look', () => {
    const markup = html(
      <LockedSection title="Dates" editing={false} canEdit={false} onEdit={() => undefined}>
        <span>x</span>
      </LockedSection>,
    );
    expect(markup).not.toContain('Edit dates');
  });
});

describe('charts', () => {
  it('names every part of a split bar in words, with its count and share', () => {
    const markup = html(
      <SegmentBar
        label="Reviews"
        parts={[
          { label: 'In', count: 3, tone: 'strong' },
          { label: 'Not started', count: 1, tone: 'light' },
          { label: 'Closed', count: 0, tone: 'muted' },
        ]}
      />,
    );
    expect(markup).toContain('aria-label="Reviews. In: 3 (75%), Not started: 1 (25%)."');
    // A part with nothing has no piece of the bar, but stays in the list underneath.
    expect(markup.match(/title="/g)).toHaveLength(2);
    expect(markup.match(/<li/g)).toHaveLength(3);
  });

  it('says in words which column is the tallest', () => {
    const markup = html(
      <ColumnChart
        label="Papers by day"
        unit={['paper', 'papers']}
        columns={[
          { label: '1 Nov', count: 1 },
          { label: '2 Nov', count: 4 },
        ]}
      />,
    );
    expect(markup).toContain('aria-label="Papers by day. Most: 4 papers, 2 Nov."');
    expect(markup).toContain('title="1 Nov: 1 paper"');
  });

  it('draws nothing when there is nothing to count', () => {
    expect(html(<ColumnChart label="x" unit={['a', 'b']} columns={[]} />)).toBe('');
    expect(html(<BarList label="x" rows={[]} />)).toBe('');
  });

  it('opens a card with its text and a hidden drawing', () => {
    const markup = html(
      <SectionCard title="Reviews" text="How far along." mark="reviews" illustration="allDone">
        body
      </SectionCard>,
    );
    expect(markup).toContain('How far along.');
    expect(markup).toContain('aria-hidden="true"');
  });
});

describe('SidePanel', () => {
  it('is a named sheet with a dimmed page behind it that is not read out', () => {
    const markup = html(
      <SidePanel kicker="Paper 112" title="Tide gauges" onClose={() => undefined}>
        body
      </SidePanel>,
    );
    expect(markup).toMatch(/<div[^>]*data-scrim=""[^>]*aria-hidden="true"/);
    expect(markup).toMatch(/<div role="dialog" aria-modal="true"[^>]*aria-labelledby=/);
    expect(markup).toContain('Close details');
  });
});

describe('OptionCards', () => {
  it('is one group of radios, each named by its label and described by its line', () => {
    const markup = html(
      <OptionCards
        legend="Outcome"
        value="ACCEPT"
        onChange={() => undefined}
        options={[
          { value: 'ACCEPT', label: 'Accept', text: 'The paper goes on.' },
          { value: 'REJECT', label: 'Reject' },
        ]}
      />,
    );
    expect(markup).toContain('<legend');
    expect(markup.match(/type="radio"/g)).toHaveLength(2);
    expect(markup.match(/\schecked=""/g)).toHaveLength(1);
    expect(markup.match(/aria-describedby=/g)).toHaveLength(1);
    expect(new Set(markup.match(/name="[^"]+"/g)).size).toBe(1);
  });
});

describe('Loading', () => {
  it('says what is loading to a screen reader and hides its shapes', () => {
    const markup = html(<Loading label="Loading the overview" shape="overview" />);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-label="Loading the overview"');
    // Every grey shape is hidden from screen readers; only the label is heard.
    expect(markup.match(/<span[^>]*aria-hidden="true"/g)?.length).toBeGreaterThan(10);
    expect(markup).not.toMatch(/>[A-Za-z]/);
  });

  it.each(['lines', 'card', 'cards', 'form', 'page', 'overview', 'queue'] as const)(
    'draws the %s shape',
    (shape) => {
      expect(html(<Loading label="Loading" shape={shape} />)).toContain(`data-shape="${shape}"`);
    },
  );

  it('draws as many lines as asked', () => {
    expect(html(<Loading label="x" shape="lines" count={5} />).match(/<span/g)).toHaveLength(5);
  });
});
