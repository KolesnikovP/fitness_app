import { z } from 'zod';

/**
 * Whether name is an IANA time zone, such as Europe/Berlin, as Intl knows
 * them. Intl also reads offsets, such as +05:00, which aren't time zones.
 */
function isTimeZone(name: string): boolean {
  if (/^[+-]/.test(name)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The IANA time zone a User is in, such as Europe/Berlin. */
export const timeZoneSchema = z
  .string()
  .refine(isTimeZone, { error: 'Send an IANA time zone, such as Europe/Berlin.' });
