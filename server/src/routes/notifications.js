import { Router } from 'express';
import { db } from '../db/index.js';
import { processDateNotifications } from '../services/notifications.js';
import { pageQuery } from './schemas.js';

const r = Router();

r.get('/', async (req, res) => {
  const { limit, offset, page } = pageQuery({ limit: 30, ...req.query });
  const params = [];
  const where = [];
  if (req.query.filter === 'unread') where.push('NOT n.is_read');
  if (req.query.type) {
    params.push(String(req.query.type).split(','));
    where.push(`n.type = ANY($${params.length}::text[])`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, count, unread, byType] = await Promise.all([
    db.many(
      `SELECT n.*, p.patient_code, p.full_name AS patient_name, a.appointment_date, to_char(a.appointment_time,'HH24:MI') AS appointment_time,
              a.status AS appointment_status, a.treatment
       FROM notifications n LEFT JOIN patients p ON p.id = n.patient_id LEFT JOIN appointments a ON a.id = n.appointment_id
       ${w} ORDER BY n.is_read, n.priority = 'high' DESC, n.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    ),
    db.one(`SELECT COUNT(*)::int AS n FROM notifications n ${w}`, params),
    db.one('SELECT COUNT(*)::int AS n FROM notifications WHERE NOT is_read'),
    db.many('SELECT type, COUNT(*)::int AS n FROM notifications WHERE NOT is_read GROUP BY type'),
  ]);
  res.json({ rows, total: count.n, unread: unread.n, byType: Object.fromEntries(byType.map((b) => [b.type, b.n])), page, limit });
});

r.get('/unread-count', async (_req, res) => {
  res.json({ unread: (await db.one('SELECT COUNT(*)::int AS n FROM notifications WHERE NOT is_read')).n });
});

r.post('/read-all', async (_req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE, read_at = now() WHERE NOT is_read');
  res.json({ ok: true });
});

r.post('/process', async (_req, res) => {
  await processDateNotifications();
  res.json({ ok: true });
});

r.post('/:id/read', async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE, read_at = now() WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

r.post('/:id/unread', async (req, res) => {
  await db.query('UPDATE notifications SET is_read = FALSE, read_at = NULL WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

export default r;
