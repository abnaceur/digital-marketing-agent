---
name: video-analysis
description: Analyze complete registered source videos and timestamped transcripts to understand meaning and identify faithful clip opportunities. Use after safe ingestion and transcription, or when evaluating a source for Shorts, long-form YouTube value, hooks, explanations, or campaign relevance.
---

# Video analysis

1. Require a registered source, FFprobe metadata, checksum, transcript, and sidecar if present.
2. Understand the complete video before selecting clips. Extract summary, topics, speaker, arguments, questions, explanations, emotional moments, hooks, 1122 relevance, campaign relevance, and long-form value.
3. Select natural boundaries that contain one complete, independent idea and preserve speaker intent.
4. Score candidates with `scoreClip` in `packages/shared`: hook 20%, independence 20%, clarity 15%, education 15%, 1122 relevance 15%, originality 10%, audiovisual quality 5%.
5. Require 75 by default. Target 20–60 seconds without cutting meaning merely to fit.
6. Record source ID, start/end milliseconds, transcript, hook, component scores, exclusions, and rationale.
