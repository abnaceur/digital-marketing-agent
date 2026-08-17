import sharp from 'sharp';

export const supportedImageExtensions = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.tif',
  '.tiff',
]);

export interface ImageMetadata {
  width: number;
  height: number;
  format: string;
  mimeType: string;
  hasAlpha: boolean;
  orientation?: number;
}

const mimeTypes: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  tiff: 'image/tiff',
};

export async function inspectImage(path: string): Promise<ImageMetadata> {
  const metadata = await sharp(path, { failOn: 'error' }).metadata();
  if (!metadata.width || !metadata.height || !metadata.format) {
    throw new Error(`Image metadata is incomplete: ${path}`);
  }
  const mimeType = mimeTypes[metadata.format];
  if (!mimeType) throw new Error(`Unsupported image content format: ${metadata.format}`);
  return {
    width: metadata.width,
    height: metadata.height,
    format: metadata.format,
    mimeType,
    hasAlpha: metadata.hasAlpha ?? false,
    ...(metadata.orientation === undefined ? {} : { orientation: metadata.orientation }),
  };
}
