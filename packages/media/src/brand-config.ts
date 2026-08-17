import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const requiredTemplateIds = [
  'instagram-square',
  'instagram-portrait',
  'instagram-story',
  'linkedin',
  'x',
  'youtube-thumbnail',
  'short-cover',
] as const;

export interface BrandTemplate {
  id: string;
  width: number;
  height: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  logo: { anchor: 'bottom-right'; width: number; margin: number };
  textArea: { x: number; y: number; width: number; height: number };
  typography: { headline: string; body: string };
}

export interface ValidBrandConfig {
  colors: { background: string; foreground: string; accent: string };
  typography: {
    families: { primary: string };
    scale: { headline: number; body: number };
  };
  logoPath: string;
  templates: Map<string, BrandTemplate>;
}

export type BrandValidationResult =
  { ready: true; config: ValidBrandConfig; issues: [] } | { ready: false; issues: string[] };

export async function loadAndValidateBrandConfig(
  root = process.cwd(),
): Promise<BrandValidationResult> {
  const colors = JSON.parse(await readFile(resolve(root, 'brand/colors.json'), 'utf8')) as unknown;
  const typography = JSON.parse(
    await readFile(resolve(root, 'brand/typography.json'), 'utf8'),
  ) as unknown;
  const configuredLogoPath = process.env.BRAND_LOGO_PATH?.trim();
  const logoPath = resolve(configuredLogoPath || resolve(root, 'brand/logos/primary.png'));
  const templates = await Promise.all(
    requiredTemplateIds.map(
      async (id) =>
        JSON.parse(
          await readFile(resolve(root, 'brand/templates', `${id}.json`), 'utf8'),
        ) as unknown,
    ),
  );
  let logoExists = true;
  try {
    await access(logoPath);
  } catch {
    logoExists = false;
  }
  return validateBrandConfig({ colors, typography, logoPath, logoExists, templates });
}

export function validateBrandConfig(input: {
  colors: unknown;
  typography: unknown;
  logoPath: string;
  logoExists: boolean;
  templates: unknown[];
}): BrandValidationResult {
  const issues: string[] = [];
  const colors = object(input.colors);
  const colorValues = object(colors.colors);
  if (colors.configured !== true) issues.push('brand/colors.json is not configured');
  for (const key of ['background', 'foreground', 'accent'] as const) {
    if (typeof colorValues[key] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(colorValues[key])) {
      issues.push(`brand color ${key} must be an exact 6-digit hex value`);
    }
  }
  const typography = object(input.typography);
  const families = object(typography.families);
  const scale = object(typography.scale);
  if (typography.configured !== true) issues.push('brand/typography.json is not configured');
  if (typeof families.primary !== 'string' || !families.primary.trim()) {
    issues.push('brand typography primary family is required');
  }
  for (const key of ['headline', 'body'] as const) {
    if (typeof scale[key] !== 'number' || scale[key] <= 0) {
      issues.push(`brand typography scale ${key} must be positive`);
    }
  }
  if (!input.logoExists) issues.push(`official logo is missing: ${input.logoPath}`);
  const templates = new Map<string, BrandTemplate>();
  for (const value of input.templates) {
    const parsed = parseTemplate(value);
    if (typeof parsed === 'string') issues.push(parsed);
    else templates.set(parsed.id, parsed);
  }
  for (const id of requiredTemplateIds) {
    if (!templates.has(id)) issues.push(`brand template is missing or invalid: ${id}`);
  }
  if (issues.length) return { ready: false, issues: [...new Set(issues)] };
  return {
    ready: true,
    issues: [],
    config: {
      colors: {
        background: colorValues.background as string,
        foreground: colorValues.foreground as string,
        accent: colorValues.accent as string,
      },
      typography: {
        families: { primary: families.primary as string },
        scale: { headline: scale.headline as number, body: scale.body as number },
      },
      logoPath: input.logoPath,
      templates,
    },
  };
}

function parseTemplate(value: unknown): BrandTemplate | string {
  const item = object(value);
  const safeArea = object(item.safeArea);
  const logo = object(item.logo);
  const textArea = object(item.textArea);
  const typography = object(item.typography);
  if (typeof item.id !== 'string') return 'brand template id is required';
  if (!positive(item.width) || !positive(item.height)) {
    return `brand template dimensions are invalid: ${item.id}`;
  }
  if (!['top', 'right', 'bottom', 'left'].every((key) => nonnegative(safeArea[key]))) {
    return `brand template safe area is invalid: ${item.id}`;
  }
  if (logo.anchor !== 'bottom-right' || !positive(logo.width) || !nonnegative(logo.margin)) {
    return `brand template logo placement is invalid: ${item.id}`;
  }
  if (!['x', 'y', 'width', 'height'].every((key) => nonnegative(textArea[key]))) {
    return `brand template text area is invalid: ${item.id}`;
  }
  if (typeof typography.headline !== 'string' || typeof typography.body !== 'string') {
    return `brand template typography is invalid: ${item.id}`;
  }
  return value as BrandTemplate;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
