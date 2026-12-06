export function normalizePhoneNumber(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  // Strip spaces, dashes, parentheses, and dots
  let cleaned = trimmed.replace(/[\s\-().]+/g, '');

  // Convert international 00 prefix to +
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  // Keep leading + if present, strip any non-digit characters
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    // Reject ambiguous local-only 0-prefixed formats during strict validation,
    // while preserving digits for suffix lookup checks if needed.
    return digits;
  }
  return `+${digits}`;
}

export function isValidPhoneNumber(raw: string): boolean {
  const normalized = normalizePhoneNumber(raw);
  return /^\+[1-9]\d{6,14}$/.test(normalized);
}

export function extractPhoneDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

export function maskPhoneNumber(raw: string): string {
  const normalized = normalizePhoneNumber(raw);
  if (normalized.length <= 6) return normalized;
  const visiblePrefix = normalized.slice(0, 4);
  const visibleSuffix = normalized.slice(-3);
  return `${visiblePrefix}***${visibleSuffix}`;
}
