import test from 'node:test';
import assert from 'node:assert/strict';
import { createSvg, inputFromJson, resolveFormat, validateInput } from './lib/system.mjs';

const valid = inputFromJson({ campaign:'apply', domain:'apply', series:'builder-question', platform:'instagram', format:'1080x1350', route:'text-void', visualWorld:'system-blueprint', intensity:2, hook:"YOU DON'T START WITH A CV.", support:'Selection starts with what you do.', accent:'cyan' });

test('resolves native platform format', () => assert.deepEqual(resolveFormat('1080x1350','instagram').safe,{x:96,top:108,bottom:108}));
test('accepts an on-brand structured brief', () => assert.doesNotThrow(() => validateInput(valid)));
test('rejects caption-length cover copy', () => assert.throws(() => validateInput({...valid,hook:'THIS COVER HAS FAR TOO MANY WORDS AND TRIES TO EXPLAIN THE ENTIRE CAPTION IN ONE TINY VISUAL'}),/2–12 words/));
test('rejects random Sahara color semantics', () => assert.throws(() => validateInput({...valid,domain:'sahara',accent:'violet'}),/not valid/));
test('reserves intensity five for reveal', () => assert.throws(() => validateInput({...valid,intensity:5,campaign:'evergreen'}),/reserved/));
test('renders editable SVG with identity and accessibility text', async () => {
  const {svg,metadata}=await createSvg(valid);
  assert.match(svg,/data:image\/svg\+xml/);
  assert.match(svg,/aria-labelledby/);
  assert.equal(metadata.format,'1080x1350');
});
