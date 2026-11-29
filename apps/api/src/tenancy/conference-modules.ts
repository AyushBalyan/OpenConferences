import { ForbiddenException } from '@nestjs/common';
import { CONFERENCE_MODULES, isModuleOn, type ConferenceModuleKey } from '@openconferences/schemas';

/** The error code a client sees when it asks for a feature the conference has switched off. */
export const MODULE_OFF = 'MODULE_OFF';

/**
 * Refuses the request when the module is off for this conference.
 *
 * Every entry point of a module calls this once, right after the conference is
 * loaded. It is the same refusal for everyone, whatever their role.
 */
export function requireModule(
  conference: { modules: readonly string[] },
  key: ConferenceModuleKey,
): void {
  if (isModuleOn(conference.modules, key)) return;
  throw new ForbiddenException({
    code: MODULE_OFF,
    message: `${CONFERENCE_MODULES[key].label} is switched off for this conference`,
  });
}
