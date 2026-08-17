import { readFile } from 'node:fs/promises';

export interface VideoSidecar {
  purpose?: string;
  priority?: string;
  platforms: string[];
  importantSection?: string;
  doNotUse: string[];
  callToAction?: string;
  raw: string;
}

const fields: Record<string, keyof Omit<VideoSidecar, 'platforms' | 'doNotUse' | 'raw'>> = {
  purpose: 'purpose',
  priority: 'priority',
  'important section': 'importantSection',
  cta: 'callToAction',
};

export function parseVideoSidecar(raw: string): VideoSidecar {
  const result: VideoSidecar = { platforms: [], doNotUse: [], raw };
  let current: string | undefined;
  for (const line of raw.split(/\r?\n/)) {
    const heading = line.match(/^([A-Za-z][A-Za-z ]*):\s*(.*)$/);
    if (heading) {
      const headingName = heading[1]?.trim().toLowerCase();
      if (!headingName) continue;
      current = headingName;
      const inline = heading[2]?.trim();
      if (inline) applyLine(result, headingName, inline);
      continue;
    }
    const value = line.replace(/^[-*]\s*/, '').trim();
    if (current && value) applyLine(result, current, value);
  }
  return result;
}

function applyLine(result: VideoSidecar, heading: string, value: string): void {
  if (heading === 'platforms') result.platforms.push(value.toUpperCase());
  else if (heading === 'do not use') result.doNotUse.push(value);
  else {
    const key = fields[heading];
    if (key) result[key] = value;
  }
}

export async function readVideoSidecar(path: string): Promise<VideoSidecar | undefined> {
  try {
    return parseVideoSidecar(await readFile(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
