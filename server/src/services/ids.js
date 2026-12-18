import { today } from './time.js';

// Patient IDs moved from SDC-YYYY-0001 to SSDC-YYYY-0001 in Dec 2026. The new prefix has its own counter
// ('patient_ssdc'), so numbering starts again at 0001 without any chance of colliding with an old SDC ID,
// and existing patients keep the IDs they were given (patient_code is UNIQUE in the database).
const FORMATS = {
  patient: { prefix: 'SSDC', pad: 4, counter: 'patient_ssdc' },
  invoice: { prefix: 'INV', pad: 5 },
  receipt: { prefix: 'RCPT', pad: 5 },
  transaction: { prefix: 'TXN', pad: 6 },
};

/**
 * Atomically takes the next number for a counter. Runs inside the caller's transaction (q = tx or db).
 * The UPSERT row-locks the counter, so concurrent requests can never receive the same number,
 * and because counters only increase, numbers of deleted records are never reused.
 */
export async function nextId(q, kind) {
  const fmt = FORMATS[kind];
  if (!fmt) throw new Error(`Unknown id kind ${kind}`);
  const year = Number(today().slice(0, 4));
  const { rows } = await q.query(
    `INSERT INTO id_counters (name, year, last) VALUES ($1, $2, 1)
     ON CONFLICT (name, year) DO UPDATE SET last = id_counters.last + 1
     RETURNING last`,
    [fmt.counter || kind, year],
  );
  return `${fmt.prefix}-${year}-${String(rows[0].last).padStart(fmt.pad, '0')}`;
}
