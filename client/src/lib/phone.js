/**
 * Indian mobile number checks. Mirror of server/src/services/phone.js: keep the two in step.
 *
 * This only checks that a number is *plausible* under the Indian numbering plan. It does not prove that the
 * number is active or that it belongs to the patient: that needs an OTP or a call.
 *
 * Accepted: 10 digits starting with 6, 7, 8 or 9, optionally written with +91, 91 or 0 in front, and with
 * spaces or hyphens between digit groups. Rejected: letters or other symbols, too few or too many digits,
 * numbers starting 0–5, the same digit repeated (0000000000, 9999999999), long runs of one digit
 * (9000000000), and straight sequences such as 9876543210 or 6789012345.
 */
export function checkIndianMobile(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, error: 'Enter a mobile number' };
  if (/[^\d\s\-+()]/.test(raw)) return { ok: false, error: 'Use digits only (no letters or symbols)' };
  if (raw.indexOf('+') > 0 || (raw.match(/\+/g) || []).length > 1) return { ok: false, error: 'Enter a valid 10-digit Indian mobile number' };
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    if (!d.startsWith('91')) return { ok: false, error: 'Only Indian (+91) mobile numbers are accepted' };
    d = d.slice(2);
  } else if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length < 10) return { ok: false, error: 'Mobile number is incomplete: enter all 10 digits' };
  if (d.length > 10) return { ok: false, error: 'Mobile number has too many digits' };
  if (!/^[6-9]/.test(d)) return { ok: false, error: 'Indian mobile numbers start with 6, 7, 8 or 9' };
  if (/^(\d)\1{9}$/.test(d)) return { ok: false, error: 'This number is not valid (all digits are the same)' };
  if (/(\d)\1{6,}/.test(d)) return { ok: false, error: 'This number does not look like a real mobile number' };
  const counts = {};
  for (const c of d) counts[c] = (counts[c] || 0) + 1;
  if (Math.max(...Object.values(counts)) >= 8) return { ok: false, error: 'This number does not look like a real mobile number' };
  let up = true;
  let down = true;
  for (let i = 1; i < 10; i++) {
    const diff = (Number(d[i]) - Number(d[i - 1]) + 10) % 10;
    if (diff !== 1) up = false;
    if (diff !== 9) down = false;
  }
  if (up || down) return { ok: false, error: 'This number does not look like a real mobile number' };
  return { ok: true, value: d };
}

/** The 10-digit number, or null when it is not a valid Indian mobile number. */
export function normalizeMobile(input) {
  const r = checkIndianMobile(input);
  return r.ok ? r.value : null;
}
