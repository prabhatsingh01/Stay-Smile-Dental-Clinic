import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config.js';
import { db } from '../db/index.js';

const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    ALLOWED[file.mimetype] ? cb(null, true) : cb(Object.assign(new Error('Only JPG, PNG or WebP images are allowed.'), { status: 400 })),
});

let cloudinary = null;
async function getCloudinary() {
  if (!config.cloudinaryUrl) return null;
  if (!cloudinary) {
    cloudinary = (await import('cloudinary')).v2;
    cloudinary.config({ secure: true }); // reads CLOUDINARY_URL from the environment
  }
  return cloudinary;
}

/**
 * Stores an uploaded image: in server/uploads on a normal server; in the database on Vercel, whose
 * file system is read-only (served from /uploads/db/<id>); or in Cloudinary if CLOUDINARY_URL is set.
 */
export async function storeImage(file, folder = 'staysmile') {
  const cld = await getCloudinary();
  if (cld) {
    const result = await new Promise((resolve, reject) => {
      const stream = cld.uploader.upload_stream(
        { folder, resource_type: 'image', transformation: [{ width: 1600, crop: 'limit', quality: 'auto', fetch_format: 'auto' }] },
        (err, res) => (err ? reject(err) : resolve(res)),
      );
      stream.end(file.buffer);
    });
    return { url: result.secure_url, publicId: result.public_id };
  }
  if (process.env.VERCEL) {
    const row = await db.one('INSERT INTO media (mime_type, data, size) VALUES ($1, $2, $3) RETURNING id', [file.mimetype, file.buffer, file.buffer.length]);
    return { url: `/uploads/db/${row.id}${ALLOWED[file.mimetype]}`, publicId: `db:${row.id}` };
  }
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ALLOWED[file.mimetype]}`;
  fs.writeFileSync(path.join(config.uploadsDir, name), file.buffer);
  return { url: `/uploads/${name}`, publicId: `local:${name}` };
}

export async function removeImage(publicId) {
  if (!publicId) return;
  try {
    if (publicId.startsWith('db:')) {
      await db.query('DELETE FROM media WHERE id = $1', [Number(publicId.slice(3))]);
    } else if (publicId.startsWith('local:')) {
      const file = path.join(config.uploadsDir, path.basename(publicId.slice(6)));
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } else {
      const cld = await getCloudinary();
      if (cld) await cld.uploader.destroy(publicId);
    }
  } catch (err) {
    console.warn('[storage] could not remove image', err.message);
  }
}

export async function audit(q, userId, action, entity, entityId, details = null) {
  await (q || db).query('INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES ($1,$2,$3,$4,$5)', [
    userId || null,
    action,
    entity,
    entityId == null ? null : String(entityId),
    details ? JSON.stringify(details) : null,
  ]);
}
