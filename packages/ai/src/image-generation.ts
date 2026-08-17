import OpenAI from 'openai';

export interface UnderlyingImageRequest {
  visualBrief: string;
  coreIdea: string;
  orientation: 'square' | 'portrait' | 'landscape';
}

export interface GeneratedUnderlyingImage {
  data: Buffer;
  mimeType: 'image/png';
  model: string;
}

export interface UnderlyingImageGenerator {
  generate(input: UnderlyingImageRequest): Promise<GeneratedUnderlyingImage>;
}

export class OpenAIUnderlyingImageGenerator implements UnderlyingImageGenerator {
  private readonly client: OpenAI | undefined;
  private readonly model: string;

  constructor(options: { client?: OpenAI; model?: string } = {}) {
    this.client = options.client;
    this.model = options.model ?? process.env.IMAGE_MODEL ?? 'gpt-image-2';
  }

  async generate(input: UnderlyingImageRequest): Promise<GeneratedUnderlyingImage> {
    const client = this.client ?? new OpenAI();
    const response = await client.images.generate({
      model: this.model,
      prompt: [
        'Create the underlying visual for a thoughtful education and technology editorial image.',
        input.visualBrief,
        `Core idea: ${input.coreIdea}`,
        'Do not include any text, letters, numbers, captions, logos, trademarks, UI labels, or watermarks.',
        'Leave usable negative space for deterministic typography and a real logo to be added later.',
      ].join('\n'),
      size: generationSize(input.orientation),
      quality: 'high',
      output_format: 'png',
      background: 'opaque',
      n: 1,
    });
    const encoded = response.data?.[0]?.b64_json;
    if (!encoded) throw new Error('OpenAI image generation returned no image bytes');
    return { data: Buffer.from(encoded, 'base64'), mimeType: 'image/png', model: this.model };
  }
}

function generationSize(orientation: UnderlyingImageRequest['orientation']) {
  if (orientation === 'portrait') return '1024x1536' as const;
  if (orientation === 'landscape') return '1536x1024' as const;
  return '1024x1024' as const;
}
