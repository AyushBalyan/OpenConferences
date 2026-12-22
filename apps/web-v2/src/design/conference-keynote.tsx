import s from './conference-keynote.module.css';

function Speaker() {
  return (
    <g className={s.speaker}>
      <g transform="translate(342 187)">
        {/* Hair, profile and neck */}
        <path fill="#203f3e" d="M-26 90Q-65 87-49 45Q-66 12-37-5Q-32-37 8-28Q38-30 35 8L15 88Z" />
        <path fill="#bd694a" d="M-10 20H13L17 66H-16Z" />
        <path
          fill="#ec996a"
          d="M-9 11Q12 7 20-13L32 0L33 12L40 22L33 24Q33 46 18 43L-5 34L-10 26Q-26 14-16 10Z"
        />
        <circle cx="26" cy="10" r="2.3" fill="#203f3e" />
        <path d="M32 30q-6 2-9-3" fill="none" stroke="#873f36" strokeWidth="2" />
        <circle cx="-11" cy="24" r="5" fill="#ffdc83" />
        {/* Raised hand and sleeve */}
        <g className={s.gesture}>
          <path
            fill="#ed9f70"
            d="M119 75l16-17 1-17q2-6 6 0l2 10 29-18q8-2 4 5l-14 11 19-4q8 2 1 7l-27 14-19 23Z"
          />
          <path fill="#b64e35" d="M27 57Q46 53 77 97L123 66 143 88Q96 160 72 147L28 123Z" />
        </g>
        <path fill="#e97c4c" d="M-50 176L-68 104Q-67 67-13 51L2 65 16 52Q58 58 62 116L53 176Z" />
        <path fill="#fff0c3" d="M-15 51L3 62 17 51 6 123Z" />
        <path fill="#bf5136" d="M-14 51L7 123-33 82-22 76-32 64ZM17 51L6 123 37 77 28 73 32 61Z" />
        <path stroke="#204f47" strokeWidth="5" fill="none" d="M64 138Q100 62 57 45" />
        <path stroke="#204f47" strokeLinecap="round" strokeWidth="12" d="M56 45l-9-5" />
        <path fill="#21584e" d="M-86 138H95L79 257H-68Z" />
        <path fill="#357967" d="M-86 138H72L59 257H-68Z" />
        <rect x="-101" y="126" width="210" height="17" rx="4" fill="#16483f" />
        <path
          fill="#ffdfa0"
          d="M-33 165q16-4 28 6v37q-10-9-28-7ZM1 171q12-10 28-6v36q-18-2-28 7Z"
        />
      </g>
    </g>
  );
}

function ResearchSlide() {
  return (
    <g className={s.slide}>
      <g transform="translate(1080 175)">
        <path stroke="#245c51" strokeWidth="10" d="M160 175l-65 96m65-96 65 96m-65-96v96" />
        <rect width="320" height="192" fill="#fff9e3" />
        <path stroke="#245c51" strokeWidth="13" strokeLinecap="round" d="M-6 0h332M-6 192h332" />
        <path stroke="#437e6b" strokeWidth="10" d="M28 30h104" />
        <path stroke="#a0bda4" strokeWidth="5" d="M28 49h69M193 123h93M193 136h75M193 149h86" />
        <path stroke="#99bda0" strokeWidth="3" fill="none" d="M28 74v85h140" />
        {[27, 45, 39, 68, 82].map((height, i) => (
          <rect
            className={s.bar}
            style={{ animationDelay: 100 + i * 65 + 'ms' }}
            key={height}
            x={41 + i * 25}
            y={157 - height}
            width="16"
            height={height}
            fill={i === 4 ? '#ed8854' : '#5b9c80'}
          />
        ))}
        <circle cx="239" cy="65" r="31" fill="none" stroke="#e3c77f" strokeWidth="19" />
        <circle
          cx="239"
          cy="65"
          r="31"
          fill="none"
          stroke="#327969"
          strokeWidth="19"
          className={s.arc}
          strokeDasharray="120 200"
          transform="rotate(-90 239 65)"
        />
        <path d="M239 34a31 31 0 0 0-31 31" stroke="#ed8854" strokeWidth="19" fill="none" />
      </g>
    </g>
  );
}

function Audience({ front }: { front: boolean }) {
  return (
    <g fill={front ? '#154f44' : '#40816d'}>
      {Array.from({ length: front ? 14 : 18 }, (_, i) => {
        const x = front ? 120 * i : 94 * i + 32;
        const y = (front ? 481 : 437) + ([3, -10, 7, -4, 12][i % 5] ?? 0);
        return (
          <g key={i} transform={`translate(${x} ${y}) scale(${front ? 1.15 : 0.88})`}>
            <path d="M-63 57Q-62 21-14 13V0Q-30-7-25-34Q-23-56 2-55Q31-53 25-23Q27-10 14 0V13Q62 21 63 57V110H-63Z" />
            {i % 4 === 1 && <circle cx="-8" cy="-58" r="15" />}
            {i % 4 === 2 && <path d="M-34 14Q-28-12-30-32Q-28-60 1-59Q29-59 30-29L35 19Z" />}
            {i % 4 === 3 && (
              <path d="M-25-17Q-43-28-30-43Q-30-59-12-59Q1-75 16-59Q34-58 31-40Q41-23 24-17Z" />
            )}
          </g>
        );
      })}
    </g>
  );
}

export function ConferenceKeynote() {
  return (
    <svg
      data-scene=""
      className={s.scene}
      viewBox="0 0 1600 520"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id="keynote-edge">
          <path d="M0 0H1600V485Q800 555 0 485Z" />
        </clipPath>
        <linearGradient id="keynote-wall" x2="0" y2="1">
          <stop stopColor="#cee6d1" />
          <stop offset=".65" stopColor="#ffe7b3" />
          <stop offset="1" stopColor="#efa16d" />
        </linearGradient>
        <filter id="keynote-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".76"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <g id="keynote-wings">
          <path fill="#58977b" d="M0 0H234Q220 233 78 297L142 457H0Z" />
          <path fill="#32705e" d="M0 0H153Q132 200 56 300L95 450H0Z" />
          <path fill="#21594e" d="M0 0H72L25 292 59 450H0Z" />
          <path fill="#f5b760" d="M0 271l88 16-5 18-83-14Z" />
          <g transform="translate(-80 0)">
            <path
              className={s.beam}
              fill="#fff9da"
              opacity=".52"
              d="M343 102L119 435H633L402 102Z"
            />
            <path stroke="#396956" strokeWidth="4" d="M372 0v77" />
            <circle cx="372" cy="102" r="17" fill="#fff8c9" />
            <path fill="#31725e" d="M325 102Q335 68 372 68T419 102Z" />
          </g>
        </g>
      </defs>
      <g clipPath="url(#keynote-edge)">
        <path fill="url(#keynote-wall)" d="M0 0h1600v520H0Z" />
        <use href="#keynote-wings" />
        <use href="#keynote-wings" transform="translate(1600 0) scale(-1 1)" />
        <path fill="#bf7049" d="M0 431h1600v89H0Z" />
        <path stroke="#ffcf85" strokeWidth="9" d="M0 429h1600" />
        <Speaker />
        <ResearchSlide />
        <Audience front={false} />
        <Audience front />
        <path fill="#154f44" d="M0 507h1600v13H0Z" />
        <path
          filter="url(#keynote-grain)"
          opacity=".105"
          style={{ mixBlendMode: 'multiply' }}
          d="M0 0h1600v506H0Z"
        />
      </g>
    </svg>
  );
}

export function FooterFoliage() {
  return (
    <svg
      data-scene=""
      className={s.foliage}
      viewBox="0 0 130 98"
      aria-hidden="true"
      focusable="false"
    >
      <g className={s.leaves}>
        <path
          fill="#327561"
          d="M0 98V0q33 16 40 68Q44 27 85 17Q79 62 52 81q35-27 78-13Q96 98 71 98Z"
        />
        <path fill="#61936d" d="M0 98V54q26 10 33 34 4-27 27-37L49 91Q66 74 89 84L70 98Z" />
        <path
          fill="#ffcb86"
          d="M83 54q-15-13-5-13 0-12 7-3 12-7 7 4 9 4-9 12M20 40Q6 26 15 25q1-11 7-3 12-6 6 4 10 5-8 14"
        />
      </g>
    </svg>
  );
}
