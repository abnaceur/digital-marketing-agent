import { z } from 'zod';

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string | undefined;
}

export interface TimestampedTranscript {
  language: string;
  text: string;
  segments: TranscriptSegment[];
}

export const timestampedTranscriptSchema = z.object({
  language: z.string().min(1),
  text: z.string(),
  segments: z
    .array(
      z.object({
        start: z.number().min(0),
        end: z.number().positive(),
        text: z.string().min(1),
        speaker: z.string().min(1).optional(),
      }),
    )
    .min(1),
});

export function normalizeTimestampedTranscript(value: unknown): TimestampedTranscript {
  const transcript = timestampedTranscriptSchema.parse(value);
  const segments = transcript.segments.map((segment) => ({
    ...segment,
    text: segment.text.trim(),
  }));
  for (const segment of segments) {
    if (segment.end <= segment.start) {
      throw new Error('Transcript segment end time must be after its start time');
    }
  }
  for (let index = 1; index < segments.length; index += 1) {
    if ((segments[index]?.start ?? 0) < (segments[index - 1]?.start ?? 0)) {
      throw new Error('Transcript segments must be ordered by start time');
    }
  }
  return {
    language: transcript.language.trim(),
    text: transcript.text.trim() || segments.map((segment) => segment.text).join(' '),
    segments,
  };
}
