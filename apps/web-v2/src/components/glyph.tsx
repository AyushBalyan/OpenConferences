const paths: Record<string, string> = {
  'My account': 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  Organisation: 'M3 21h18 M5 21V4h14v17 M9 8h1m4 0h1 M9 12h1m4 0h1 M11 21v-5h2v5',
  'Create a conference': 'M12 4v16M4 12h16',
  Analytics: 'M3 20h18M6 16v-4m6 4V4m6 12V8',
  Calendar: 'M3 5h18v16H3z M7 3v4m10-4v4M3 10h18',
  Previous: 'M15 6l-6 6 6 6',
  Next: 'M9 6l6 6-6 6',
  Overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Submissions: 'M5 2h10l4 4v16H5z M14 2v5h5 M9 11h6 M9 15h6',
  'My papers': 'M3 6h7l2 2h9v12H3z',
  'Submit a paper': 'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
  'My reviews': 'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
  Reviews: 'M9 4H5v18h14V4h-4 M9 2h6v5H9z M8 14l3 3 5-6',
  Decisions: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9 M8 12l3 3 5-6',
  Registration: 'M3 5h18v14H3z M3 10h18 M7 15h3',
  Messages: 'M3 5h18v14H3z M3 6l9 7 9-7',
  People:
    'M14 21v-2a6 6 0 0 0-12 0v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a4 4 0 0 1 0 7 M17 14q5 1 5 7',
  Settings:
    'M9 4l1-2h4l1 2 2 1 2-.3 2 3.5-1 2v3.5l1 2-2 3.5-2-.3-2 1-1 2h-4l-1-2-2-1-2 .3-2-3.5 1-2v-3.5l-1-2 2-3.5 2 .3z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  Search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  Clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  Moon: 'M20 15A9 9 0 0 1 9 3a9.2 9.2 0 1 0 11 12z',
  Menu: 'M3 6h18M3 12h18M3 18h18',
  Home: 'M3 11l9-8 9 8M5 10v11h14V10 M10 21v-7h4v7',
  Arrow: 'M4 12h16m-6-6 6 6-6 6',
  Close: 'M6 6l12 12M6 18 18 6',
  Logo: 'M4 16V7a3 3 0 0 1 3-3h9M20 8v9a3 3 0 0 1-3 3H8M9 9h6v6H9z',
};
export function Glyph({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.Overview} />
    </svg>
  );
}
