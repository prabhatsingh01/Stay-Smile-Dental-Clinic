// Copies the website images kept in server/uploads/site into the built site (dist/uploads/site),
// so a static host such as Vercel serves them directly. The Node server also serves them from server/uploads.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.resolve(here, '..', '..', 'server', 'uploads', 'site');
const to = path.resolve(here, '..', 'dist', 'uploads', 'site');
if (!fs.existsSync(from)) {
  console.warn('[copy-site-images] server/uploads/site not found; skipping');
} else {
  fs.mkdirSync(to, { recursive: true });
  const files = fs.readdirSync(from).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  for (const f of files) fs.copyFileSync(path.join(from, f), path.join(to, f));
  console.log(`[copy-site-images] copied ${files.length} images`);
}
