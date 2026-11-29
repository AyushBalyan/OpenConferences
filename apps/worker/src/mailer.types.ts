export type MailSendInput = {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  /** The name the email is sent under, in place of the deployment's own. */
  fromName?: string;
  tags?: string[];
};

export type MailSendResult = {
  providerMessageId?: string;
};

export interface Mailer {
  readonly name: string;
  send(input: MailSendInput): Promise<MailSendResult>;
}
