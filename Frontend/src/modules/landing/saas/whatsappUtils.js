/**
 * Normalizes a configured phone number string into international digits
 * required by WhatsApp deep links (`https://wa.me/<digits>`).
 *
 * - Uses the first number if multiple numbers are separated by `/`, `,`, `;`, or `|`.
 * - Strips formatting characters and leading `00` international prefix.
 * - Normalizes 10-digit (or `0`-prefixed 11-digit) Indian numbers to `91XXXXXXXXXX`.
 */
export function normalizeWhatsAppPhone(rawNumber) {
  if (!rawNumber) return "";
  const primary = String(rawNumber).split(/[/,;|]+/)[0].trim();
  let digits = primary.replace(/\D/g, "");

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  }

  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}

/**
 * Builds a universal WhatsApp chat URL (`https://wa.me/<digits>?text=...`)
 * that opens the installed WhatsApp system app (desktop/mobile) or falls back
 * cleanly to WhatsApp Web.
 */
export function buildWhatsAppUrl(rawNumber, rawMessage = "") {
  const digits = normalizeWhatsAppPhone(rawNumber);
  if (!digits) return null;

  const message = String(rawMessage || "").trim();
  if (!message) {
    return `https://wa.me/${digits}`;
  }

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
