import './load-env.js';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.env.GENERATED_ROOT ?? './generated');
const temporary = await mkdtemp(resolve(root, '.storage-check-'));
try {
  const path = resolve(temporary, 'probe.txt');
  const expected = `1122-storage-check:${Date.now()}`;
  await writeFile(path, expected, { encoding: 'utf8', flag: 'wx' });
  const actual = await readFile(path, 'utf8');
  if (actual !== expected) throw new Error('Storage read-back did not match');
  console.info('Storage                 PASS');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
