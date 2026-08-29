import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { inputFromJson, root, writeAsset } from './lib/system.mjs';

const args = process.argv.slice(2);
const valueAfter = flag => { const index = args.indexOf(flag); return index >= 0 ? args[index + 1] : undefined; };
const inputPath = valueAfter('--input') || path.join(root, 'scripts/fixtures/example.json');
const outputPath = valueAfter('--output') || path.join(root, 'exports');
const input = inputFromJson(JSON.parse(await readFile(path.resolve(inputPath), 'utf8')));
const result = await writeAsset(input, path.resolve(outputPath));
console.log(JSON.stringify({ ok: true, files: result, qa: 'Run npm run qa before approval or submission.' }, null, 2));
