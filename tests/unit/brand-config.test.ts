import { describe, expect, it } from 'vitest';
import {
  loadAndValidateBrandConfig,
  requiredTemplateIds,
  validateBrandConfig,
} from '../../packages/media/src/brand-config.js';

const templates = requiredTemplateIds.map((id) => ({
  id,
  width: 1080,
  height: 1080,
  safeArea: { top: 80, right: 80, bottom: 80, left: 80 },
  logo: { anchor: 'bottom-right', width: 160, margin: 64 },
  textArea: { x: 96, y: 96, width: 800, height: 700 },
  typography: { headline: 'headline', body: 'body' },
}));

describe('brand configuration', () => {
  it('uses the canonical logo when BRAND_LOGO_PATH is blank', async () => {
    const previous = process.env.BRAND_LOGO_PATH;
    process.env.BRAND_LOGO_PATH = '';
    try {
      await expect(loadAndValidateBrandConfig()).resolves.toMatchObject({ ready: true });
    } finally {
      if (previous === undefined) delete process.env.BRAND_LOGO_PATH;
      else process.env.BRAND_LOGO_PATH = previous;
    }
  });

  it('accepts only explicit official values, a real logo, and every required template', () => {
    const result = validateBrandConfig({
      colors: {
        configured: true,
        colors: { background: '#001122', foreground: '#FFFFFF', accent: '#AA5500' },
      },
      typography: {
        configured: true,
        families: { primary: '1122 Official Sans' },
        scale: { headline: 72, body: 36 },
      },
      logoPath: '/brand/official.png',
      logoExists: true,
      templates,
    });
    expect(result.ready).toBe(true);
    if (result.ready) expect(result.config.templates).toHaveLength(7);
  });

  it('blocks export instead of inventing missing brand values', () => {
    const result = validateBrandConfig({
      colors: { configured: false, colors: {} },
      typography: { configured: false, families: {}, scale: {} },
      logoPath: '/brand/missing.png',
      logoExists: false,
      templates,
    });
    expect(result.ready).toBe(false);
    if (!result.ready) {
      expect(result.issues).toEqual(
        expect.arrayContaining([
          'brand/colors.json is not configured',
          'brand/typography.json is not configured',
          'official logo is missing: /brand/missing.png',
        ]),
      );
    }
  });

  it('requires all platform templates', () => {
    const result = validateBrandConfig({
      colors: {
        configured: true,
        colors: { background: '#001122', foreground: '#FFFFFF', accent: '#AA5500' },
      },
      typography: {
        configured: true,
        families: { primary: 'Official Sans' },
        scale: { headline: 72, body: 36 },
      },
      logoPath: '/brand/official.png',
      logoExists: true,
      templates: templates.slice(0, 2),
    });
    expect(result.ready).toBe(false);
    if (!result.ready)
      expect(result.issues).toContain('brand template is missing or invalid: linkedin');
  });
});
