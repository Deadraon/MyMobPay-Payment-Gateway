/**
 * Query Sanitization Helpers for Supabase / PostgREST (PostgreSQL)
 *
 * Prevents:
 * 1. PostgreSQL LIKE / ILIKE wildcard injection (% and _)
 * 2. PostgREST .or() / .filter() expression injection (, ( ) * \ ")
 */

/**
 * Escapes PostgreSQL LIKE / ILIKE pattern special characters (\, %, _).
 * Use whenever interpolating untrusted input into .ilike() or .like().
 *
 * @param {string} value
 * @returns {string}
 */
export function escapeIlike(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\\%_]/g, '\\$&');
}

/**
 * Sanitizes a value before interpolating into a PostgREST .or() filter string.
 * Removes PostgREST logical/grouping operators and quotes, and limits length.
 *
 * @param {string} value
 * @param {number} [maxLength=128]
 * @returns {string}
 */
export function sanitizePostgrestValue(value, maxLength = 128) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[,()*\\"]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitizes a search term used inside an ILIKE pattern within a PostgREST .or() filter.
 * Strips PostgREST syntax operators first, then escapes SQL LIKE wildcards.
 *
 * @param {string} value
 * @param {number} [maxLength=128]
 * @returns {string}
 */
export function sanitizeOrIlikeTerm(value, maxLength = 128) {
  const clean = sanitizePostgrestValue(value, maxLength);
  return escapeIlike(clean);
}

/**
 * Strict validator for bank UTR / RRN reference numbers.
 * Allows only alphanumeric characters, hyphens, and underscores (8 to 35 chars),
 * blocking SQL wildcards (%) and control/filter characters.
 *
 * @param {string} utr
 * @returns {boolean}
 */
export function isValidUtrFormat(utr) {
  if (typeof utr !== 'string') return false;
  return /^[0-9A-Za-z_-]{8,35}$/.test(utr.trim());
}
