const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG = /<\/?[a-zA-Z][^>]*>/g;

/** Strip control characters that can break logs, terminals, or parsers. */
export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS, '');
}

/**
 * Escape text for safe insertion into HTML text nodes / attributes.
 * Use this when rendering portfolio cards into markup.
 */
export function escapeHtml(value: string): string {
  return stripControlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Produce plain text that is safe to drop into HTML without executing markup.
 * Removes tags first, then escapes remaining entities.
 */
export function sanitizeForHtml(value: string | null | undefined): string {
  if (value == null) {
    return '';
  }
  return escapeHtml(stripControlChars(String(value)).replace(HTML_TAG, ''));
}

/** Redact GitHub tokens / secrets from strings that may be logged or thrown. */
export function redactSecrets(value: string): string {
  return value
    .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\bBearer\s+[A-Za-z0-9._\-]+\b/gi, 'Bearer [REDACTED_TOKEN]');
}
