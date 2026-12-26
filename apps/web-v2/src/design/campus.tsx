import { CampusArt, Wildflowers } from './campus-art';
/** Original illustration for account entry. All coordinates are in the poster's 760 × 960 grid. */
export function Campus({ planeClass }: { planeClass: string | undefined }) {
  return (
    <svg
      aria-hidden="true"
      width="760"
      height="960"
      viewBox="0 0 760 960"
      preserveAspectRatio="xMidYMid slice"
      xmlns="http://www.w3.org/2000/svg"
    >
      <CampusArt prefix="entry" />
      <path fill="url(#entry-sky)" d="M0 0h760v960H0z" />
      <circle cx="501" cy="414" r="127" fill="url(#entry-sun)" />
      <g fill="#fff8df" opacity=".74">
        <path d="M0 185q36-22 72-13q34-53 88-6q38-9 79 16l70 6H0ZM528 93q53-15 90-13q35-27 65 0q46 0 77-18v34Z" />
        <path d="M0 383q40-22 106-18q32-32 80 2l167 15ZM424 334l113-11q28-12 61-8q55-54 107-9q34-13 55-6v34Z" />
      </g>
      <use href="#entry-birds" />
      <g data-flight="">
        <path
          d="M-10 274C165 228 295 365 208 375C132 380 208 263 335 263"
          fill="none"
          stroke="#337862"
          strokeWidth="2.6"
          strokeDasharray="7 10"
          strokeLinecap="round"
        />
        <g className={planeClass}>
          <use href="#entry-plane" />
        </g>
      </g>
      <path
        fill="#b4c998"
        d="M0 431 104 406 198 445 315 376 376 408 415 397 546 478 669 394 760 421V700H0Z"
      />
      <path fill="#87b497" d="M0 393Q105 459 244 491L375 444 517 487 666 387 760 357V730H0Z" />
      <path fill="#559681" d="M0 427Q195 462 328 575Q501 529 596 470T760 405V730H0Z" />
      <g fill="#397e69">
        {Array.from({ length: 26 }, (_, i) => (
          <use
            key={i}
            href="#entry-grove"
            transform={`translate(${i * 31} ${533 + Math.round(58 * Math.sin(i * 0.15))}) scale(${0.38 + (i % 5) * 0.065})`}
          />
        ))}
        <path d="M0 474q206 46 313 114q265-16 447-119v288H0Z" />
      </g>
      <use href="#entry-hall" x="380" y="543" />
      <g fill="#225f4f">
        <use href="#entry-grove" x="195" y="626" />
        <use href="#entry-grove" x="570" y="622" />
        <use href="#entry-cypress" x="269" y="633" />
      </g>
      <path fill="url(#entry-field)" d="M0 676Q358 562 760 668V960H0Z" />
      <path fill="#f8df9f" d="M364 620Q545 645 350 688T528 805L380 871Q125 725 315 684T330 621Z" />
      <path fill="#408862" d="M0 546Q196 622 285 700L0 800ZM760 526Q552 607 465 697L760 802Z" />
      <g fill="#256752">
        <use href="#entry-grove" transform="translate(620 718) scale(1.6)" />
        <use href="#entry-grove" transform="translate(139 719) scale(1.35)" />
      </g>
      <path fill="#237158" d="M0 642Q247 682 399 828Q521 707 760 614V960H0Z" />
      <path fill="#154f44" d="M0 695Q246 769 335 874Q568 703 760 718V960H0Z" />
      <g fill="#103f39">
        <use href="#entry-grove" transform="translate(50 855) scale(2.5)" />
        <use href="#entry-grove" transform="translate(716 850) scale(2.9)" />
        <path d="M0 778Q204 820 467 927Q586 829 760 796V960H0Z" />
      </g>
      <Wildflowers prefix="entry" count={42} width={760} base={853} />
      <path
        d="M0 0h760v960H0z"
        filter="url(#entry-grain)"
        opacity=".145"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
