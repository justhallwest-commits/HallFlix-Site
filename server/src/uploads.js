// Studio → Pictures and videos: everything uploaded through the Studio, newest first, and which of it the site uses.
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
import { q, getSetting } from './db.js';

// An upload is named after its contents ("<16 hex>.<ext>"). The lighter copies HallFlix makes beside it ("….tv.mp4",
// "….lite.webp") have longer names, so they aren't listed.
const UPLOAD = /^[0-9a-f]{16}\.(jpe?g|png|webp|gif|avif|bmp|svg|mp4|webm)$/i;

export function routes(r) {
  r.get('/api/studio/uploads', async () => {
    const dir = path.join(cfg.dataDir, 'uploads');
    const names = (await fs.promises.readdir(dir).catch(() => [])).filter((n) => UPLOAD.test(n));
    const text = JSON.stringify([await getSetting('theme', {}), await q('select look from libraries'), await q('select look from seasons')]);
    const used = new Set(text.match(/[0-9a-f]{16}\.\w+/gi) || []);
    const files = await Promise.all(names.map(async (n) => {
      const st = await fs.promises.stat(path.join(dir, n)).catch(() => null);
      return st && { url: `/uploads/${n}`, video: /\.(mp4|webm)$/i.test(n), size: st.size, at: st.mtimeMs, used: used.has(n) };
    }));
    return { files: files.filter(Boolean).sort((a, b) => b.at - a.at) };
  }, { admin: true });
}
