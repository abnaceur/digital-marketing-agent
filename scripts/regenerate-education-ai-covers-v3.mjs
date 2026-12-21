import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from '../marketing-design-system/1122-marketing-brand/node_modules/sharp/lib/index.js';

// Native vector covers: no synthetic evidence, no modification of source media.
const campaignId = 'education-ai-2026-09-08';
const archive = `marketing-intelligence/assets/campaigns/${campaignId}/v03`;
const output = `generated/campaigns/${campaignId}/v03`;
// FreeType in this host discovers WOFF2 names but cannot render their outlines.
// These TTFs are lossless decompressions of the official packaged WOFF2 files.
await fs.mkdir(archive,{recursive:true});
await fs.writeFile('/tmp/1122-cover-fontconfig.conf', `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${process.cwd()}/${archive}/fonts</dir><cachedir>/tmp/1122-cover-font-cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = '/tmp/1122-cover-fontconfig.conf';
const kit = 'marketing-design-system/1122-marketing-brand';
const campaign = JSON.parse(await fs.readFile(`campaigns/${campaignId}.json`, 'utf8'));
const queue = JSON.parse(await fs.readFile('/tmp/1122-cover-audit/queue-regeneration.json', 'utf8'));
if (queue.length !== 14) throw Error('Review queue changed; inspect before proceeding');
const sha = b => createHash('sha256').update(b).digest('hex');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const sources = JSON.parse(await fs.readFile(`${kit}/brand/references/SOURCE_ASSETS.json`, 'utf8'));
const originals = new Map();
for (const s of sources.sources) originals.set(`${kit}/${s.path}`, s.sha256);
originals.set('brand/logos/primary.png', '82f1cbfa03051847e0a21f4c628df41ce6e02676a06dd58849df4e9bfaaf7186');
for (const r of queue) originals.set(r.assets[0].metadata.underlay, r.assets[0].metadata.sourceSha256);
async function verifyOriginals() {
  for (const [p, h] of originals) if (sha(await fs.readFile(p)) !== h) throw Error(`Source integrity failed: ${p}`);
}
await verifyOriginals();
const logo = await fs.readFile(`${kit}/brand/logo/1122-logo-white-source.webp`);
const logoInfo = await sharp(logo).metadata();
const logoHeight = 160 * logoInfo.height / logoInfo.width;
const logoUri = `data:image/png;base64,${(await sharp(logo).png().toBuffer()).toString('base64')}`;
const fontData = {};
for (const [name, file] of Object.entries({manrope:'manrope-800.woff2',body:'manrope-500.woff2',mono:'dm-mono-500.woff2'}))
  fontData[name] = (await fs.readFile(`${kit}/brand/typography/fonts/${file}`)).toString('base64');
const colors = {bg:'#02050A',panel:'#07101D',ink:'#F5F7FF',muted:'#A9B4C9',cyan:'#02D8FF',gold:'#E8B84B'};
const designs = [
  {route:'text-void',accent:'gold',label:'AMBIGUITY',lines:['NAME THE','HIDDEN','ASSUMPTION'],alt:'Two requests converge on one available place; an open boundary asks which request wins.'},
  {route:'serial-frame',accent:'cyan',label:'SOURCE CHECK',lines:['OPEN THE','ORIGINAL','SOURCE'],alt:'A citation ledger connects a claim to its source passage and limitation.'},
  {route:'system-map',accent:'cyan',label:'PROGRAM TRACE',lines:['PREDICT','BEFORE','YOU RUN'],alt:'Prediction leads to execution and a trace, with a return path for a fresh input.'},
  {route:'system-map',accent:'cyan',label:'CAUSE + EFFECT',lines:['CHANGE ONE','SMALL PIECE'],alt:'A single local edit connects to expected behavior and a small test.'},
  {route:'system-map',accent:'gold',label:'FAIR COMPARISON',lines:['COMPARE ON','THE SAME TASK'],alt:'A fixed task branches into two implementations, then joins at the same expected matches.'},
  {route:'serial-frame',accent:'gold',label:'EDGE CASES',lines:['KEEP THE','AWKWARD','EXAMPLE'],alt:'Example name inputs include Alex, Zoë, an empty entry, and a name with a space; each needs an expected behavior.'},
  {route:'text-void',accent:'cyan',label:'PROJECT RESEARCH',lines:['LEARN THE','MISSING','CONCEPT'],alt:'Relative and absolute paths form two investigation branches for a missing export.'},
  {route:'serial-frame',accent:'gold',label:'RECALL',lines:['REVISIT WITHOUT','THE WALKTHROUGH'],alt:'A blank-file practice record prompts reconstruction before reopening the walkthrough.'},
  {route:'system-map',accent:'gold',label:'BOUNDED HELP',lines:['ASK FOR A','BOUNDED HINT'],alt:'An observation and one diagnostic hint lead to a correction owned by the builder.'},
  {route:'serial-frame',accent:'gold',label:'DECISION RECORD',lines:['SHOW THE','REJECTED','OPTION'],alt:'CSV and database options sit beside constraints; neither option is marked as a universal winner.'},
  {route:'system-map',accent:'cyan',label:'KEYBOARD ACCESS',lines:['WHO CANNOT','USE THIS?'],alt:'A keyboard journey passes from Tab to a field to submit, with an open focus boundary to inspect.'},
  {route:'system-map',accent:'gold',label:'DELEGATION',lines:['CHOOSE WHAT','YOU SHARE'],alt:'A boundary separates customer details from a fictional example used to reproduce a bug.'},
  {route:'serial-frame',accent:'cyan',label:'LEARNING RECORD',lines:['KEEP A','LEARNING','RECEIPT'],alt:'An unfilled learning-receipt template asks for an example, a corrected idea, and the explanation.'},
  {route:'text-void',accent:'gold',label:'NEXT INVESTIGATION',lines:['BRING A','BUILDABLE','QUESTION'],alt:'An open investigation path connects an observation to a small test and a question for a peer.'},
];
let elements;
const txt = (s,x,y,size=28,fill=colors.ink,family='mono',weight=500) => {
  elements.push({text:s,x,y,size,family,weight,fill});
  return `<text x="${x}" y="${y}" font-family="${family==='mono'?'DM Mono Medium':'Manrope ExtraLight'}" font-weight="${weight}" font-size="${size}" fill="${fill}">${esc(s)}</text>`;
};
const line = (x1,y1,x2,y2,c) => `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${c}" stroke-width="1"/>`;
const box = (x,y,w,h,c,fill=colors.panel) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${c}" stroke-width="1"/>`;
const node = (label,x,y,w,c) => box(x,y,w,80,c)+txt(label,x+24,y+50,28);
const arrow = (x,y,c) => `<path d="M${x-9} ${y-6}L${x} ${y}L${x-9} ${y+6}" stroke="${c}" fill="none" stroke-width="1"/>`;
function diagram(i,c) {
  switch(i) {
    case 0: return txt('REQUEST A',128,848,28)+txt('REQUEST B',128,960,28)+`<path d="M330 840H416L504 896H584M330 952H416L504 896" stroke="${c}" fill="none"/>`+node('ONE PLACE',584,856,320,c)+txt('WHO WINS?',584,1032,28,c);
    case 1: return box(128,688,800,384,c)+txt('CITATION LEDGER / TEMPLATE',160,736,24,c)+line(160,760,896,760,c)+txt('01  CLAIM',160,824)+txt('02  SOURCE PASSAGE',160,904)+txt('03  LIMITATION',160,984);
    case 2: return node('PREDICT',128,728,240,c)+node('RUN',408,728,208,c)+node('TRACE',656,728,272,c)+line(368,768,408,768,c)+arrow(402,768,c)+line(616,768,656,768,c)+arrow(650,768,c)+`<path d="M792 808V960H248V808" fill="none" stroke="${c}"/>`+txt('TRY FRESH VALUES',320,944,28,c);
    case 3: return txt('ONE LOCAL EDIT',128,672,24,c)+box(128,704,240,240,c)+txt('EDIT',160,848,60,c,'sans',800)+line(368,824,488,824,c)+arrow(480,824,c)+node('EXPECT CHANGE',488,704,440,c)+node('SMALLEST TEST',488,864,440,c)+line(708,784,708,864,c)+txt('CONNECT EDIT TO CONSEQUENCE',128,1040,24,colors.muted);
    case 4: return node('FIXED TASK',328,640,400,c)+`<path d="M528 720V768H288V800M528 768H768V800" stroke="${c}" fill="none"/>`+node('OPTION A',128,800,320,c)+node('OPTION B',608,800,320,c)+`<path d="M288 880V944H768V880M528 944V976" stroke="${c}" fill="none"/>`+txt('SAME EXPECTED MATCHES',304,1024,28,c);
    case 5: return box(128,688,800,368,c)+txt('INPUT',160,736,24,c)+txt('DEFINE THE EXPECTATION',400,736,24,c)+line(160,760,896,760,c)+txt('Alex',160,816)+txt('Zoë',160,880)+txt('[empty]',160,944)+txt('Ana Li',160,1008)+[804,868,932,996].map(y=>line(400,y,880,y,colors.muted)).join('');
    case 6: return txt('MISSING EXPORT',128,800,28,c)+`<path d="M136 832V1040M136 880H248M136 1008H248" stroke="${c}" fill="none"/>`+txt('RELATIVE PATH',280,888,32)+txt('ABSOLUTE PATH',280,1016,32);
    case 7: return box(128,640,800,432,c)+txt('RECONSTRUCTION / PRACTICE',160,688,24,c)+line(160,712,896,712,c)+txt('01',160,784,28,c)+txt('Start with a blank file.',240,784,32,colors.ink,'sans')+txt('02',160,872,28,c)+txt('Rebuild what you remember.',240,872,32,colors.ink,'sans')+txt('03',160,960,28,c)+txt('Mark what needed help.',240,960,32,colors.ink,'sans');
    case 8: return node('OBSERVATION',128,664,432,c)+line(344,744,344,800,c)+node('ONE HINT',128,800,432,c)+line(560,840,640,840,c)+arrow(634,840,c)+box(640,800,288,216,c)+txt('YOUR',672,864,32,c)+txt('NEXT',672,912,32,c)+txt('CORRECTION',672,960,28);
    case 9: return txt('CONSTRAINTS FIRST',128,720,24,c)+node('CSV FILE',128,752,352,c)+node('DATABASE',576,752,352,c)+line(128,880,928,880,c)+txt('EDITORS / QUERIES / BACKUPS',128,936,28)+txt('EXPLAIN THE TRADE-OFF',128,1024,28,c);
    case 10: return txt('FOLLOW THE FOCUS',128,688,24,c)+node('TAB',128,752,224,c)+node('FIELD',400,752,240,c)+node('SUBMIT',688,752,240,c)+line(352,792,400,792,c)+arrow(394,792,c)+line(640,792,688,792,c)+arrow(682,792,c)+`<path d="M128 888V1000H816M928 888V1000H880" stroke="${c}" fill="none"/>`+txt('WHICH STEP BREAKS?',128,1064,28,c);
    case 11: return box(128,664,800,112,colors.muted)+txt('CUSTOMER DETAILS',160,728,28,colors.muted)+txt('KEEP PRIVATE',664,728,24,colors.muted)+line(128,824,928,824,c)+txt('TASK BOUNDARY',128,864,24,c)+node('FICTIONAL ROW',128,912,368,c)+line(496,952,560,952,c)+arrow(554,952,c)+node('REPRODUCE BUG',560,912,368,c);
    case 12: return box(128,688,800,384,c)+txt('LEARNING RECEIPT / TEMPLATE',160,736,24,c)+line(160,760,896,760,c)+txt('EXAMPLE',160,824,28,c)+line(408,816,880,816,colors.muted)+txt('CORRECTION',160,920,28,c)+line(408,912,880,912,colors.muted)+txt('EXPLANATION',160,1016,28,c)+line(408,1008,880,1008,colors.muted);
    case 13: return txt('OBSERVE',128,824,32,c)+line(136,848,136,896,c)+txt('TEST SOMETHING SMALL',128,944,32)+line(136,968,136,1016,c)+txt('BRING IT TO A PEER',128,1064,32);
  }
}
await fs.mkdir(archive,{recursive:true});
await fs.mkdir(output,{recursive:true});
const results=[];
for (const [i,p] of campaign.posts.entries()) {
  const r=queue.find(r=>r.assets[0].path===p.media.path);
  if(!r) throw Error(`No pending variant for ${p.id}`);
  const d=designs[i],c=colors[d.accent]; elements=[];
  let size=d.route==='text-void'?104:88;
  for(const s of d.lines) {
    const measured=await sharp({text:{text:esc(s),font:`Manrope ExtraLight ExtraBold ${size}`,dpi:72}}).metadata();
    if(measured.width>800) size=Math.floor(size*800/measured.width);
  }
  if(size<76) throw Error(`Hook below PDF minimum: ${p.id}`);
  const y=344, leading=Math.ceil(size*1.05/8)*8;
  const header=`<image href="${logoUri}" x="128" y="168" width="160" height="${logoHeight}"/>`+txt(`AI + JUDGMENT / ${String(i+1).padStart(2,'0')}`,584,200,24,colors.muted);
  const headline=d.lines.map((s,j)=>txt(s,128,y+j*leading,size,colors.ink,'sans',800)).join('');
  const supportY=y+(d.lines.length-1)*leading+64;
  const support=txt(p.support,128,supportY,32,colors.muted,'sans');
  const shape=diagram(i,c);
  const footer=txt(d.label,128,1168,24,c)+txt('PRACTICE / CONCEPT',640,1168,24,colors.muted);
  const css=`@font-face{font-family:'Manrope ExtraLight';font-weight:800;src:url(data:font/woff2;base64,${fontData.manrope})}@font-face{font-family:'Manrope ExtraLight';font-weight:500;src:url(data:font/woff2;base64,${fontData.body})}@font-face{font-family:'DM Mono Medium';font-weight:500;src:url(data:font/woff2;base64,${fontData.mono})}`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><title>${esc(p.headline)}</title><desc>${esc(d.alt)}</desc><defs><style>${css}</style></defs><rect width="1080" height="1350" fill="${colors.bg}"/>${header}${headline}${support}${shape}${footer}</svg>`;
  const name=`education-ai_master_${d.route}_instagram_1080x1350_${p.date}_v03_${String(i+1).padStart(2,'0')}`;
  const svgPath=`${output}/${name}.svg`,pngPath=`${output}/${name}.png`;
  await fs.writeFile(svgPath,svg);
  const png=await sharp(Buffer.from(svg)).png().toBuffer();
  await fs.writeFile(pngPath,png);
  // Measure text ink against native and center-square safe limits, including ascenders.
  const textBounds=[];
  for(const e of elements) {
    const font=e.family==='mono'?`DM Mono Medium ${e.size}`:`Manrope ExtraLight ${e.weight===800?'ExtraBold':'Medium'} ${e.size}`;
    const m=await sharp({text:{text:esc(e.text),font,dpi:72}}).metadata();
    if(e.x<96||e.x+m.width>984||e.y-e.size<135||e.y>1215) throw Error(`Text outside protected area: ${e.text}`);
    textBounds.push({...e,width:m.width,height:m.height});
  }
  const metadata={path:pngPath,svgPath,sha256:sha(png),width:1080,height:1350,colorProfile:'sRGB',version:'v03',createdAt:new Date().toISOString(),owner:'1122 marketing',renderer:'scripts/regenerate-education-ai-covers-v3.mjs',designSystem:'1122_Marketing_Design_System_v3.0.pdf',designSystemSha256:sha(await fs.readFile('marketing-design-system/1122_Marketing_Design_System_v3.0.pdf')),route:d.route,visualWorld:d.route==='serial-frame'?'field-notes':'system-blueprint',domain:'master',intensity:d.route==='text-void'?1:3,accent:c,fontFamilies:['Manrope','DM Mono'],headlineSize:size,supportSize:32,systemLabelSize:24,altText:`${p.headline}. Concept diagram: ${d.alt}`,conceptIllustration:true,claimRole:'editorial-practice-not-observed-outcome',rightsState:'original-vector-art-with-official-brand-assets',syntheticPeople:false,logoPath:`${kit}/brand/logo/1122-logo-white-source.webp`,logoSha256:sha(logo),logoPlacement:{x:128,y:168,width:160,height:logoHeight},safeArea:{left:96,right:96,top:108,bottom:108},protectedArea:{x:128,y:168,right:952,bottom:1168},previousVersion:{assetId:r.assets[0].id,path:r.assets[0].path,sha256:r.assets[0].sha256},contentId:r.content_id,variantId:r.variant_id,qa:'PENDING_VISUAL_INSPECTION',textBounds};
  await fs.writeFile(pngPath.replace('.png','.metadata.json'),JSON.stringify(metadata,null,2));
  results.push({postId:p.id,headline:p.headline,metadata});
}
await verifyOriginals();
for(let g=0;g<2;g++) {
  const inputs=[];
  for(const [j,item] of results.slice(g*7,g*7+7).entries()) inputs.push({input:await sharp(item.metadata.path).resize(324,405).toBuffer(),left:(j%4)*324,top:Math.floor(j/4)*405});
  await sharp({create:{width:1296,height:810,channels:3,background:colors.bg}}).composite(inputs).png().toFile(`${archive}/contact-sheet-${g+1}.png`);
}
await fs.writeFile(`${archive}/manifest.json`,JSON.stringify({createdAt:new Date().toISOString(),originalHashesVerified:Object.fromEntries(originals),items:results},null,2));
console.log(JSON.stringify({generated:results.length,archive,output,originalHashesVerified:originals.size}));
