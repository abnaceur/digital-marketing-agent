# Final QA Checklist

An asset is not approved until all critical items are yes. Fix the source, then re-export.

## Required content review gates

- [ ] Human voice score ≥ 85 using the editorial human-writing test.
- [ ] Originality score ≥ 75.
- [ ] Editorial score ≥ 85.
- [ ] Every factual claim has inspectable provenance and correct scope.
- [ ] Brand validation is complete.
- [ ] If fewer than three ideas pass, `SKIPPED_QUALITY_THRESHOLD` is recorded.

## Identity

- [ ] Official logo file is used without redraw, distortion, outline, glow, shadow, container, rotation, recolor, or gradient.
- [ ] Digital logo is at least 80 px wide; smaller placements use the icon.
- [ ] Clear space equals at least the BE OR BE line height.
- [ ] Manrope leads; DM Mono is limited to system/evidence language.
- [ ] Domain palette and color semantics are correct.

## Message and composition

- [ ] The cover earns attention; the caption explains.
- [ ] One idea is understood within two seconds.
- [ ] Hook is normally 3–12 words; support is 0–18 words.
- [ ] No duplicated caption, miniature article, generic cliché, or unnecessary CTA.
- [ ] Hierarchy, 12-column field, 8 px rhythm, safe margins, and negative space are intact.
- [ ] One visual world, one lead component, no more than two supporting components.
- [ ] One semantic accent leads and normally occupies ≤15% of the surface.
- [ ] Intensity matches the content; Level 5 is reserved for major reveals.

## Truth, technology, evidence, rights

- [ ] Visible technology is plausible and has passed domain-specific inspection.
- [ ] Evidence is real, minimal, legible, correctly labeled, and sufficient for the claim.
- [ ] Prototype, concept, simulation, or synthetic scene is labeled when confusion is possible.
- [ ] Generated people are not presented as learners/testimonials/events.
- [ ] Names, secrets, email, tokens, private repositories, and notifications are removed.
- [ ] Permissions, consent, trademarks, copyrighted material, and source licenses are resolved.
- [ ] Original media remains unmodified and its SHA-256 still matches provenance.

## Access and export

- [ ] Normal text contrast ≥4.5:1; large text/meaningful graphics ≥3:1.
- [ ] Status is not conveyed by color alone.
- [ ] Copy remains readable at phone size after platform compression.
- [ ] Important content survives native crop, grid crop, overlays, and UI controls.
- [ ] Alt text is useful; spoken content has captions; speakers are identified.
- [ ] Motion avoids flashing, respects reduced motion, and has a static interpretation.
- [ ] File uses native dimensions, correct color profile, naming convention, date, owner, version, and adjacent metadata.
- [ ] Final PNG/SVG/MP4 and working source are archived together.

## Publishing gate

- [ ] Human approval exists when required by `APPROVAL_MODE`.
- [ ] High-risk content has explicit human approval.
- [ ] `AUTO_SAFE` use also has the independent `AUTO_PUBLISH_ENABLED` switch.
- [ ] Approved variants are submitted only through `packages/postiz-client`.
- [ ] If Postiz is unavailable, status is `POSTIZ_PENDING`; retry is idempotent and the approved asset is not regenerated.
