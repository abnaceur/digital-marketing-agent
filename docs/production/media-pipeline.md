# Media pipeline

The incoming directory is `/opt/1122/marketing/media/incoming`. Stable-file detection records SHA-256, original name, ingestion time, and state before processing. Originals are immutable; derivatives go to processing/generated/published/archive areas and retain lineage. Duplicate hashes are not processed again.

FFmpeg/FFprobe provide video inspection, clipping, captions, and rendering. Long-form output includes title/description and thumbnail instructions. Short-form output selects scored segments, optionally captions them, and prepares platform copy. Concurrency is one on KVM 2. Verify the original SHA-256 after every derivative job.
