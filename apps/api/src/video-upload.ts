import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, rename, unlink } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { supportedVideoExtensions } from '@1122/media';

export const acceptedVideoMimeTypes = new Set([
  'application/octet-stream',
  'video/mp4',
  'video/quicktime',
  'video/x-m4v',
  'video/x-matroska',
  'video/webm',
]);

export interface StoredVideoUpload {
  filename: string;
  originalFilename: string;
  path: string;
  sha256: string;
  size: number;
  mimeType: string;
}

export class VideoUploadError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 413 | 415 = 400,
  ) {
    super(message);
  }
}

export function safeVideoFilename(value: string): string {
  const original = basename(value.trim());
  const extension = extname(original).toLowerCase();
  if (!supportedVideoExtensions.has(extension)) {
    throw new VideoUploadError(
      `Supported video types are ${[...supportedVideoExtensions].join(', ')}`,
      415,
    );
  }
  const stem = basename(original, extname(original))
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[._-]+|[._-]+$/gu, '')
    .slice(0, 100);
  return `${stem || 'video'}${extension}`;
}

export async function storeVideoUpload(input: {
  stream: Readable;
  inboxPath: string;
  originalFilename: string;
  mimeType: string;
  maxBytes: number;
  declaredBytes?: number;
}): Promise<StoredVideoUpload> {
  if (!acceptedVideoMimeTypes.has(input.mimeType)) {
    throw new VideoUploadError('The uploaded file must use a supported video MIME type', 415);
  }
  if (input.declaredBytes !== undefined && input.declaredBytes > input.maxBytes) {
    throw new VideoUploadError('The uploaded video exceeds the configured size limit', 413);
  }
  const originalFilename = safeVideoFilename(input.originalFilename);
  const uploadId = randomUUID();
  const filename = `${uploadId}-${originalFilename}`;
  const inboxPath = resolve(input.inboxPath);
  const stagingPath = resolve(inboxPath, `.${uploadId}.uploading`);
  const finalPath = resolve(inboxPath, filename);
  await mkdir(inboxPath, { recursive: true });

  let size = 0;
  const hash = createHash('sha256');
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > input.maxBytes) {
        callback(new VideoUploadError('The uploaded video exceeds the configured size limit', 413));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
  });

  try {
    await pipeline(
      input.stream,
      meter,
      createWriteStream(stagingPath, { flags: 'wx', mode: 0o600 }),
    );
    if (size === 0) throw new VideoUploadError('The uploaded video is empty');
    if (input.declaredBytes !== undefined && size !== input.declaredBytes) {
      throw new VideoUploadError('The uploaded size does not match the declared file size');
    }
    await rename(stagingPath, finalPath);
    await chmod(finalPath, 0o640);
    return {
      filename,
      originalFilename,
      path: finalPath,
      sha256: hash.digest('hex'),
      size,
      mimeType: input.mimeType,
    };
  } catch (error) {
    await unlink(stagingPath).catch(() => undefined);
    throw error;
  }
}
