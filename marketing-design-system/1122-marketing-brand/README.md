# 1122 Marketing Production Asset Kit

This repository implements the 1122 Marketing Design System v3.0 as reusable assets, native templates, and a deterministic generator. The source of truth is `../1122_Marketing_Design_System_v3.0.pdf`. The live website supplies the official logo, icon, fonts, and the small set of authentic media preserved here with SHA-256 provenance.

The operating idea is simple: **a cover earns attention; the caption explains.** Every asset should make some part of the builder standard visible—agency, judgment, uncertainty, work, testing, evidence, ownership, or peer defense.

## Start here

1. Read [BRAND_SYSTEM.md](./BRAND_SYSTEM.md), [DESIGN_RULES.md](./DESIGN_RULES.md), and [CONTENT_SYSTEM.md](./CONTENT_SYSTEM.md).
2. Choose the domain, native platform format, one composition route, one visual world, one intensity, and one semantic accent.
3. Start from `templates/`, or copy `scripts/fixtures/example.json` and run the generator.
4. Keep the hook to 3–12 words (2–7 on YouTube), support to 0–18 words, one idea, and normally no cover CTA.
5. Replace any media reference only with rights-cleared, technically plausible media. Never modify an original source file.
6. Run `npm run qa`, inspect the actual platform crop at phone size, and complete [QA_CHECKLIST.md](./QA_CHECKLIST.md).
7. Only approved content is eligible for idempotent submission through `packages/postiz-client`. This kit does not implement social publishing.

## Generate an asset

```bash
npm install
npm run assets:fetch
npm run build
npm run generate -- --input scripts/fixtures/example.json --output exports
npm run qa
```

Structured input:

```json
{
  "campaign": "apply",
  "domain": "apply",
  "series": "builder-question",
  "platform": "instagram",
  "format": "1080x1350",
  "route": "text-void",
  "visualWorld": "system-blueprint",
  "intensity": 2,
  "hook": "YOU DON'T START WITH A CV.",
  "support": "Selection starts with what you do.",
  "accent": "cyan",
  "status": "draft",
  "version": "v01"
}
```

The generator writes SVG, PNG, and adjacent JSON. SVG text remains editable and uses the packaged Manrope and DM Mono files. PNG is rendered from the same source.

## Fast routing example

“Create an Instagram cover about failure and iteration” routes to:

| Decision | Default |
|---|---|
| Domain | Master / builder mindset |
| Visual world | System Blueprint or Builder Evidence |
| Composition | Text / Void or Split / Proof |
| Intensity | 2–3 |
| Accent | Cyan (system intelligence) |
| Canvas | 1080 × 1350 |
| Logo | Official white artwork |
| CTA | Omitted |
| Evidence | Required only if the cover makes a factual result claim |

## What is generated

- Official logo variants and immutable source hashes
- JSON, CSS, SCSS, and TypeScript tokens
- Twelve Figma-compatible SVG grammar components
- Native Instagram, LinkedIn, X, YouTube, vertical video, OG, email, and presentation templates
- Six composition route masters, six domain masters, and eight visual-world examples
- Twenty approved benchmark covers and fifteen annotated rejected patterns
- Campaign sequence data, prompt libraries, photography direction, and QA automation

Do not reinterpret logo artwork, core colors, font families, or brand objectives. Proposed changes require brand-owner approval.
