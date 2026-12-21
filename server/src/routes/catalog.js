import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireRole, validate, httpError } from '../middleware/index.js';
import { audit } from '../services/storage.js';
import { CATALOG_KINDS, listCatalog } from '../services/catalog.js';
import { str, optStr } from './schemas.js';

/**
 * Billing catalog: the treatments and other expenses offered in the dropdowns of the billing form.
 * Admin and staff read it (active items only, unless an admin asks for all); only the admin adds, edits or deactivates items.
 */
const r = Router();
const adminOnly = requireRole('admin');

r.get('/', async (req, res) => {
  const kind = CATALOG_KINDS.includes(req.query.kind) ? req.query.kind : undefined;
  const includeInactive = req.user.role === 'admin' && req.query.all === '1';
  res.json(await listCatalog({ kind, search: req.query.search ? String(req.query.search).slice(0, 100) : '', includeInactive }));
});

const itemSchema = z.object({
  kind: z.enum(CATALOG_KINDS, { message: 'Choose Treatment or Other expense' }),
  name: str(150).min(2, 'Enter a name (at least 2 characters)'),
  description: optStr(500),
  rate: z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number({ message: 'Enter a valid rate' }).min(0, 'Must be 0 or more').max(10_000_000).nullable()),
  active: z.boolean().default(true),
});

const duplicate = (err) => /uq_billing_catalog_name/.test(err.constraint || err.message || '');
const dupError = (name) => httpError(409, `"${name}" is already in the list.`, { fields: { name: 'This name is already in the list' } });

r.post('/', adminOnly, validate(itemSchema), async (req, res) => {
  const b = req.body;
  try {
    const row = await db.one(
      'INSERT INTO billing_catalog (kind, name, description, rate, active, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [b.kind, b.name, b.description ?? null, b.rate, b.active, req.user.id],
    );
    await audit(null, req.user.id, 'create', 'billing_catalog', row.id, { kind: b.kind, name: b.name, rate: b.rate });
    res.status(201).json(row);
  } catch (err) {
    if (duplicate(err)) throw dupError(b.name);
    throw err;
  }
});

r.put('/:id', adminOnly, validate(itemSchema.omit({ kind: true })), async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body;
  try {
    const row = await db.one(
      'UPDATE billing_catalog SET name = $2, description = $3, rate = $4, active = $5, updated_at = now() WHERE id = $1 RETURNING *',
      [id, b.name, b.description ?? null, b.rate, b.active],
    );
    if (!row) throw httpError(404, 'Item not found');
    await audit(null, req.user.id, 'update', 'billing_catalog', id, { name: b.name, rate: b.rate, active: b.active });
    res.json(row);
  } catch (err) {
    if (duplicate(err)) throw dupError(b.name);
    throw err;
  }
});

export default r;
