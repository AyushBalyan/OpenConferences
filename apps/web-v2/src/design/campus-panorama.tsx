import { CampusArt, Wildflowers } from './campus-art';
import s from './campus-panorama.module.css';

/** The campus panorama meets the footer along the foreground ridge. */
export function CampusPanorama() {
  return (
    <svg
      data-scene=""
      className={s.scene}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1600 680"
      width="1600"
      height="680"
    >
      <CampusArt prefix="tour" />
      <defs>
        <linearGradient id="tour-dawn" x2="0" y2="1">
          <stop stopColor="#90cfc4" stopOpacity="0" />
          <stop offset=".32" stopColor="#a9dfd4" />
          <stop offset=".63" stopColor="#ffedc4" />
        </linearGradient>
        <radialGradient id="tour-mist" cx=".5" cy=".22" r=".53">
          <stop offset=".3" stopColor="var(--landing-page)" />
          <stop offset=".62" stopColor="var(--landing-page)" stopOpacity=".96" />
          <stop offset="1" stopColor="var(--landing-page)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path fill="url(#tour-dawn)" d="M0 0H1600V680H0Z" />
      <path fill="url(#tour-mist)" d="M0 0H1600V680H0Z" />
      <circle className={s.sun} cx="1390" cy="310" r="110" fill="url(#tour-sun)" />
      <g className={s.clouds} opacity=".82">
        <use href="#tour-cloud" transform="translate(-60 146) scale(1.1)" />
        <use href="#tour-cloud" transform="translate(195 224) scale(.68)" />
        <use href="#tour-cloud" transform="translate(1428 254) scale(1.14)" />
        <use href="#tour-cloud" transform="translate(1150 318) scale(.82)" />
      </g>
      <use className={s.birds} href="#tour-birds" transform="translate(-150 26) scale(.75)" />
      <path
        fill="#b4c998"
        d="M0 302 106 246 228 323 295 295 373 336 440 321 677 465 1010 490 1119 395 1216 323 1261 352 1320 324 1410 366 1543 270 1600 298V680H0Z"
      />
      <path
        fill="#87b497"
        d="M0 222 Q79 284 159 297T403 375Q511 438 663 480L943 510Q1122 423 1211 405T1408 353L1470 326 1517 338 1600 266V680H0Z"
      />
      <path
        fill="#559681"
        d="M0 283Q108 345 197 343T447 430L729 528 1174 455Q1231 387 1331 382T1600 310V680H0Z"
      />
      <g fill="#397e69">
        {Array.from({ length: 16 }, (_, i) => {
          const y = 357 + Math.round(105 * Math.sin((i / 16) * 1.45));
          const scale = 0.24 + (i % 5) * 0.045;
          return (
            <g key={i}>
              <use href="#tour-grove" transform={`translate(${i * 26} ${y}) scale(${scale})`} />
              <use
                href="#tour-grove"
                transform={`translate(${1600 - i * 26} ${y + 28}) scale(${scale})`}
              />
            </g>
          );
        })}
        <path d="M0 344Q120 362 300 422T620 511L1042 540Q1296 430 1600 369V680H0Z" />
      </g>
      <g className={s.hall}>
        <use href="#tour-hall" transform="translate(211 366) scale(.82)" />
        <g fill="#225f4f">
          <use href="#tour-grove" transform="translate(62 438) scale(1.1)" />
          <use href="#tour-grove" transform="translate(361 445) scale(.76)" />
          <use href="#tour-cypress" transform="translate(120 442) scale(.65)" />
        </g>
      </g>
      <path
        fill="url(#tour-field)"
        d="M0 450Q223 394 470 469T864 526Q1168 504 1337 435T1600 414V680H0Z"
      />
      <path
        className={s.hall}
        fill="#f8df9f"
        d="M213 429Q118 450 262 464T130 574L-120 680H-230L92 543Q385 478 237 469T194 429Z"
      />
      <g fill="#256752">
        <use href="#tour-grove" transform="translate(1410 432) scale(.76)" />
        <use href="#tour-cypress" transform="translate(1356 454) scale(.72)" />
        <use href="#tour-grove" transform="translate(1524 450) scale(1.15)" />
      </g>
      <path fill="#408862" d="M0 365Q116 426 219 518L0 609ZM1600 385Q1380 457 1210 543L1600 610Z" />
      <path fill="#237158" d="M0 435Q159 451 320 610Q1180 598 1343 509T1600 450V680H0Z" />
      <g fill="#154f44">
        <use href="#tour-grove" transform="translate(38 564) scale(1.57)" />
        <use href="#tour-grove" transform="translate(1560 574) scale(1.77)" />
        <use href="#tour-cypress" transform="translate(1480 539) scale(1.13)" />
        <path d="M0 504Q185 543 288 681H0ZM1600 481Q1430 512 1290 680H1600Z" />
      </g>
      <path fill="#103f39" d="M0 565Q117 566 251 680H0ZM1600 545Q1498 561 1389 680H1600Z" />
      <Wildflowers prefix="tour" count={15} width={159} base={589} />
      <g transform="translate(1600 -20) scale(-1 1)">
        <Wildflowers prefix="tour" count={13} width={158} base={589} />
      </g>
      <path fill="#154f44" d="M0 627Q345 653 740 638T1600 612V680H0Z" />
      <g className={s.flight}>
        <path
          d="M1100 297C1166 303 1255 224 1209 208S1179 295 1307 169"
          stroke="#337862"
          strokeWidth="2.5"
          strokeDasharray="6 9"
          strokeLinecap="round"
          fill="none"
        />
        <g className={s.plane}>
          <use href="#tour-plane" transform="translate(1019 -49) scale(.84)" />
        </g>
      </g>
      <path
        d="M0 0H1600V680H0Z"
        filter="url(#tour-grain)"
        opacity=".105"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
