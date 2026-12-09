/**
 * Builds an NPCI-compliant UPI intent URI preserving the literal '@' inside `pa`.
 * Percent-encoding '@' as '%40' causes Paytm and several UPI apps to fail VPA validation.
 */
export const buildUpiIntentUri = ({ vpa, merchantName, amount, note }) => {
  const cleanVpa = String(vpa || '').trim();
  if (!cleanVpa) return '';

  const encodedVpa = encodeURIComponent(cleanVpa).replace(/%40/gi, '@');
  const encodedName = encodeURIComponent(String(merchantName || 'Campus Canteen').trim());
  const numAmount = Number(amount || 0);
  const cleanNote = String(note || 'Canteen Payment')
    .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
    .trim();

  const parts = [`pa=${encodedVpa}`, `pn=${encodedName}`];
  if (numAmount > 0) {
    parts.push(`am=${numAmount.toFixed(2)}`);
  }
  parts.push('cu=INR');
  if (cleanNote) {
    parts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  return `upi://pay?${parts.join('&')}`;
};
