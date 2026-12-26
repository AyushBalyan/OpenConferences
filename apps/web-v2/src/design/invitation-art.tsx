import { CampusArt, Wildflowers } from './campus-art';
import s from './invitation-art.module.css';

export type InvitationScene = 'letter' | 'manuscript' | 'postbox';

function Letter() {
  return (
    <g transform="rotate(-8 380 490)">
      <path fill="#c57142" d="M181 436L357 294Q380 276 403 294L579 436V651H181Z" />
      <g className={s.letter}>
        <rect x="222" y="322" width="316" height="274" rx="12" fill="#fff9df" />
        <rect
          x="237"
          y="337"
          width="286"
          height="240"
          rx="5"
          fill="none"
          stroke="#edc589"
          strokeWidth="3"
        />
        <g fill="#2a7660">
          <path d="M380 423Q341 389 380 353Q415 388 380 423M371 418Q331 414 325 378Q362 383 371 418M390 418Q425 412 433 378Q399 382 390 418" />
          <rect x="283" y="440" width="194" height="9" rx="4" />
          <rect x="305" y="461" width="150" height="7" rx="4" opacity=".55" />
        </g>
      </g>
      <path fill="#ffca79" d="M181 431L380 562L579 431V655H181Z" />
      <path fill="#e99353" d="M181 650L339 529L380 562L423 529L579 650Z" />
      <path fill="#ffb35e" d="M181 655L356 523Q380 504 404 523L579 655Z" />
      <circle cx="380" cy="543" r="36" fill="#ad4931" />
      <circle cx="380" cy="539" r="31" fill="#db6540" stroke="#f28c54" strokeWidth="3" />
      <path d="M380 557Q358 537 380 518Q402 537 380 557" fill="#ffe7a9" />
    </g>
  );
}

function Manuscript() {
  return (
    <g>
      <g transform="rotate(-8 350 515)">
        <rect fill="#1b5248" x="213" y="304" width="302" height="412" rx="21" />
        <rect fill="#4a9073" x="213" y="290" width="302" height="410" rx="21" />
        <rect fill="#eed8a2" x="240" y="319" width="255" height="355" rx="8" />
        <rect fill="#fffae3" x="234" y="312" width="255" height="351" rx="8" />
        <path fill="#174d44" d="M281 378H444V393H281Z" />
        <path
          stroke="#81a892"
          strokeWidth="8"
          strokeLinecap="round"
          d="M267 424H454M267 447H406M267 588H440M267 611H395"
        />
        <path fill="#f0a04d" d="M269 561V514H297V561M313 561V489H341V561" />
        <path fill="#33846a" d="M358 561V508H386V561M403 561V471H431V561" />
        <path d="M308 341V286H336A27 27 0 0 1 390 286H417V341Z" fill="#e89a48" />
        <circle cx="363" cy="287" r="10" fill="#387761" />
        <path d="M307 331H417" stroke="#ffd17c" strokeWidth="13" />
      </g>
      <g className={s.lens}>
        <path d="M508 521L616 653" stroke="#133f3a" strokeWidth="38" strokeLinecap="round" />
        <path d="M512 524L545 565" stroke="#f3ac5e" strokeWidth="41" />
        <circle
          cx="450"
          cy="462"
          r="95"
          fill="#e8f8dd"
          fillOpacity=".74"
          stroke="#174f46"
          strokeWidth="18"
        />
        <circle cx="450" cy="462" r="82" stroke="#78af96" strokeWidth="6" fill="none" />
        <path
          d="M404 462L436 493L494 427"
          fill="none"
          stroke="#157456"
          strokeWidth="17"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="M392 434Q402 409 432 401"
          fill="none"
          stroke="#fffef0"
          strokeWidth="10"
          strokeLinecap="round"
        />
      </g>
      <g transform="translate(130 426) rotate(-17)">
        <rect y="-24" width="30" height="42" rx="7" fill="#ed8058" />
        <path fill="#ffc157" d="M0 0H30V218L15 261L0 218Z" />
        <path d="M17 0H30V219H17Z" fill="#da8439" />
        <path d="M0 218L15 261L30 218Z" fill="#ffe6b5" />
        <path d="M9 244L15 261L21 244Z" fill="#163f37" />
        <path d="M0 8H30" stroke="#f5edc9" strokeWidth="16" />
      </g>
    </g>
  );
}

function Postbox() {
  return (
    <g>
      <path fill="#935837" d="M338 538H426V904H338Z" />
      <path fill="#daa269" d="M342 584H390V848H342Z" />
      <path fill="#bb4c35" d="M228 562V425A95 95 0 0 1 323 330H480A95 95 0 0 1 575 425V562Z" />
      <path fill="#e77b4c" d="M247 562V425A95 95 0 0 1 342 330H462A95 95 0 0 1 557 425V562Z" />
      <path fill="#ffb364" d="M214 562V425A105 105 0 0 1 424 425V562Z" />
      <path fill="#20584c" d="M230 546V427A89 89 0 0 1 408 427V546Z" />
      <path fill="#123f3c" d="M241 542V428A78 78 0 0 1 397 428V542Z" />
      <g className={s.reply}>
        <path fill="#ffefbf" d="M161 433H381V546H161Z" />
        <path fill="#efc180" d="M161 433L271 525L381 433Z" />
        <path fill="#fffbe1" d="M161 433L271 511L381 433Z" />
      </g>
      <path d="M210 563H581" stroke="#783c32" strokeWidth="21" strokeLinecap="round" />
      <path d="M486 449V281H557V332H504V449Z" fill="#1e6253" />
      <circle cx="495" cy="446" r="22" fill="#faaa5e" />
      <circle cx="495" cy="446" r="10" fill="#754235" />
    </g>
  );
}

const subjects = { letter: Letter, manuscript: Manuscript, postbox: Postbox };

/** Keep the subjects in the central band so the landscape also works as a phone banner. */
export function InvitationArt({ scene }: { scene: InvitationScene }) {
  const Subject = subjects[scene];
  const prefix = 'invite-' + scene;
  const url = (id: string) => `url(#${prefix}-${id})`;
  return (
    <svg
      aria-hidden="true"
      data-illustration={scene}
      width="760"
      height="960"
      viewBox="0 0 760 960"
      preserveAspectRatio="xMidYMid slice"
    >
      <CampusArt prefix={prefix} />
      <path fill={url('sky')} d="M0 0H760V960H0Z" />
      <circle cx={scene === 'postbox' ? 215 : 525} cy="330" r="145" fill={url('sun')} />
      <path
        fill="#fff8df"
        opacity=".78"
        d="M0 207Q60 183 96 191Q152 115 227 180Q270 173 339 211H0ZM414 288Q472 263 523 270Q577 206 649 251Q710 246 760 224V288Z"
      />
      <use href={'#' + prefix + '-birds'} transform="translate(-136 18)" />
      <path fill="#97bd98" d="M0 317L134 397L240 354L473 478L659 332L760 384V760H0Z" />
      <path fill="#609f84" d="M0 405Q225 429 409 553Q601 407 760 396V790H0Z" />
      <path fill="#a2d1b9" d="M0 521H760V800H0Z" />
      <path
        fill="#fff7ba"
        opacity=".75"
        d="M86 548H296L235 556H86ZM536 580H750L562 588ZM35 614H220L120 622Z"
      />
      <path fill={url('field')} d="M0 544Q184 711 760 639V960H0Z" />
      <g fill="#286851">
        <use href={'#' + prefix + '-grove'} transform="translate(52 615) scale(2.1)" />
        <use href={'#' + prefix + '-grove'} transform="translate(710 709) scale(2.6)" />
        <path d="M0 589Q201 683 369 782Q623 683 760 611V960H0Z" />
      </g>
      {scene !== 'postbox' && (
        <ellipse cx="397" cy="731" rx="209" ry="17" fill="#245f4b" opacity=".36" />
      )}
      <g className={s.subject}>
        <Subject />
      </g>
      <path fill="#144e41" d="M0 641Q211 697 336 835Q503 742 760 699V960H0Z" />
      <Wildflowers prefix={prefix} count={27} width={760} base={832} />
      <path fill="#103d36" d="M0 779Q312 957 760 814V960H0Z" />
      <Wildflowers prefix={prefix} count={18} width={760} base={934} />
      <path
        d="M0 0H760V960H0Z"
        filter={url('grain')}
        opacity=".15"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
