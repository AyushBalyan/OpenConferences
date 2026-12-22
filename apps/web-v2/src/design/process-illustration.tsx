import { CampusArt } from './campus-art';
import s from './process-illustration.module.css';

function Submission() {
  return (
    <>
      <path fill="#164e47" d="M101 155l25-48h110l25 48v32H101Z" />
      <g className={s.sheet}>
        <g transform="rotate(-9 180 109)">
          <path fill="#e6b679" d="M138 51h92v119h-92Z" />
          <path fill="#fff9df" d="M133 46h73l19 19v104h-92Z" />
          <path fill="#efd297" d="M206 46v19h19Z" />
          <path stroke="#245d50" strokeWidth="6" d="M147 66h45" />
          <path stroke="#90b39c" strokeWidth="3" d="M147 79h64M147 87h55M147 95h60M147 104h37" />
          <path fill="#ed915b" d="M147 115h28v22h-28Z" />
          <path stroke="#90b39c" strokeWidth="3" d="M182 118h28M182 126h25M182 134h27" />
        </g>
      </g>
      <path fill="#429275" d="M101 155h44l9 11h54l9-11h44v33H101Z" />
      <path fill="#216758" d="M101 179h160v10H101Z" />
      <path fill="#ffdc91" d="M163 171h36v6h-36Z" />
      <path className={s.arrow} fill="#e47f51" d="M238 80h15v28h12l-20 22-20-22h13Z" />
    </>
  );
}

function PeerReview() {
  return (
    <>
      <g transform="rotate(7 180 112)">
        <rect x="126" y="41" width="111" height="143" rx="6" fill="#236455" />
        <rect x="132" y="48" width="99" height="129" rx="2" fill="#fff7dc" />
        <rect x="157" y="35" width="48" height="19" rx="5" fill="#e89254" />
        <path stroke="#ffdc91" strokeWidth="4" d="M166 43h30" />
        {[72, 108, 144].map((y) => (
          <g key={y} transform={`translate(143 ${y})`}>
            <circle cx="9" cy="6" r="10" fill="#c6e0b7" />
            <path d="M4 6l4 4 8-10" stroke="#2d7859" strokeWidth="3" fill="none" />
            <path stroke="#62977f" strokeWidth="4" d="M27 2h48M27 11h38" />
          </g>
        ))}
      </g>
      <g className={s.note}>
        <path
          fill="#ef925e"
          d="M76 65h57q10 0 10 10v27q0 9-10 9h-8l3 15-20-15H76q-10 0-10-9V75q0-10 10-10"
        />
        <path stroke="#fff6d5" strokeWidth="5" strokeLinecap="round" d="M81 82h45M81 93h32" />
      </g>
      <g className={s.reply}>
        <path
          fill="#24695b"
          d="M228 108h53q10 0 10 10v25q0 10-10 10h-27l-20 14 3-14h-9q-10 0-10-10v-25q0-10 10-10"
        />
        {[239, 254, 269].map((x, i) => (
          <circle
            className={s.dot}
            style={{ animationDelay: 350 + i * 105 + 'ms' }}
            key={x}
            cx={x}
            cy="131"
            r="4"
            fill="#fff0b9"
          />
        ))}
      </g>
    </>
  );
}

function Decision() {
  return (
    <>
      <path fill="#c56840" d="M103 101l77-64 77 64v85H103Z" />
      <g className={s.letter}>
        <rect x="121" y="54" width="118" height="113" rx="4" fill="#fff9df" />
        <circle cx="180" cy="79" r="17" fill="#388665" />
        <path stroke="#fffbdf" strokeWidth="4" d="M171 78l7 7 12-13" fill="none" />
        <path stroke="#89ab93" strokeWidth="4" d="M142 108h76M142 117h69M142 126h53" />
      </g>
      <path fill="#f6ac64" d="M103 101l77 51 77-51v85H103Z" />
      <path fill="#df8049" d="M103 186l77-56 77 56Z" />
      <path fill="#ffca7b" d="M103 186l77-49 77 49Z" />
      <path
        d="M258 80q55-53 67-11t-57-12"
        fill="none"
        stroke="#508479"
        strokeWidth="1.6"
        strokeDasharray="4 4"
      />
      <use className={s.plane} href="#decision-plane" transform="translate(157 -41) scale(.36)" />
    </>
  );
}

const subjects = { submission: Submission, review: PeerReview, decision: Decision };
type Stage = keyof typeof subjects;

export function ProcessIllustration({ stage }: { stage: Stage }) {
  const Subject = subjects[stage];
  const offset = { submission: 0, review: 360, decision: 720 }[stage];
  return (
    <svg
      data-scene=""
      className={s.scene}
      viewBox="0 0 360 220"
      aria-hidden="true"
      focusable="false"
    >
      <CampusArt prefix={stage} />
      {/* Adjacent viewports share one horizon, with a complete scene in each mobile crop. */}
      <g transform={`translate(${-offset} 0)`}>
        <path fill={`url(#${stage}-sky)`} d="M0 0h1080v220H0Z" />
        <circle cx="818" cy="71" r="44" fill={`url(#${stage}-sun)`} />
        {[
          [-32, 24],
          [268, 44],
          [586, 15],
          [880, 51],
        ].map(([x, y]) => (
          <use key={x} href={`#${stage}-cloud`} transform={`translate(${x} ${y}) scale(.68)`} />
        ))}
        <use href={`#${stage}-birds`} transform="translate(14 -46) scale(.49)" />
        <path fill="#99c1ac" d="M0 80Q69 63 165 104T335 90T512 104T720 84T915 104T1080 71V180H0Z" />
        <path fill="#69a387" d="M0 100Q114 148 249 113T483 118T683 109T888 117T1080 106V190H0Z" />
        <g className={s.hall}>
          <use href={`#${stage}-hall`} transform="translate(359 105) scale(.43)" />
        </g>
        {[19, 266, 448, 658, 769, 1054].map((x) => (
          <use
            key={x}
            href={`#${stage}-grove`}
            transform={`translate(${x} 154) scale(${x === 19 || x === 1054 ? 0.9 : 0.54})`}
            fill="#35795f"
          />
        ))}
        <path fill={`url(#${stage}-field)`} d="M0 130Q171 162 363 139T700 142T1080 128V220H0Z" />
        <path
          fill="#ffdb96"
          d="M0 169Q142 194 345 165T699 166T1080 155V165Q914 215 698 179T345 181T0 181Z"
        />
        <path fill="#387f5c" d="M0 174Q102 229 317 198T675 201T1080 172V220H0Z" />
      </g>
      <ellipse cx="181" cy="189" rx="98" ry="9" fill="#184d40" opacity=".32" />
      <Subject />
      <path
        fill={`url(#${stage}-shade)`}
        d="M0 220v-31q27 2 38 22-8-16 1-36 24 9 24 39 26-23 53 6ZM360 220v-31q-25 0-38 21 4-17-4-32-24 6-26 34-23-12-48 8Z"
      />
      {[11, 36, 66, 293, 327, 348].map((x, i) => (
        <use
          key={x}
          href={`#${stage}-flower`}
          fill={i % 2 ? '#ffb67b' : '#fff0b0'}
          transform={`translate(${x} 226) rotate(${i % 2 ? 14 : -16}) scale(${i % 3 === 1 ? 0.85 : 0.54})`}
        />
      ))}
      <path
        d="M0 0h360v220H0Z"
        filter={`url(#${stage}-grain)`}
        opacity=".105"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
