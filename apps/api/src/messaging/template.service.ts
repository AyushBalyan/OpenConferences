import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { NotificationTemplate } from '@openconferences/db';
import {
  buildEmailFromParts,
  generateId,
  platformEmailWording,
  resolveNotificationTemplate,
  withTenantContext,
} from '@openconferences/db';
import {
  emailWordingPartsSchema,
  type EmailPreviewDto,
  type EmailWordingDto,
  type EmailWordingInput,
} from '@openconferences/schemas';
import type {
  CreateNotificationTemplateInput,
  NotificationTemplateDto,
  UpdateNotificationTemplateInput,
} from '@openconferences/schemas';
import {
  paginateItems,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';
import {
  extractTemplateVariables,
  renderTemplate,
  validateTemplateVariables,
} from './template-renderer';

function mapTemplate(row: NotificationTemplate): NotificationTemplateDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    key: row.key,
    version: row.version,
    locale: row.locale,
    subject: row.subject,
    bodyHtml: row.bodyHtml,
    bodyText: row.bodyText,
    variables: Array.isArray(row.variables) ? (row.variables as string[]) : [],
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class TemplateService {
  async listForOrganization(
    organizationId: string,
    options: CursorPaginationOptions = {},
  ): Promise<{ data: NotificationTemplateDto[]; nextCursor: string | null }> {
    // For each kind of email: the product's wording in use, and the
    // organisation's own wording when it has one switched on. Old versions and
    // wordings that are switched off are left out, and so is a wording written
    // for one conference only.
    const [orgTemplates, platformTemplates] = await withTenantContext({}, async (tx) =>
      Promise.all([
        tx.notificationTemplate.findMany({
          where: { organizationId, conferenceId: null, isActive: true },
          orderBy: [{ key: 'asc' }, { version: 'desc' }],
        }),
        tx.notificationTemplate.findMany({
          where: { organizationId: null, conferenceId: null, isActive: true },
          orderBy: [{ key: 'asc' }, { version: 'desc' }],
        }),
      ]),
    );

    // Rows arrive newest first, so the first one seen for a key is the one in use.
    const newest = (rows: NotificationTemplate[]) => {
      const byKey = new Map<string, NotificationTemplate>();
      for (const row of rows) if (!byKey.has(row.key)) byKey.set(row.key, row);
      return [...byKey.values()];
    };
    const merged = [...newest(platformTemplates), ...newest(orgTemplates)].sort(
      (a, b) =>
        a.key.localeCompare(b.key) ||
        Number(a.organizationId !== null) - Number(b.organizationId !== null),
    );
    const limit = resolveLimit(options.limit);

    let startIndex = 0;
    if (options.cursor) {
      const cursorIndex = merged.findIndex((template) => template.id === options.cursor);
      if (cursorIndex >= 0) {
        startIndex = cursorIndex + 1;
      }
    }

    const page = paginateItems(
      merged.slice(startIndex, startIndex + limit + 1),
      limit,
      (row) => row.id,
    );

    return {
      data: page.data.map(mapTemplate),
      nextCursor: page.nextCursor,
    };
  }

  async listAllVersions(organizationId: string, key: string): Promise<NotificationTemplateDto[]> {
    const templates = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.findMany({
        where: {
          key,
          OR: [{ organizationId }, { organizationId: null }],
        },
        orderBy: [{ version: 'desc' }],
      }),
    );

    return templates.map(mapTemplate);
  }

  /**
   * The template to send, from the most specific level that has it. Null when
   * the conference or organisation has switched this email off.
   */
  async resolveForSending(
    organizationId: string | null | undefined,
    key: string,
    conferenceId?: string | null,
  ): Promise<NotificationTemplate | null> {
    const resolved = await withTenantContext({}, (tx) =>
      resolveNotificationTemplate(tx, { key, organizationId, conferenceId }),
    );
    if (resolved.status === 'switched_off') return null;
    if (resolved.status === 'missing') {
      throw new NotFoundException(`Notification template not found: ${key}`);
    }
    return resolved.template;
  }

  /** Like `resolveForSending`, for callers that need a template even when switched off. */
  async resolveActiveTemplate(
    organizationId: string | null | undefined,
    key: string,
    conferenceId?: string | null,
  ): Promise<NotificationTemplate> {
    const template = await this.resolveForSending(organizationId, key, conferenceId);
    if (template) return template;
    const platform = await withTenantContext({}, (tx) => resolveNotificationTemplate(tx, { key }));
    if (platform.status !== 'found') {
      throw new NotFoundException(`Notification template not found: ${key}`);
    }
    return platform.template;
  }

  async createTemplate(
    organizationId: string,
    input: CreateNotificationTemplateInput,
    /** The plain-text parts the email was built from, when it was typed without HTML. */
    parts?: EmailWordingInput['parts'],
  ): Promise<NotificationTemplateDto> {
    try {
      validateTemplateVariables(input.variables, input.subject, input.bodyHtml);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Invalid template variables',
      );
    }

    const latest = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.findFirst({
        where: { organizationId, key: input.key },
        orderBy: { version: 'desc' },
      }),
    );

    const nextVersion = (latest?.version ?? 0) + 1;

    if (input.isActive) {
      await withTenantContext({}, async (tx) =>
        tx.notificationTemplate.updateMany({
          where: { organizationId, key: input.key, isActive: true },
          data: { isActive: false },
        }),
      );
    }

    const created = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.create({
        data: {
          id: generateId(),
          organizationId,
          key: input.key,
          version: nextVersion,
          locale: input.locale,
          subject: input.subject,
          bodyHtml: input.bodyHtml,
          bodyText: input.bodyText ?? null,
          variables: input.variables,
          ...(parts ? { parts } : {}),
          isActive: input.isActive,
        },
      }),
    );

    return mapTemplate(created);
  }

  /**
   * One email as the plain-text parts an organisation may reword: the
   * product's standard wording, and the organisation's own when it has one.
   */
  async getWording(organizationId: string, key: string): Promise<EmailWordingDto> {
    const standard = platformEmailWording(key);
    if (!standard) throw new NotFoundException('The product does not send an email with this key');
    const own = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.findFirst({
        where: { organizationId, conferenceId: null, key, isActive: true },
        orderBy: { version: 'desc' },
      }),
    );
    const ownParts = own?.parts ? emailWordingPartsSchema.safeParse(own.parts) : null;
    return {
      key,
      variables: standard.variables,
      standard: { subject: standard.subject, parts: standard.parts },
      own: own && ownParts?.success ? { subject: own.subject, parts: ownParts.data } : null,
      // Wording saved before parts existed, or through the HTML route, cannot be shown as parts.
      ownIsHtml: Boolean(own) && !ownParts?.success,
      fixed: standard.fixed,
    };
  }

  /** Lays the wording out like the product's own email, after checking every name it uses. */
  private layOut(key: string, input: EmailWordingInput) {
    const standard = platformEmailWording(key);
    const built = standard ? buildEmailFromParts(key, input.parts) : null;
    if (!standard || !built) {
      throw new NotFoundException('The product does not send an email with this key');
    }
    const typed = [
      input.subject,
      input.parts.headline,
      ...input.parts.opening,
      ...input.parts.closing,
      input.parts.buttonLabel ?? '',
    ].join(' ');
    const unknown = extractTemplateVariables(typed).filter(
      (name) => !standard.variables.includes(name),
    );
    if (unknown.length > 0) {
      throw new BadRequestException(
        `This email cannot fill in ${unknown.map((name) => `{{${name}}}`).join(', ')}`,
      );
    }
    return built;
  }

  /** The email as it would read, with each name replaced by a sample in square brackets. */
  previewWording(key: string, input: EmailWordingInput): EmailPreviewDto {
    const built = this.layOut(key, input);
    const sample: Record<string, string> = {};
    for (const name of built.variables) {
      sample[name] = `[${name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}]`;
    }
    return {
      subject: renderTemplate(input.subject, sample),
      html: renderTemplate(built.bodyHtml, sample),
      text: renderTemplate(built.bodyText, sample),
    };
  }

  /** Saves an organisation's own wording, and uses it from now on. */
  async saveWording(
    organizationId: string,
    key: string,
    input: EmailWordingInput,
  ): Promise<NotificationTemplateDto> {
    const built = this.layOut(key, input);
    return this.createTemplate(
      organizationId,
      {
        key,
        locale: 'en',
        subject: input.subject,
        bodyHtml: built.bodyHtml,
        bodyText: built.bodyText,
        variables: built.variables,
        isActive: true,
      },
      input.parts,
    );
  }

  async updateTemplate(
    organizationId: string,
    templateId: string,
    input: UpdateNotificationTemplateInput,
  ): Promise<NotificationTemplateDto> {
    const existing = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.findFirst({
        where: { id: templateId, organizationId },
      }),
    );

    if (!existing) {
      throw new NotFoundException('Notification template not found');
    }

    const subject = input.subject ?? existing.subject;
    const bodyHtml = input.bodyHtml ?? existing.bodyHtml;
    const variables = input.variables ?? (existing.variables as string[]);

    try {
      validateTemplateVariables(variables, subject, bodyHtml);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Invalid template variables',
      );
    }

    if (input.isActive === true) {
      await withTenantContext({}, async (tx) =>
        tx.notificationTemplate.updateMany({
          where: {
            organizationId,
            key: existing.key,
            isActive: true,
            id: { not: templateId },
          },
          data: { isActive: false },
        }),
      );
    }

    const updated = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.update({
        where: { id: templateId },
        data: {
          subject: input.subject,
          bodyHtml: input.bodyHtml,
          bodyText: input.bodyText,
          variables: input.variables,
          isActive: input.isActive,
        },
      }),
    );

    return mapTemplate(updated);
  }

  async getById(organizationId: string, templateId: string): Promise<NotificationTemplateDto> {
    const template = await withTenantContext({}, async (tx) =>
      tx.notificationTemplate.findFirst({
        where: {
          id: templateId,
          OR: [{ organizationId }, { organizationId: null }],
        },
      }),
    );

    if (!template) {
      throw new NotFoundException('Notification template not found');
    }

    return mapTemplate(template);
  }
}

export { mapTemplate };
