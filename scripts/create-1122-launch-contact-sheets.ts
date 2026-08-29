import { readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from '../packages/media/node_modules/sharp/lib/index.js';

const root = resolve('generated/campaigns/1122-launch-2026');
const out = process.argv[2];
if (!out) throw new Error('Output directory argument is required');

const walk = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  }));
  return nested.flat();
};

const sets = {
  underlays: (await walk(resolve(root, 'underlays'))).filter((p) => p.endsWith('.png')).sort(),
  exports: (await walk(root)).filter((p) => /\/2026-\d{2}-\d{2}\/.+\.png$/u.test(p)).sort(),
};

for (const [kind, files] of Object.entries(sets)) {
  for (let start = 0; start < files.length; start += 13) {
    const selected = files.slice(start, start + 13);
    const cells = await Promise.all(selected.map(async (file, index) => {
      const image = await sharp(file).resize(300, 220, { fit: 'contain', background: '#000' }).png().toBuffer();
      const label = Buffer.from(`<svg width="300" height="28"><rect width="300" height="28" fill="#050b14"/><text x="8" y="19" fill="white" font-size="14" font-family="sans-serif">${start + index + 1}: ${file.split('/').pop()}</text></svg>`);
      return sharp({ create: { width: 300, height: 248, channels: 3, background: '#000' } })
        .composite([{ input: image, top: 28, left: 0 }, { input: label, top: 0, left: 0 }]).png().toBuffer();
    }));
    const sheet = await sharp({ create: { width: 1200, height: 992, channels: 3, background: '#000' } })
      .composite(cells.map((input, i) => ({ input, left: (i % 4) * 300, top: Math.floor(i / 4) * 248 })))
      .jpeg({ quality: 88 }).toBuffer();
    await writeFile(resolve(out, `${kind}-${start + 1}-${start + selected.length}.jpg`), sheet);
  }
}
