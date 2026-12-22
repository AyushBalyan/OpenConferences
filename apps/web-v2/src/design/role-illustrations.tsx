import { CampusArt } from './campus-art';
import s from './role-illustrations.module.css';

function Calendar() {
  return (
    <g transform="translate(191 70) rotate(5 63 56)">
      <path fill="#154f44" d="M10 0H124L155 112H28Z" />
      <rect y="5" width="128" height="111" rx="9" fill="#dda66e" />
      <rect width="128" height="111" rx="9" fill="#fff9df" />
      <path fill="#e67950" d="M0 26V9Q0 0 9 0H119Q128 0 128 9V26Z" />
      {[21, 49, 78, 106].map((x) => (
        <g key={x}>
          <circle cx={x} cy="12" r="5" fill="#ad503f" />
          <path d={`M${x} 11v-18`} stroke="#215e51" strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
      {Array.from({ length: 20 }, (_, i) => (
        <rect
          key={i}
          x={14 + (i % 5) * 22}
          y={35 + Math.floor(i / 5) * 18}
          width="13"
          height="11"
          rx="2"
          fill={i === 8 ? '#ed8755' : '#b8d4ba'}
        />
      ))}
      <circle
        className={s.mark}
        cx="86.5"
        cy="58.5"
        r="14"
        stroke="#d36140"
        fill="none"
        strokeWidth="3"
        pathLength="1"
      />
    </g>
  );
}

function WritingDesk() {
  return (
    <>
      <g className={s.plane}>
        <use href="#Authors-plane" transform="translate(-48 -53) scale(.4)" />
      </g>
      <g transform="translate(34 161)">
        {['#216456', '#d97548', '#45887c'].map((color, i) => (
          <g key={color} transform={`translate(${[0, 9, 3][i]} ${-21 * i})`}>
            <rect width="120" height="22" rx="5" fill={color} />
            <path fill="#ffe8b3" d="M39 4h81q-5 7 0 14H39q-7-7 0-14" />
            <path stroke="#e7ba73" strokeWidth="3" d="M10 0v22M17 0v22" />
          </g>
        ))}
      </g>
      <g transform="translate(162 40) rotate(9 55 70)">
        <rect x="6" y="6" width="107" height="140" fill="#dfb279" />
        <rect x="3" y="3" width="107" height="140" fill="#f6dfa9" />
        <path fill="#fff9df" d="M0 0h84l23 22v118H0Z" />
        <path fill="#e9c887" d="M84 0v22h23Z" />
        <path stroke="#246758" strokeWidth="6" d="M15 23h51" />
        <path
          stroke="#9ab9a4"
          strokeWidth="3"
          d="M15 37h75M15 46h69M15 55h74M15 64h41M15 80h75M15 89h67M15 98h74M15 107h48"
        />
        <path
          className={s.mark}
          pathLength="1"
          stroke="#377564"
          fill="none"
          strokeWidth="2"
          d="M16 124q22-23 10 0t9-6q-6 13 8 3t6 0h12"
        />
      </g>
      <g className={s.pencil} transform="translate(230 168) rotate(37)">
        <path fill="#f9bd50" d="M-8-114H8v96L0 0l-8-18Z" />
        <path fill="#df8541" d="M2-114h6v96H2Z" />
        <path fill="#ffdeb0" d="M-8-18H8L0 0Z" />
        <path fill="#164c45" d="M-3-7h6L0 0ZM-8-114H8v10H-8Z" />
        <path fill="#e5744a" d="M-8-114v-9q0-4 4-4h8q4 0 4 4v9Z" />
      </g>
    </>
  );
}

function Review() {
  return (
    <>
      <g transform="translate(87 33) rotate(-8 65 75)">
        <rect x="-6" y="5" width="137" height="152" rx="4" fill="#eac385" />
        <rect width="137" height="152" rx="4" fill="#fff9df" />
        <path stroke="#256557" strokeWidth="7" d="M16 21h70" />
        {[41, 78, 115].map((y, i) => (
          <g key={y} transform={`translate(16 ${y})`}>
            <rect width="19" height="19" rx="4" fill="#c8e2b8" />
            <path
              className={s.mark}
              style={{ animationDelay: i * 135 + 'ms' }}
              d="M4 8l5 6L22-3"
              stroke="#21775e"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              pathLength="1"
            />
            <path stroke="#97b9a4" strokeWidth="4" d="M30 3h74M30 12h65M30 21h44" />
          </g>
        ))}
        <path fill="#ee9461" d="M110 13h35v16h-35Z" />
      </g>
      <g className={s.lens} transform="translate(224 99)">
        <path stroke="#ed9c52" strokeWidth="13" d="M32 32l25 25" />
        <path stroke="#174f46" strokeWidth="22" strokeLinecap="round" d="M51 51l37 37" />
        <path stroke="#498779" strokeWidth="4" strokeLinecap="round" d="M56 49l33 33" />
        <circle r="48" fill="#dcf8ec" fillOpacity=".65" stroke="#185749" strokeWidth="10" />
        <circle r="42" fill="none" stroke="#edb66b" strokeWidth="3" />
        <path
          stroke="#fffef1"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
          d="M-32-8Q-28-26-9-32"
        />
        <path stroke="#da7044" strokeWidth="4" fill="none" d="M-30 14q22-4 42 0" />
      </g>
    </>
  );
}

const scenes = { Organisers: Calendar, Authors: WritingDesk, Reviewers: Review };

export function RoleIllustration({ role }: { role: keyof typeof scenes }) {
  const Subject = scenes[role];
  const sun = role === 'Authors' ? 226 : role === 'Reviewers' ? 288 : 161;
  return (
    <svg
      data-scene=""
      viewBox="0 0 360 216"
      className={s.scene}
      aria-hidden="true"
      focusable="false"
    >
      <CampusArt prefix={role} />
      <path fill={`url(#${role}-sky)`} d="M0 0h360v216H0Z" />
      <path
        fill={role === 'Authors' ? '#ffcca3' : '#85beef'}
        opacity={role === 'Organisers' ? 0 : 0.35}
        d="M0 0h360v216H0Z"
      />
      <circle cx={sun} cy="64" r="37" fill={`url(#${role}-sun)`} />
      <use href={`#${role}-cloud`} transform="translate(-21 31) scale(.55)" />
      <use href={`#${role}-cloud`} transform="translate(210 49) scale(.68)" />
      <path fill="#96bfab" d="M0 102Q61 55 113 89T247 90T360 74V165H0Z" />
      <path fill="#609c84" d="M0 123Q74 75 178 111T360 88V160H0Z" />
      <use href={`#${role}-grove`} transform="translate(31 155) scale(.81)" fill="#327862" />
      <use href={`#${role}-grove`} transform="translate(333 155) scale(.72)" fill="#347b60" />
      <path fill={`url(#${role}-field)`} d="M0 128Q137 157 360 124V216H0Z" />
      {role === 'Organisers' ? (
        <>
          <use href="#Organisers-hall" transform="translate(107 100) scale(.57)" />
          <path fill="#f8df9f" d="M95 147h24q-67 25 74 69H66q-65-40 29-69" />
          <use
            className={s.birds}
            href="#Organisers-birds"
            transform="translate(-31 -52) scale(.46)"
          />
        </>
      ) : (
        <path fill="#e6aa6e" d="M0 154h360v62H0Z" />
      )}
      <ellipse
        cx={role === 'Organisers' ? 263 : 174}
        cy="187"
        rx={role === 'Organisers' ? 88 : 144}
        ry="10"
        fill="#633e23"
        opacity=".19"
      />
      <Subject />
      <path
        fill={`url(#${role}-shade)`}
        d="M0 151q26 15 28 46q10-22 39-19l-20 25q31-13 50 13H0ZM360 155q-26 13-26 45q-10-18-37-15l19 20q-36-12-62 11h106Z"
      />
      {[16, 44, 328, 348].map((x, i) => (
        <use
          key={x}
          href={`#${role}-flower`}
          transform={`translate(${x} 219) rotate(${i % 2 ? 14 : -17}) scale(${i % 2 ? 0.65 : 0.91})`}
          fill={i % 2 ? '#ffbd77' : '#fff2b6'}
        />
      ))}
      <path
        d="M0 0h360v216H0Z"
        filter={`url(#${role}-grain)`}
        opacity=".105"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
