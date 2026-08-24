import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import type { BrandTemplate, ValidBrandConfig } from './brand-config.js';

export interface BrandedImageInput {
  underlyingImage: Buffer;
  template: BrandTemplate;
  brand: ValidBrandConfig;
  headline: string;
  body?: string;
}

export async function composeBrandedImage(input: BrandedImageInput): Promise<Buffer> {
  const logo = await sharp(await readFile(input.brand.logoPath))
    .resize({ width: input.template.logo.width, withoutEnlargement: true })
    .png()
    .toBuffer();
  const overlay = Buffer.from(buildTextOverlay(input), 'utf8');
  const logoMetadata = await sharp(logo).metadata();
  const logoWidth = logoMetadata.width ?? input.template.logo.width;
  const logoHeight = logoMetadata.height ?? input.template.logo.width;
  const output = await sharp(input.underlyingImage)
    .resize(input.template.width, input.template.height, { fit: 'cover', position: 'attention' })
    .composite([
      { input: overlay, left: 0, top: 0 },
      {
        input: logo,
        left: input.template.width - input.template.logo.margin - logoWidth,
        top: input.template.height - input.template.logo.margin - logoHeight,
      },
    ])
    .png()
    .toBuffer();
  const metadata = await sharp(output).metadata();
  if (metadata.width !== input.template.width || metadata.height !== input.template.height) {
    throw new Error(`Branded image dimensions do not match template ${input.template.id}`);
  }
  return output;
}

function buildTextOverlay(input: BrandedImageInput): string {
  const { template, brand } = input;
  const headlineFont = fontFamilyStack(brand.typography.families.primary);
  const bodyFont = fontFamilyStack(brand.typography.families.primary);
  const headlineLines = wrapText(
    input.headline,
    Math.max(12, Math.floor(template.textArea.width / (brand.typography.scale.headline * 0.58))),
  );
  const bodyLines = input.body
    ? wrapText(
        input.body,
        Math.max(18, Math.floor(template.textArea.width / (brand.typography.scale.body * 0.55))),
      )
    : [];
  const panelHeight = Math.min(
    template.textArea.height,
    64 +
      headlineLines.length * brand.typography.scale.headline * 1.15 +
      (bodyLines.length ? 36 + bodyLines.length * brand.typography.scale.body * 1.25 : 0),
  );
  const headline = tspans(
    headlineLines,
    template.textArea.x + 32,
    template.textArea.y + 48 + brand.typography.scale.headline,
    brand.typography.scale.headline * 1.15,
  );
  const bodyStart =
    template.textArea.y + 48 + headlineLines.length * brand.typography.scale.headline * 1.15 + 36;
  const body = tspans(
    bodyLines,
    template.textArea.x + 32,
    bodyStart,
    brand.typography.scale.body * 1.25,
  );
  return `<svg width="${template.width}" height="${template.height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="${template.textArea.x}" y="${template.textArea.y}" width="${template.textArea.width}" height="${panelHeight}" rx="12" fill="${brand.colors.background}" fill-opacity="0.88"/>
  <rect x="${template.textArea.x}" y="${template.textArea.y}" width="12" height="${panelHeight}" fill="${brand.colors.accent}"/>
  <text font-family="${escapeXml(headlineFont)}" font-size="${brand.typography.scale.headline}" font-weight="700" fill="${brand.colors.foreground}">${headline}</text>
  <text font-family="${escapeXml(bodyFont)}" font-size="${brand.typography.scale.body}" font-weight="400" fill="${brand.colors.foreground}">${body}</text>
</svg>`;
}

function fontFamilyStack(preferred: string): string {
  return [preferred, 'Noto Sans', 'DejaVu Sans', 'sans-serif'].filter(Boolean).join(', ');
}

function wrapText(value: string, maximumCharacters: number): string[] {
  const words = value.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length > maximumCharacters) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 8);
}

function tspans(lines: string[], x: number, firstY: number, lineHeight: number): string {
  return lines
    .map(
      (line, index) =>
        `<tspan x="${x}" y="${Math.round(firstY + index * lineHeight)}">${escapeXml(line)}</tspan>`,
    )
    .join('');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
