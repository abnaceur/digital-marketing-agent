import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const today = '2026-08-29';

export const colors = {
  digital: { bg: '#02050A', panel: '#07101D', panelSoft: '#091526', ink: '#F5F7FF', muted: '#8290AA', mutedStrong: '#A9B4C9', cyan: '#02D8FF', blue: '#3758FF', violet: '#913DFF', gold: '#E8B84B', verified: '#42F6A3', line: '#5C82B5' },
  sahara: { bg: '#FBF9F5', panel: '#F1E8DE', panelSoft: '#F1E8DE', ink: '#171717', muted: '#675F57', mutedStrong: '#675F57', sand: '#B88352', line: '#B88352' },
  core: { bg: '#FBF9F5', panel: '#F1E8DE', panelSoft: '#F1E8DE', ink: '#171717', muted: '#675F57', mutedStrong: '#675F57', bronze: '#B88352', info: '#356A8B', verified: '#42F6A3', line: '#B88352' }
};

export const formats = {
  'instagram-feed-1080x1350': { platform: 'instagram', width: 1080, height: 1350, safe: { x: 96, top: 108, bottom: 108 } },
  'instagram-square-1080x1080': { platform: 'instagram', width: 1080, height: 1080, safe: { x: 86, top: 86, bottom: 86 } },
  'instagram-photo-1080x1440': { platform: 'instagram', width: 1080, height: 1440, safe: { x: 96, top: 108, bottom: 108 }, protected: 'center 1080x1350 title area' },
  'instagram-story-1080x1920': { platform: 'instagram', width: 1080, height: 1920, safe: { x: 96, top: 200, bottom: 400 }, verticalUi: true },
  'instagram-reel-cover-1080x1920': { platform: 'instagram', width: 1080, height: 1920, safe: { x: 96, top: 200, bottom: 400 }, verticalUi: true },
  'instagram-carousel-1080x1350': { platform: 'instagram', width: 1080, height: 1350, safe: { x: 96, top: 108, bottom: 108 } },
  'linkedin-feed-1200x1500': { platform: 'linkedin', width: 1200, height: 1500, safe: { x: 96, top: 120, bottom: 120 } },
  'linkedin-document-1080x1350': { platform: 'linkedin', width: 1080, height: 1350, safe: { x: 96, top: 108, bottom: 108 } },
  'linkedin-url-1200x627': { platform: 'linkedin', width: 1200, height: 627, safe: { x: 72, top: 54, bottom: 54 } },
  'linkedin-page-cover-1512x256': { platform: 'linkedin', width: 1512, height: 256, safe: { x: 150, top: 40, bottom: 40 }, lowerRightClear: true },
  'x-landscape-1920x1080': { platform: 'x', width: 1920, height: 1080, safe: { x: 110, top: 80, bottom: 80 } },
  'x-card-1200x628': { platform: 'x', width: 1200, height: 628, safe: { x: 72, top: 54, bottom: 54 } },
  'x-square-1200x1200': { platform: 'x', width: 1200, height: 1200, safe: { x: 96, top: 96, bottom: 96 } },
  'x-portrait-1440x1800': { platform: 'x', width: 1440, height: 1800, safe: { x: 116, top: 144, bottom: 144 } },
  'x-header-1500x500': { platform: 'x', width: 1500, height: 500, safe: { x: 110, top: 60, bottom: 60 }, verticalCrop: 60 },
  'youtube-thumbnail-3840x2160': { platform: 'youtube', width: 3840, height: 2160, safe: { x: 230, top: 160, bottom: 160 }, words: [2, 7] },
  'youtube-shorts-cover-2160x3840': { platform: 'youtube', width: 2160, height: 3840, safe: { x: 192, top: 400, bottom: 800 }, verticalUi: true },
  'youtube-channel-banner-2560x1440': { platform: 'youtube', width: 2560, height: 1440, safe: { x: 508, top: 508, bottom: 509 }, centeredSafe: '1544x423' },
  'reels-vertical-master-1080x1920': { platform: 'reels', width: 1080, height: 1920, safe: { x: 96, top: 200, bottom: 400 }, verticalUi: true },
  'stories-vertical-master-1080x1920': { platform: 'stories', width: 1080, height: 1920, safe: { x: 96, top: 200, bottom: 400 }, verticalUi: true },
  'og-card-1200x630': { platform: 'og', width: 1200, height: 630, safe: { x: 72, top: 54, bottom: 54 } },
  'email-header-1200x600': { platform: 'email', width: 1200, height: 600, safe: { x: 72, top: 54, bottom: 54 } },
  'presentation-slide-1920x1080': { platform: 'presentation', width: 1920, height: 1080, safe: { x: 120, top: 88, bottom: 88 } }
};

export const routeNames = ['text-void', 'split-proof', 'image-first', 'system-map', 'warm-editorial', 'serial-frame'];
export const worldNames = ['dimensional-signal', 'documentary-builder', 'system-blueprint', 'builder-evidence', 'sahara-field', 'core-engineering', 'virtual-campus', 'field-notes'];
const allowedAccents = {
  master: ['cyan', 'blue', 'violet', 'gold', 'verified'], apply: ['cyan', 'blue', 'violet', 'gold'], community: ['cyan', 'gold'], insights: ['cyan', 'gold'],
  sahara: ['sand'], core: ['bronze', 'info', 'verified']
};

export function resolveFormat(value, platform = 'instagram') {
  if (formats[value]) return { key: value, ...formats[value] };
  const hit = Object.entries(formats).find(([, item]) => item.platform === platform && `${item.width}x${item.height}` === value);
  if (!hit) throw new Error(`Unsupported format ${value} for ${platform}`);
  return { key: hit[0], ...hit[1] };
}

export function validateInput(input) {
  const errors = [];
  const words = String(input.hook || '').trim().split(/\s+/).filter(Boolean).length;
  if (words < 2 || words > 12) errors.push('Hook must contain 2–12 words (3–12 preferred; YouTube allows 2).');
  const supportWords = String(input.support || '').trim().split(/\s+/).filter(Boolean).length;
  if (supportWords > 18) errors.push('Support line must contain at most 18 words.');
  if (!routeNames.includes(input.route)) errors.push(`Route must be one of: ${routeNames.join(', ')}`);
  if (!worldNames.includes(input.visualWorld)) errors.push(`visualWorld must be one of: ${worldNames.join(', ')}`);
  if (!Number.isInteger(input.intensity) || input.intensity < 1 || input.intensity > 5) errors.push('Intensity must be an integer from 1 to 5.');
  const domain = input.domain === 'builder' ? 'master' : input.domain;
  if (!allowedAccents[domain]?.includes(input.accent)) errors.push(`Accent ${input.accent} is not valid for ${domain}.`);
  if (input.intensity === 5 && !['launch', 'reveal'].includes(input.campaign)) errors.push('Intensity 5 is reserved for launch/reveal campaigns.');
  resolveFormat(input.format, input.platform);
  if (errors.length) throw new Error(errors.join('\n'));
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]));
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dataUri = (mime, buffer) => `data:${mime};base64,${buffer.toString('base64')}`;

function wrap(text, max = 18) {
  const words = String(text).toUpperCase().split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

async function fontCss(embed = false) {
  const specs = [['Manrope', 400, 'manrope-400.woff2'], ['Manrope', 500, 'manrope-500.woff2'], ['Manrope', 600, 'manrope-600.woff2'], ['Manrope', 700, 'manrope-700.woff2'], ['Manrope', 800, 'manrope-800.woff2'], ['DM Mono', 400, 'dm-mono-400.woff2'], ['DM Mono', 500, 'dm-mono-500.woff2']];
  const rules = [];
  for (const [family, weight, file] of specs) {
    const url = embed ? dataUri('font/woff2', await readFile(path.join(root, 'brand/typography/fonts', file))) : `../../brand/typography/fonts/${file}`;
    rules.push(`@font-face{font-family:'${family}';font-weight:${weight};src:url('${url}') format('woff2')}`);
  }
  return rules.join('');
}

async function logoImage(onPaper = false) {
  const file = path.join(root, `brand/logo/1122-logo-${onPaper ? 'black' : 'white'}.svg`);
  return dataUri('image/svg+xml', await readFile(file));
}

async function authenticImage(world) {
  const filename = world === 'virtual-campus' ? '1122-virtual-campus.webp' : '1122-hero-film-still.webp';
  const png = await sharp(await readFile(path.join(root, 'media/authentic', filename))).png().toBuffer();
  return dataUri('image/png', png);
}

function paletteFor(input) {
  const mode = input.domain === 'sahara' ? 'sahara' : input.domain === 'core' ? 'core' : 'digital';
  const palette = colors[mode];
  const accent = palette[input.accent] || colors.digital[input.accent] || palette.line;
  return { ...palette, accent, mode };
}

function grid(w, h, p, intensity) {
  if (intensity < 3) return '';
  const step = Math.max(24, Math.round(Math.min(w, h) / 18));
  return `<pattern id="grid" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${p.line}" stroke-opacity=".09" stroke-width="1"/></pattern><rect width="${w}" height="${h}" fill="url(#grid)"/>`;
}

function atmosphere(w, h, p, intensity) {
  if (p.mode !== 'digital' || intensity < 2) return '';
  const opacity = [.05, .08, .12, .16, .22][intensity - 1];
  return `<ellipse cx="${w * .78}" cy="${h * .3}" rx="${w * .42}" ry="${h * .38}" fill="${p.accent}" opacity="${opacity}"/>`;
}

function signalRail(w, h, p, margin, scale) {
  const y = h - margin - 190 * scale;
  return `<g aria-label="Build test defend signal rail"><path d="M${margin} ${y}H${w - margin}" stroke="${p.accent}" stroke-width="${Math.max(1, scale)}"/><circle cx="${margin}" cy="${y}" r="${7 * scale}" fill="${p.accent}"/><circle cx="${w * .5}" cy="${y}" r="${7 * scale}" fill="${p.bg}" stroke="${p.accent}" stroke-width="${2 * scale}"/><path d="M${w - margin - 18 * scale} ${y - 12 * scale}l${18 * scale} ${12 * scale}-${18 * scale} ${12 * scale}" fill="none" stroke="${p.accent}" stroke-width="${2 * scale}"/><text x="${margin}" y="${y + 38 * scale}" class="mono" fill="${p.muted}">BUILD / TEST / DEFEND / IMPROVE</text></g>`;
}

function blueprint(w, h, p, margin, scale, kind = 'system') {
  const left = w * .64, right = w - margin, top = h * .24, gap = (right - left) / 2;
  const labels = kind === 'ai' ? ['SPECIFY', 'INSPECT', 'VERIFY', 'OWN'] : ['INPUT', 'PROCESS', 'TEST', 'OUTPUT'];
  const coords = [[left, top], [left + gap, top], [left, top + 190 * scale], [left + gap, top + 190 * scale]];
  return `<g aria-label="${kind} system map"><path d="M${coords[0][0]} ${coords[0][1]}H${coords[1][0]}V${coords[3][1]}H${coords[2][0]}V${coords[0][1]}" fill="none" stroke="${p.accent}" stroke-opacity=".65" stroke-width="${Math.max(1, scale)}" stroke-dasharray="${6 * scale} ${8 * scale}"/>${coords.map(([x,y],i)=>`<g><rect x="${x - 58 * scale}" y="${y - 38 * scale}" width="${116 * scale}" height="${76 * scale}" fill="${p.panel}" stroke="${i === 3 ? (p.verified || p.accent) : p.line}" stroke-opacity=".8"/><circle cx="${x - 38 * scale}" cy="${y}" r="${6 * scale}" fill="${i === 3 ? (p.verified || p.accent) : p.accent}"/><text x="${x - 24 * scale}" y="${y + 7 * scale}" class="mono" fill="${p.ink}">${labels[i]}</text></g>`).join('')}</g>`;
}

function contours(w, h, p, scale) {
  const paths = Array.from({ length: 7 }, (_, i) => `<path d="M${w * .52 - i * 20 * scale} ${h * .74 + i * 12 * scale}C${w * .62} ${h * (.53 - i * .015)},${w * .78} ${h * (.92 - i * .025)},${w * 1.05} ${h * (.61 - i * .018)}" fill="none" stroke="${p.accent}" stroke-opacity="${.18 + i * .055}" stroke-width="${Math.max(1, scale)}"/>`).join('');
  return `<g aria-label="Sahara pressure and time contour field">${paths}<circle cx="${w * .63}" cy="${h * .66}" r="${8 * scale}" fill="${p.bg}" stroke="${p.accent}" stroke-width="${2 * scale}"/><text x="${w * .63 + 18 * scale}" y="${h * .66 + 7 * scale}" class="mono" fill="${p.muted}">DAY 21 / CHECKPOINT</text></g>`;
}

function evidence(w, h, p, scale) {
  const x = w * .62, y = h * .25, width = w * .28;
  return `<g aria-label="Evidence panel"><rect x="${x}" y="${y}" width="${width}" height="${h * .42}" fill="${p.panel}" stroke="${p.line}" stroke-opacity=".65"/><text x="${x + 28 * scale}" y="${y + 50 * scale}" class="mono" fill="${p.accent}">PROJECT / EVIDENCE</text>${[['STATUS','VERIFIED'],['TEST','PASSED'],['OWNER','BUILDER'],['VERSION','V3']].map(([a,b],i)=>`<path d="M${x + 28 * scale} ${y + (82 + i*62)*scale}H${x+width-28*scale}" stroke="${p.line}" stroke-opacity=".28"/><text x="${x + 28*scale}" y="${y+(118+i*62)*scale}" class="mono" fill="${p.muted}">${a}</text><text text-anchor="end" x="${x+width-28*scale}" y="${y+(118+i*62)*scale}" class="mono" fill="${i===0?(p.verified||p.accent):p.ink}">${b}</text>`).join('')}</g>`;
}

function campus(w, h, p, margin, scale) {
  const nodes = [['LAB 01',.62,.28],['PEER BAY',.82,.48],['PROJECT',.62,.69],['DEFENSE',.84,.79]];
  return `<g aria-label="Virtual campus collaboration map"><path d="M${w*.62} ${h*.28}L${w*.82} ${h*.48} ${w*.62} ${h*.69} ${w*.84} ${h*.79}" fill="none" stroke="${p.accent}" stroke-dasharray="${7*scale} ${8*scale}"/>${nodes.map(([label,x,y],i)=>`<g><rect x="${w*x-72*scale}" y="${h*y-30*scale}" width="${144*scale}" height="${60*scale}" fill="${p.panel}" stroke="${i===2?p.accent:p.line}"/><circle cx="${w*x-48*scale}" cy="${h*y}" r="${5*scale}" fill="${p.accent}"/><text x="${w*x-34*scale}" y="${h*y+6*scale}" class="mono" fill="${p.ink}">${label}</text></g>`).join('')}</g>`;
}

function openFrame(w, h, p, margin, scale) {
  return `<path d="M${w-margin} ${margin+140*scale}V${margin}H${w*.62}" fill="none" stroke="${p.accent}" stroke-width="${Math.max(1,scale)}"/><text text-anchor="end" x="${w-margin}" y="${margin+178*scale}" class="mono" fill="${p.muted}">UNKNOWN / OPEN</text>`;
}

function serialFrame(w, h, p, margin, scale, series) {
  return `<path d="M${margin} ${margin}H${w-margin}V${h-margin}H${margin}V${margin+h*.16}" fill="none" stroke="${p.line}" stroke-opacity=".6" stroke-width="${Math.max(1,scale)}"/><rect x="${margin}" y="${margin}" width="${Math.min(280*scale,w*.28)}" height="${48*scale}" fill="${p.accent}"/><text x="${margin+18*scale}" y="${margin+32*scale}" class="mono" fill="${p.mode==='digital'?p.bg:p.ink}">01 / ${esc(String(series).toUpperCase())}</text>`;
}

function verticalGuides(format, p) {
  if (!format.verticalUi) return '';
  return `<g id="ui-overlay-guides" opacity=".45" aria-label="Platform UI exclusion guides"><rect x="0" y="0" width="${format.width}" height="${format.safe.top}" fill="#E24A4A" fill-opacity=".07"/><rect x="0" y="${format.height-format.safe.bottom}" width="${format.width}" height="${format.safe.bottom}" fill="#E24A4A" fill-opacity=".07"/><path d="M0 ${format.safe.top}H${format.width}M0 ${format.height-format.safe.bottom}H${format.width}" stroke="#E24A4A" stroke-dasharray="12 12"/><text x="${format.safe.x}" y="${format.safe.top-20}" class="mono" fill="#E24A4A">TOP UI EXCLUSION</text><text x="${format.safe.x}" y="${format.height-format.safe.bottom+36}" class="mono" fill="#E24A4A">CAPTION / CONTROLS EXCLUSION</text></g>`;
}

export async function createSvg(input, options = {}) {
  validateInput(input);
  const format = resolveFormat(input.format, input.platform);
  const { width: w, height: h, safe } = format;
  const p = paletteFor(input);
  const scale = Math.max(.45, Math.min(w / 1080, h / 1350));
  const margin = Math.max(safe.x, Math.round(Math.min(w, h) * .075));
  const rightVisual = ['system-blueprint', 'builder-evidence', 'core-engineering', 'dimensional-signal'].includes(input.visualWorld);
  const messageRatio = rightVisual ? (input.visualWorld === 'dimensional-signal' ? .56 : .48) : .72;
  const lineMax = w / h > 2.4 ? 30 : input.route === 'split-proof' ? 15 : rightVisual ? 15 : 20;
  const lines = wrap(input.hook, lineMax);
  const baseSize = Math.min(116 * scale, h * .19 / Math.max(1, lines.length * .9), w * messageRatio / Math.max(...lines.map(line=>line.length*.54),1));
  const fontSize = Math.max(34 * scale, baseSize);
  const lineHeight = fontSize * .96;
  const headlineWidth = w * messageRatio;
  const yStart = Math.max(margin + 200 * scale, h * .34 - lines.length * lineHeight * .35);
  const warm = p.mode !== 'digital';
  const logo = await logoImage(warm);
  let media = '';
  if (input.route === 'image-first' || input.visualWorld === 'documentary-builder' || input.visualWorld === 'virtual-campus') {
    const image = await authenticImage(input.visualWorld);
    media = `<image href="${image}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/><rect width="${w}" height="${h}" fill="${p.mode==='digital'?'#02050A':'#FBF9F5'}" opacity="${p.mode==='digital'?'.55':'.32'}"/><rect width="${w}" height="${h}" fill="url(#imageShade)"/>`;
  }
  const worldVisual = input.visualWorld === 'system-blueprint' ? blueprint(w,h,p,margin,scale,input.series==='ai-judgment'?'ai':'system')
    : input.visualWorld === 'builder-evidence' ? evidence(w,h,p,scale)
    : input.visualWorld === 'sahara-field' ? contours(w,h,p,scale)
    : input.visualWorld === 'core-engineering' ? blueprint(w,h,p,margin,scale,'core')
    : input.visualWorld === 'virtual-campus' ? campus(w,h,p,margin,scale)
    : input.visualWorld === 'dimensional-signal' ? `<g transform="translate(${w*.64} ${h*.28}) rotate(7)">${Array.from({length:Math.min(6,input.intensity+1)},(_,i)=>`<rect x="${-i*13*scale}" y="${i*13*scale}" width="${220*scale}" height="${220*scale}" rx="${22*scale}" fill="${i===0?p.accent:p.panel}" fill-opacity="${i===0?'.82':'.42'}" stroke="${p.accent}" stroke-opacity="${.8-i*.1}"/><text x="${110*scale-i*13*scale}" y="${135*scale+i*13*scale}" text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${75*scale}" fill="${p.ink}">1122</text>`).reverse().join('')}</g>`
    : input.visualWorld === 'field-notes' ? `<g><text x="${margin}" y="${margin+65*scale}" class="mono" fill="${p.accent}">FIELD NOTE / ${esc(input.version || 'V01')}</text><path d="M${margin} ${margin+92*scale}H${w-margin}" stroke="${p.line}" stroke-opacity=".55"/></g>`
    : '';
  const routeVisual = input.route === 'system-map' && !['system-blueprint','core-engineering'].includes(input.visualWorld) ? blueprint(w,h,p,margin,scale,input.series==='ai-judgment'?'ai':'system')
    : input.route === 'split-proof' && input.visualWorld !== 'builder-evidence' ? evidence(w,h,p,scale)
    : input.route === 'warm-editorial' && input.visualWorld !== 'sahara-field' ? contours(w,h,p,scale)
    : input.route === 'serial-frame' ? serialFrame(w,h,p,margin,scale,input.series)
    : input.route === 'text-void' ? openFrame(w,h,p,margin,scale)
    : '';
  const supportY = yStart + lines.length * lineHeight + 38 * scale;
  const identityY = h - margin - 8 * scale;
  const safeGuide = options.guides ? `<g id="safe-zone" opacity=".32"><rect x="${safe.x}" y="${safe.top}" width="${w-safe.x*2}" height="${h-safe.top-safe.bottom}" fill="none" stroke="#E24A4A" stroke-width="2" stroke-dasharray="12 12"/><text x="${safe.x+12}" y="${safe.top+28}" class="mono" fill="#E24A4A">SAFE CONTENT</text></g>${verticalGuides(format,p)}` : '';
  const metadata = { campaign: input.campaign, domain: input.domain, series: input.series, platform: format.platform, format: `${w}x${h}`, formatKey: format.key, visualWorld: input.visualWorld, composition: input.route, intensity: input.intensity, accent: input.accent, headline: input.hook, support: input.support || '', status: input.status || 'draft', createdAt: input.createdAt || today, version: input.version || 'v01', sourceMedia: media ? (input.visualWorld==='virtual-campus'?'official-live-virtual-campus':'official-live-hero-film-still') : null, syntheticPeople: false };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc"><title id="title">${esc(input.hook)}</title><desc id="desc">${esc(input.alt || `${input.hook}. ${input.support || ''}`)}</desc><metadata>${esc(JSON.stringify(metadata))}</metadata><defs><linearGradient id="imageShade" x1="0" x2="1"><stop stop-color="${p.bg}" stop-opacity=".96"/><stop offset=".68" stop-color="${p.bg}" stop-opacity=".18"/><stop offset="1" stop-color="${p.bg}" stop-opacity=".5"/></linearGradient><style>${await fontCss(false)}.sans{font-family:'Manrope',sans-serif}.mono{font-family:'DM Mono',monospace;font-size:${22*scale}px;letter-spacing:.08em}</style></defs><rect width="${w}" height="${h}" fill="${p.bg}"/>${media}${atmosphere(w,h,p,input.intensity)}${grid(w,h,p,input.intensity)}${worldVisual}${routeVisual}<g id="message"><text x="${margin}" y="${yStart}" class="sans" font-weight="800" font-size="${fontSize}" letter-spacing="-.045em" fill="${p.ink}">${lines.map((line,i)=>`<tspan x="${margin}" dy="${i===0?0:lineHeight}">${esc(line)}</tspan>`).join('')}</text>${input.support?`<text x="${margin}" y="${supportY}" class="sans" font-weight="500" font-size="${31*scale}" fill="${p.mutedStrong}">${esc(input.support)}</text>`:''}</g>${input.route==='text-void'?signalRail(w,h,p,margin,scale):''}<g id="identity"><image href="${logo}" x="${margin}" y="${identityY-55*scale}" width="${160*scale}" height="${55*scale}"/><text text-anchor="end" x="${w-margin}" y="${identityY-22*scale}" class="mono" fill="${p.muted}">1122.ACADEMY / ${esc(String(input.series).toUpperCase())}</text></g>${safeGuide}</svg>`;
  return { svg, metadata, format, headlineWidth };
}

export async function writeAsset(input, directory, options = {}) {
  const { svg, metadata, format } = await createSvg(input, options);
  const date = input.createdAt || today;
  const filename = options.filename || [input.campaign, input.domain, input.series, format.platform, `${format.width}x${format.height}`, date, input.version || 'v01'].map(slug).join('_');
  await mkdir(directory, { recursive: true });
  const svgPath = path.join(directory, `${filename}.svg`);
  const pngPath = path.join(directory, `${filename}.png`);
  const jsonPath = path.join(directory, `${filename}.json`);
  await writeFile(svgPath, `${svg}\n`);
  const renderSvg = svg.replace(await fontCss(false), await fontCss(true));
  await sharp(Buffer.from(renderSvg)).png().toFile(pngPath);
  await writeFile(jsonPath, `${JSON.stringify({ ...metadata, files: { svg: path.basename(svgPath), png: path.basename(pngPath) } }, null, 2)}\n`);
  return { svgPath, pngPath, jsonPath, metadata };
}

export function inputFromJson(value) {
  const normalized = { campaign: value.campaign || value.series || value.domain, domain: value.domain || 'master', series: value.series || 'evergreen', platform: value.platform || 'instagram', format: value.format || '1080x1350', route: value.route || value.composition || 'text-void', visualWorld: value.visualWorld || 'system-blueprint', intensity: Number(value.intensity ?? 2), hook: value.hook || value.headline, support: value.support || '', accent: value.accent || (value.domain === 'sahara' ? 'sand' : value.domain === 'core' ? 'bronze' : 'cyan'), status: value.status || 'draft', createdAt: value.createdAt || today, version: value.version || 'v01', alt: value.alt };
  return normalized;
}
