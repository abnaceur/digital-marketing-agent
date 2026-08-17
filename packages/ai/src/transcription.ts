import { createReadStream } from 'node:fs';
import OpenAI from 'openai';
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

export interface VideoTranscriber {
  transcribe(audioPath: string): Promise<TimestampedTranscript>;
}

export interface OpenAITranscriberOptions {
  client?: OpenAI;
  model?: string;
}

export class OpenAITranscriber implements VideoTranscriber {
  private readonly client: OpenAI | undefined;
  private readonly model: string;

  constructor(options: OpenAITranscriberOptions = {}) {
    this.client = options.client;
    this.model = options.model ?? process.env.TRANSCRIPTION_MODEL ?? 'gpt-4o-transcribe-diarize';
  }

  async transcribe(audioPath: string): Promise<TimestampedTranscript> {
    const client = this.client ?? new OpenAI();
    if (this.model === 'gpt-4o-transcribe-diarize') {
      const response = await client.audio.transcriptions.create({
        file: createReadStream(audioPath),
        model: this.model,
        response_format: 'diarized_json',
        chunking_strategy: 'auto',
      });
      return normalizeTranscript(response);
    }
    if (this.model === 'whisper-1') {
      const response = await client.audio.transcriptions.create({
        file: createReadStream(audioPath),
        model: this.model,
        response_format: 'verbose_json',
        timestamp_granularities: ['segment'],
      });
      return normalizeTranscript(response);
    }
    throw new Error(
      `TRANSCRIPTION_MODEL=${this.model} cannot provide required segment timestamps. Use gpt-4o-transcribe-diarize or whisper-1.`,
    );
  }
}

function normalizeTranscript(value: unknown): TimestampedTranscript {
  const response = value as {
    language?: string;
    text?: string;
    segments?: Array<{ start?: number; end?: number; text?: string; speaker?: string }>;
  };
  const segments = (response.segments ?? []).flatMap((segment) => {
    if (
      typeof segment.start !== 'number' ||
      typeof segment.end !== 'number' ||
      !segment.text?.trim()
    ) {
      return [];
    }
    return [
      {
        start: segment.start,
        end: segment.end,
        text: segment.text.trim(),
        ...(segment.speaker ? { speaker: segment.speaker } : {}),
      },
    ];
  });
  if (segments.length === 0) throw new Error('Transcription returned no timestamped segments');
  return {
    language: response.language ?? 'unknown',
    text: response.text?.trim() ?? segments.map((segment) => segment.text).join(' '),
    segments,
  };
}
