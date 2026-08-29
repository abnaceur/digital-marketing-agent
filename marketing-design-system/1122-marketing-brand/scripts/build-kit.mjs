import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { formats, root, routeNames, today, worldNames, writeAsset } from './lib/system.mjs';

const base = { campaign: 'evergreen', domain: 'master', series: 'builder-question', platform: 'instagram', format: '1080x1350', route: 'text-void', visualWorld: 'system-blueprint', intensity: 2, hook: 'PRIMARY HOOK GOES HERE', support: 'Optional short support line.', accent: 'cyan', status: 'template', createdAt: today, version: 'v01' };

const benchmarks = [
  ['Built for the Builders of the AI Era','launch','master','launch','text-void','dimensional-signal',5,'cyan','A dimensional 1122 signal establishes the launch statement.'],
  ['What Is a Builder?','evergreen','master','builder-question','text-void','field-notes',1,'cyan','An open frame asks one defining question.'],
  ["You Don't Start With a CV",'apply','apply','apply','text-void','dimensional-signal',2,'cyan','An open cyan frame introduces the selection principle.'],
  ['Failure Should Change the Next Move','evergreen','master','proof-log','split-proof','builder-evidence',3,'cyan','A proof panel shows failure becoming evidence for iteration.'],
  ['The Project Creates the Need to Learn','evergreen','master','system-explainer','system-map','system-blueprint',3,'cyan','A system map leads the methodology cover.'],
  ['Build Before You Feel Ready','evergreen','community','builder-question','image-first','documentary-builder',2,'cyan','An authentic 1122 film still supports the builder action.'],
  ['AI Can Generate Answers','evergreen','master','ai-judgment','system-map','system-blueprint',3,'cyan','A bounded AI workflow makes the system visible.'],
  ['Keep the Judgment','evergreen','master','ai-judgment','text-void','field-notes',1,'gold','Gold marks human judgment, not decoration.'],
  ['What Happens When the Test Fails?','evergreen','master','proof-log','split-proof','builder-evidence',3,'cyan','A failed test is treated as inspectable evidence.'],
  ['Show Your Work','evergreen','master','proof-log','split-proof','builder-evidence',2,'cyan','The proof panel leads instead of a promotional claim.'],
  ['Defend the Decision','evergreen','community','defense-moment','image-first','documentary-builder',2,'gold','Documentary work and gold judgment signal peer defense.'],
  ["Research What You Don't Know",'evergreen','insights','field-note','warm-editorial','field-notes',1,'gold','An editorial field note leaves generous negative space.'],
  ['Build With Others','evergreen','community','campus-pulse','image-first','documentary-builder',2,'cyan','Authentic work imagery supports collaboration.'],
  ['Peer Review Changes the Work','evergreen','community','defense-moment','serial-frame','builder-evidence',2,'gold','A repeatable evidence frame supports a peer-review series.'],
  ['Sahara: 21 Days to Prove You Can Adapt','sahara','sahara','sahara-signal','warm-editorial','sahara-field',4,'sand','Contours and checkpoints communicate pressure and time without tourism imagery.'],
  ['Pass Sahara. Enter the Core.','sahara','sahara','sahara-signal','serial-frame','sahara-field',3,'sand','A warm serial frame marks the verified transition.'],
  ['Core: Build Systems','core','core','core-map','system-map','core-engineering',3,'bronze','Bronze carries structural engineering progression.'],
  ['Applications Are Open','apply','apply','apply','text-void','dimensional-signal',4,'blue','Action blue leads a controlled application announcement.'],
  ['Your First Move Starts Here','apply','apply','apply','serial-frame','dimensional-signal',4,'blue','A serial campaign frame gives the invitation a clear starting point.'],
  ['1122 Builds Builders','launch','master','manifesto','text-void','dimensional-signal',5,'violet','The major brand statement uses reveal intensity sparingly.']
];

const rejected = [
  ['excessive-neon','Five competing neon accents erase semantic hierarchy.'],
  ['fake-hologram','A floating hologram turns technology into magic and repeats a limited campaign exception.'],
  ['robot-head','A robot head replaces accountable human judgment with a cliché.'],
  ['generic-ai-brain','A glowing brain does not explain specification, delegation, inspection, verification, or ownership.'],
  ['crowded-infographic','Too many ideas prevent two-second comprehension.'],
  ['too-much-text','The cover duplicates the caption and becomes a miniature article.'],
  ['cta-every-cover','A button on every cover makes the feed promotional and often duplicates the caption action.'],
  ['random-gradient','A decorative gradient uses color without semantic meaning.'],
  ['wrong-logo','Typeset replacement numerals are not the official logo artwork.'],
  ['weak-contrast','Low-contrast body text fails phone readability and WCAG guidance.'],
  ['generic-classroom','Classroom rows position 1122 like a traditional school.'],
  ['graduation-cap','Graduation symbolism centers completion instead of building and defense.'],
  ['corporate-stock-team','A posed corporate team does not show real work or ownership.'],
  ['generic-laptop-typing','Typing on a blank or implausible laptop is fake work, not evidence.'],
  ['meaningless-circuit-lines','Circuit-board wallpaper has no dependency or state meaning.']
];

const componentSvgs = {
  'nodes/node': `<circle cx="120" cy="120" r="38" fill="#02050A" stroke="#02D8FF" stroke-width="2"/><circle cx="120" cy="120" r="8" fill="#02D8FF"/><text x="185" y="128" fill="#F5F7FF">NODE / PERSON · STATE · SERVICE · ARTIFACT</text>`,
  'paths/path': `<path d="M60 150C180 40 350 220 570 90" fill="none" stroke="#02D8FF" stroke-width="2"/><circle cx="60" cy="150" r="7" fill="#02D8FF"/><path d="M548 78l22 12-18 18" fill="none" stroke="#02D8FF" stroke-width="2"/>`,
  'frames/open-frame': `<path d="M560 70V40H60V200H390" fill="none" stroke="#02D8FF" stroke-width="2"/><text x="425" y="208" fill="#8290AA">UNKNOWN / OPEN</text>`,
  'signal-rails/signal-rail': `<path d="M60 120H575" stroke="#02D8FF" stroke-width="2"/><circle cx="60" cy="120" r="8" fill="#02D8FF"/><circle cx="245" cy="120" r="8" fill="#02050A" stroke="#02D8FF" stroke-width="2"/><circle cx="430" cy="120" r="8" fill="#02050A" stroke="#02D8FF" stroke-width="2"/><path d="M553 108l22 12-22 12" fill="none" stroke="#02D8FF" stroke-width="2"/><text x="60" y="170" fill="#8290AA">BUILD / TEST / DEFEND</text>`,
  'proof-stamps/proof-stamp': `<rect x="150" y="62" width="340" height="116" fill="none" stroke="#42F6A3" stroke-width="4"/><text x="320" y="135" text-anchor="middle" font-size="44" fill="#42F6A3">VERIFIED</text>`,
  'decision-splits/decision-split': `<path d="M70 120H260M260 120L480 60M260 120L480 180" fill="none" stroke="#E8B84B" stroke-width="2"/><circle cx="260" cy="120" r="10" fill="#E8B84B"/><text x="500" y="68" fill="#F5F7FF">A</text><text x="500" y="188" fill="#F5F7FF">B</text>`,
  'index-tabs/index-tab': `<rect x="60" y="78" width="520" height="84" fill="#02D8FF"/><text x="92" y="132" fill="#02050A">01 / BUILD</text>`,
  'evidence-chips/evidence-chip': `<g><rect x="42" y="48" width="260" height="58" fill="none" stroke="#42F6A3"/><text x="62" y="84" fill="#42F6A3">STATUS: VERIFIED</text><rect x="318" y="48" width="270" height="58" fill="none" stroke="#5C82B5"/><text x="338" y="84" fill="#F5F7FF">OWNER: BUILDER</text><rect x="42" y="128" width="260" height="58" fill="none" stroke="#5C82B5"/><text x="62" y="164" fill="#F5F7FF">TESTS: 12/12</text><rect x="318" y="128" width="270" height="58" fill="none" stroke="#5C82B5"/><text x="338" y="164" fill="#F5F7FF">VERSION: V3</text></g>`,
  'trace-cards/trace-card': `<rect x="50" y="44" width="540" height="152" fill="#07101D" stroke="#5C82B5"/><text x="100" y="130" fill="#F5F7FF">INPUT</text><path d="M190 120H270" stroke="#02D8FF"/><text x="290" y="130" fill="#F5F7FF">TEST</text><path d="M375 120H455" stroke="#02D8FF"/><text x="475" y="130" fill="#42F6A3">OUTPUT</text>`,
  'owner-tags/owner-tag': `<path d="M70 70H570V170H70V70M70 70V45" fill="none" stroke="#E8B84B" stroke-width="2"/><text x="105" y="132" fill="#F5F7FF">OWNER: BUILDER</text>`,
  'contour-fields/contour-field': `${Array.from({length:7},(_,i)=>`<path d="M35 ${185-i*16}C180 ${30+i*8},350 ${220-i*9},610 ${70+i*10}" fill="none" stroke="#B88352" stroke-opacity="${.25+i*.1}"/>`).join('')}`,
  'version-bars/version-bar': `<text x="70" y="130" fill="#F5F7FF">V1</text><path d="M120 120H245" stroke="#02D8FF"/><text x="270" y="130" fill="#F5F7FF">V2</text><path d="M320 120H445" stroke="#02D8FF"/><text x="470" y="130" fill="#42F6A3">V3</text>`
};

async function buildComponents() {
  for (const [name, body] of Object.entries(componentSvgs)) {
    const [folder, file] = name.split('/');
    const dir = path.join(root, 'components', folder);
    await mkdir(dir, { recursive: true });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240" role="img"><rect width="640" height="240" fill="#02050A"/><g font-family="DM Mono,monospace" font-size="20" letter-spacing="1.2">${body}</g></svg>`;
    await writeFile(path.join(dir, `${file}.svg`), `${svg}\n`);
    await writeFile(path.join(dir, `${file}.json`), `${JSON.stringify({ type: 'vector-component', component: file, semantics: folder, status: 'approved', editable: true, source: '1122 Marketing Design System v3.0', version: 'v01' }, null, 2)}\n`);
  }
}

async function buildTemplates() {
  for (const [key, format] of Object.entries(formats)) {
    const input = { ...base, platform: format.platform, format: key, series: key.includes('carousel')?'system-explainer':'master-template', route: key.includes('document')||key.includes('carousel')?'serial-frame':key.includes('email')||key.includes('url')||key.includes('card')?'split-proof':'text-void', visualWorld: key.includes('banner')||key.includes('header')?'dimensional-signal':'system-blueprint', intensity: key.includes('banner')?3:2 };
    await writeAsset(input, path.join(root, 'templates', format.platform), { filename: key, guides: true });
  }
  for (const route of routeNames) {
    const warm = route === 'warm-editorial';
    const input = { ...base, campaign: warm?'sahara':'evergreen', domain: warm?'sahara':'master', series: 'composition-route', route, visualWorld: warm?'sahara-field':route==='image-first'?'documentary-builder':route==='split-proof'?'builder-evidence':'system-blueprint', accent: warm?'sand':'cyan', intensity: route==='system-map'?3:2, hook: route.replace('-', ' ').toUpperCase() };
    await writeAsset(input, path.join(root, 'templates', 'composition-routes'), { filename: route });
  }
  const seriesTemplates = {
    'builder-question': ['master','text-void','system-blueprint',2,'cyan','WHAT WOULD YOU DO NEXT?'],
    'proof-log': ['master','split-proof','builder-evidence',3,'cyan','THE TEST CHANGED THE WORK'],
    'system-explainer': ['master','system-map','system-blueprint',3,'cyan','HOW THE SYSTEM MOVES'],
    'ai-judgment': ['master','system-map','system-blueprint',3,'gold','THE BUILDER OWNS THE RESULT'],
    'sahara-signal': ['sahara','warm-editorial','sahara-field',3,'sand','DAY 07 / KEEP MOVING'],
    'core-map': ['core','system-map','core-engineering',3,'bronze','CORE BUILDS RESPONSIBILITY'],
    'defense-moment': ['community','image-first','documentary-builder',2,'gold','WHY DID YOU CHOOSE THIS?'],
    'field-note': ['insights','warm-editorial','field-notes',1,'gold','ONE LESSON FROM THE WORK'],
    'campus-pulse': ['community','image-first','virtual-campus',2,'cyan','WORK GETS STRONGER TOGETHER']
  };
  for (const [series,[domain,route,visualWorld,intensity,accent,hook]] of Object.entries(seriesTemplates)) {
    const input={...base,campaign:domain==='master'?'evergreen':domain,domain,series,route,visualWorld,intensity,accent,hook,status:'template',support:''};
    await writeAsset(input,path.join(root,'templates','series'),{filename:series});
  }
  const presentationVariants = [
    ['partnership-title','1122 BUILDS BUILDERS','text-void','dimensional-signal',3],
    ['partnership-method','THE PROJECT CREATES THE NEED TO LEARN','system-map','system-blueprint',3],
    ['partnership-proof','SHOW THE EVIDENCE','split-proof','builder-evidence',2],
    ['partnership-outcome','OWN THE RESULT','image-first','documentary-builder',2]
  ];
  for (const [filename,hook,route,visualWorld,intensity] of presentationVariants) {
    const input={...base,campaign:'partnership',domain:'master',series:'partnership',platform:'presentation',format:'presentation-slide-1920x1080',route,visualWorld,intensity,accent:route==='split-proof'?'cyan':'gold',hook,status:'template',support:''};
    await writeAsset(input,path.join(root,'templates','presentation'),{filename});
  }
}

async function buildBenchmarks() {
  for (let index = 0; index < benchmarks.length; index += 1) {
    const [hook,campaign,domain,series,route,visualWorld,intensity,accent,alt] = benchmarks[index];
    const input = { ...base, hook, campaign, domain, series, route, visualWorld, intensity, accent, status: 'approved', alt, support: '', version: 'v01' };
    await writeAsset(input, path.join(root, 'benchmarks/approved'), { filename: `${String(index+1).padStart(2,'0')}-${hook.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}` });
  }
}

async function buildRejected() {
  const dir = path.join(root, 'benchmarks/rejected');
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < rejected.length; i += 1) {
    const [name, reason] = rejected[i];
    const colors = ['#FF00FF','#00FFFF','#7B2DFF','#FF3B30'];
    const body = name === 'too-much-text' || name === 'crowded-infographic' ? `<text x="80" y="180" font-size="58">THIS COVER TRIES TO EXPLAIN EVERY DETAIL OF THE POST</text>${Array.from({length:12},(_,n)=>`<text x="80" y="${260+n*62}" font-size="32">${n+1}. EXTRA SENTENCE THAT BELONGS IN THE CAPTION.</text>`).join('')}` : `<defs><linearGradient id="bad"><stop stop-color="${colors[i%4]}"/><stop offset=".5" stop-color="${colors[(i+1)%4]}"/><stop offset="1" stop-color="${colors[(i+2)%4]}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#bad)"/><text x="540" y="620" text-anchor="middle" font-size="96">${name.replaceAll('-',' ').toUpperCase()}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#151515"/>${body}<rect x="40" y="40" width="1000" height="1270" fill="none" stroke="#FF3B30" stroke-width="18"/><rect x="40" y="1140" width="1000" height="170" fill="#FF3B30"/><text x="80" y="1245" font-family="sans-serif" font-weight="800" font-size="78" fill="#fff">REJECTED / DO NOT USE</text></svg>`;
    await writeFile(path.join(dir, `${String(i+1).padStart(2,'0')}-${name}.svg`), svg);
    await sharp(Buffer.from(svg)).png().toFile(path.join(dir, `${String(i+1).padStart(2,'0')}-${name}.png`));
    await writeFile(path.join(dir, `${String(i+1).padStart(2,'0')}-${name}.json`), `${JSON.stringify({ type:'rejected-benchmark', antiPattern:name, status:'rejected', reason, correctiveRule:'Return to one idea, one visual world, one semantic accent, official identity, and inspectable evidence.', version:'v01' }, null, 2)}\n`);
  }
}

async function buildDomainsAndWorlds() {
  const domainConfig = {
    master: ['cyan','system-blueprint','text-void',2], apply: ['blue','dimensional-signal','text-void',4], sahara: ['sand','sahara-field','warm-editorial',3], core: ['bronze','core-engineering','system-map',3], community: ['gold','documentary-builder','image-first',2], insights: ['gold','field-notes','warm-editorial',1]
  };
  for (const [domain,[accent,visualWorld,route,intensity]] of Object.entries(domainConfig)) {
    const input = { ...base, campaign: domain==='master'?'evergreen':domain, domain, series: `${domain}-master`, accent, visualWorld, route, intensity, hook: domain==='master'?'1122 BUILDS BUILDERS':`${domain.toUpperCase()} PRODUCTION MASTER`, status:'approved-template' };
    await writeAsset(input, path.join(root,'domains',domain), { filename:`${domain}-master-1080x1350` });
    const variants = [
      ['cover','instagram','instagram-feed-1080x1350',route,visualWorld],
      ['proof','instagram','instagram-feed-1080x1350',domain==='sahara'?'warm-editorial':'split-proof',domain==='sahara'?'sahara-field':'builder-evidence'],
      ['vertical','stories','stories-vertical-master-1080x1920','serial-frame',visualWorld]
    ];
    for (const [variant,platform,format,variantRoute,variantWorld] of variants) {
      const variantInput={...input,series:`${domain}-${variant}`,platform,format,route:variantRoute,visualWorld:variantWorld,hook:`${domain.toUpperCase()} ${variant.toUpperCase()} MASTER`};
      await writeAsset(variantInput,path.join(root,'domains',domain),{filename:`${domain}-${variant}-${format.replace(/^[^-]+-/,'')}`});
    }
  }
  const worldRoute = { 'dimensional-signal':'text-void', 'documentary-builder':'image-first', 'system-blueprint':'system-map', 'builder-evidence':'split-proof', 'sahara-field':'warm-editorial', 'core-engineering':'system-map', 'virtual-campus':'image-first', 'field-notes':'warm-editorial' };
  for (const world of worldNames) {
    const domain = world==='sahara-field'?'sahara':world==='core-engineering'?'core':world==='field-notes'?'insights':'master';
    const accent = domain==='sahara'?'sand':domain==='core'?'bronze':domain==='insights'?'gold':'cyan';
    const input = { ...base, campaign:domain==='master'?'evergreen':domain, domain, series:'visual-world', visualWorld:world, route:worldRoute[world], accent, intensity:world==='dimensional-signal'?4:world==='field-notes'?1:3, hook:world.replaceAll('-',' ').toUpperCase(), status:'approved-reference' };
    await writeAsset(input,path.join(root,'visual-worlds',world),{filename:'example'});
  }
}

async function buildCampaignData() {
  const sequence = [
    {step:'01',stage:'TENSION',route:'text-void',purpose:'Name the unresolved tension without over-explaining.'},
    {step:'02',stage:'REVEAL',route:'text-void',purpose:'Reveal the 1122 answer with campaign or reveal intensity.'},
    {step:'03',stage:'EXPLAIN',route:'system-map',purpose:'Show the mechanism.'},
    {step:'04',stage:'DEMONSTRATE',route:'image-first',purpose:'Show a builder, project, test, or peer review.'},
    {step:'05',stage:'PROVE',route:'split-proof',purpose:'Show an inspectable artifact or result.'},
    {step:'06',stage:'INVITE',route:'serial-frame',purpose:'Make the real next action clear.'},
    {step:'07',stage:'URGENCY',route:'serial-frame',purpose:'Use real deadlines, dates, or capacity only.'},
    {step:'08',stage:'COMMUNITY',route:'image-first',purpose:'Show real collaboration.'},
    {step:'09',stage:'OUTCOME',route:'split-proof',purpose:'Show what builders actually created.'}
  ];
  for (const campaign of ['launch','apply','sahara','core','evergreen']) {
    const dir=path.join(root,'campaigns',campaign); await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,'sequence.json'),`${JSON.stringify({campaign,version:'v3.0',sequence},null,2)}\n`);
  }
}

await buildComponents();
await buildTemplates();
await buildBenchmarks();
await buildRejected();
await buildDomainsAndWorlds();
await buildCampaignData();
console.log('Components, templates, domains, visual worlds, campaigns, and benchmarks built.');
