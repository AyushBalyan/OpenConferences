import { escapeEmailHtml } from './email-render.js';

const NOTICE = 'This is a system generated mail.';
const DISCLAIMER_LEAD = NOTICE + ' For any queries contact:';

/** Never invite a recipient to contact an empty address. */
export function mailDisclaimer(contactEmail: string): string {
  const address = contactEmail.trim();
  return address ? `${DISCLAIMER_LEAD} ${address}` : NOTICE;
}

/** Refresh the standard footer on queued messages and resends, leaving custom copy alone. */
export function withMailDisclaimer(
  content: string,
  format: 'html' | 'text',
  contactEmail: string,
): string {
  const line = mailDisclaimer(format === 'html' ? escapeEmailHtml(contactEmail) : contactEmail);
  const start = content.lastIndexOf(NOTICE);
  if (start !== -1) {
    const rest = content.slice(start);
    const end = rest.search(/[<\r\n]/);
    const current = end === -1 ? rest : rest.slice(0, end);
    const address = current.slice(DISCLAIMER_LEAD.length).trim();
    if (
      current.trim() !== NOTICE &&
      (!current.startsWith(DISCLAIMER_LEAD) ||
        (address && !/^[^\s<>]+@[^\s<>]+$/.test(address) && address !== '{{contactEmail}}'))
    ) {
      return content;
    }
    return content.slice(0, start) + line + rest.slice(current.length);
  }
  if (format === 'html') {
    const footer = `<p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;">${line}</p>`;
    const end = content.search(/<\/body>/i);
    return end === -1
      ? `${content}\n${footer}`
      : content.slice(0, end) + footer + content.slice(end);
  }
  return `${content}\n\n${line}`;
}
