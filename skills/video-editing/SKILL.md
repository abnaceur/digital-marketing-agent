---
name: video-editing
description: Render approved video clips and long-form derivatives safely with FFmpeg, subtitles, aspect-ratio adaptation, audio normalization, and official brand overlays. Use only after clip selection or when producing platform-ready derivatives from immutable registered sources.
---

# Video editing

1. Record and verify the original SHA-256 before work. Never modify, move, overwrite, or delete the original.
2. Use `renderVerticalShort` or explicit FFmpeg arguments without shell interpolation.
3. Preserve the approved start/end and speaker meaning. Do not assemble unrelated cuts or rewrite misleading subtitles.
4. Generate master, vertical derivative, SRT, and metadata under `generated/videos/<source-id>/short-NNN/`.
5. Apply official logos only from `brand/logos/`; never synthesize them. Block branding if required assets are absent.
6. Normalize audio, preserve intelligibility, export MP4, and validate the derivative with FFprobe.
7. Verify the original checksum after rendering and store lineage.
