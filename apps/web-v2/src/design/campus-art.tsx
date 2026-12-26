/** Reusable SVG symbols. A scene prefix isolates paint servers and nested references. */
export function CampusArt({ prefix }: { prefix: string }) {
  return (
    <defs>
      <linearGradient id={prefix + '-sky'} x2="0" y2="1">
        <stop stopColor="#90cfc4" />
        <stop offset=".32" stopColor="#d5ebd4" />
        <stop offset=".55" stopColor="#ffedc4" />
      </linearGradient>
      <linearGradient id={prefix + '-sun'} x2="0" y2="1">
        <stop stopColor="#ffb66f" />
        <stop offset="1" stopColor="#ffe6ab" />
      </linearGradient>
      <linearGradient id={prefix + '-field'} x2=".4" y2="1">
        <stop stopColor="#bace74" />
        <stop offset="1" stopColor="#4d9965" />
      </linearGradient>
      <linearGradient id={prefix + '-shade'}>
        <stop stopColor="#3b8570" />
        <stop offset="1" stopColor="#164c45" />
      </linearGradient>
      <filter id={prefix + '-grain'}>
        <feTurbulence type="fractalNoise" baseFrequency=".76" numOctaves="3" stitchTiles="stitch" />
      </filter>
      <path id={prefix + '-cypress'} d="M-2 0v-16C-27-19-8-112 0-126C9-109 27-23 2-16V0Z" />
      <g id={prefix + '-grove'}>
        <use href={'#' + prefix + '-cypress'} transform="translate(-21 0) scale(.65)" />
        <use href={'#' + prefix + '-cypress'} transform="scale(1.05)" />
        <use href={'#' + prefix + '-cypress'} transform="translate(21 3) scale(.84)" />
      </g>
      <path id={prefix + '-arch'} d="M0 0v-28a7 7 0 0 1 14 0V0Z" />
      <g id={prefix + '-wing'}>
        <path fill="#ffecbc" d="M0 0h118v83H0z" />
        <path fill="#d58455" d="M-9 0l22-22h106V0Z" />
        <path fill="#c98a5b" d="M0 0h118v7H0z" />
        <g fill="#306359">
          {[10, 31, 52, 73, 94].map((x) => (
            <use key={x} href={'#' + prefix + '-arch'} x={x} y="55" />
          ))}
        </g>
        <path d="M0 61h118v5H0Z" fill="#ebbc82" />
      </g>
      <g id={prefix + '-flower'}>
        <path
          d="M0 0q-3-19 6-38M0-8q-19-4-18-16Q-5-21 0-8M1-16q12-14 17-10Q15-18 1-16"
          fill="#90b76b"
          stroke="#90b76b"
          strokeWidth="2"
        />
        <path d="M6-37q-16-9-5-11q-2-12 6-4q11-9 8 2q8 7-9 13" />
      </g>
      <g id={prefix + '-hall'}>
        <use href={'#' + prefix + '-wing'} x="-178" />
        <use href={'#' + prefix + '-wing'} transform="scale(-1 1) translate(-178 0)" />
        <path fill="#e5a965" d="M-52-63H52v79H-52Z" />
        <path fill="#fce3a2" d="M-52-63H6V0h-58Z" />
        <path
          fill={`url(#${prefix}-shade)`}
          d="M-60-62v-7h5q4-43 50-52v-12h10v12q46 9 50 52h5v7Z"
        />
        <path
          d="M0-147v20M-5-118q-29 18-29 48M0-118v48M6-118q25 17 27 48"
          fill="none"
          stroke="#30665b"
          strokeWidth="3"
        />
        <path d="M-52-59H52v5H-52Z" fill="#c98955" />
        <g fill="#315b50">
          {[-39, -18, 4, 25].map((x) => (
            <use
              key={x}
              href={'#' + prefix + '-arch'}
              transform={`translate(${x} -22) scale(.8)`}
            />
          ))}
        </g>
        <path fill="#25594c" d="M-71-2H71v80H-71Z" />
        <path fill="#ffebbc" d="M-86 0L0-36 86 0v8H-86Z" />
        <path fill="#cf8658" d="M-64-2 0-28 64-2Z" />
        <circle cy="-12" r="7" fill="#ffedb7" />
        {[-70, -44, -18, 8, 34, 60].map((x) => (
          <path key={x} fill="#ffeab4" d={`M${x} 8h12v4h-2v54h2v5h-12v-5h2V12h-2Z`} />
        ))}
        <path fill="#e8b67e" d="M-77 71H77v5H-77ZM-84 77H84v6H-84Z" />
      </g>
      <g
        id={prefix + '-birds'}
        fill="none"
        stroke="#437168"
        strokeWidth="2.6"
        strokeLinecap="round"
      >
        <path d="M515 160q9-1 14 7q4-10 14-12M552 138q7-1 10 5q4-7 11-8M595 168q6 1 9 6q5-8 12-8" />
      </g>
      <g id={prefix + '-plane'}>
        <path fill="#477f77" d="M311 233 472 180 359 297 348 257Z" />
        <path fill="#fafff5" d="m299 224 173-44-124 77Z" />
        <path fill="#b7d4cd" d="m348 257 124-77-113 117Z" />
        <path fill="#3f766f" d="M359 297l12-41 101-76Z" />
        <path fill="#fffdf2" d="m371 251 101-71-49 106Z" />
      </g>
      <path
        id={prefix + '-cloud'}
        d="M0 25Q29 18 62 18Q98 -8 125 12Q154 -15 199 15L267 25Z"
        fill="#fff8df"
      />
    </defs>
  );
}

export function Wildflowers({
  prefix,
  count,
  width,
  base,
}: {
  prefix: string;
  count: number;
  width: number;
  base: number;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <use
          key={i}
          href={'#' + prefix + '-flower'}
          fill={['#f7b87d', '#fbe7a5', '#ffeec9'][i % 3]}
          transform={`translate(${(i * 179) % width} ${base + ((i * 43) % 118)}) rotate(${i % 2 ? 14 : -18}) scale(${0.45 + (i % 7) * 0.14})`}
        />
      ))}
    </>
  );
}
