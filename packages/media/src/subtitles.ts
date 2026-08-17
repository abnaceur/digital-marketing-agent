export interface SubtitleSegment {
  start: number;
  end: number;
  text: string;
}

export function buildClipSrt(
  segments: SubtitleSegment[],
  clipStartMs: number,
  clipEndMs: number,
): string {
  if (clipEndMs <= clipStartMs) throw new Error('Clip end must be after clip start');
  const lines = segments.flatMap((segment) => {
    const startMs = Math.max(clipStartMs, Math.round(segment.start * 1_000));
    const endMs = Math.min(clipEndMs, Math.round(segment.end * 1_000));
    if (endMs <= startMs || !segment.text.trim()) return [];
    return [
      {
        startMs: startMs - clipStartMs,
        endMs: endMs - clipStartMs,
        text: segment.text.trim(),
      },
    ];
  });
  return `${lines
    .map(
      (segment, index) =>
        `${index + 1}\n${formatSrtTimestamp(segment.startMs)} --> ${formatSrtTimestamp(segment.endMs)}\n${segment.text}`,
    )
    .join('\n\n')}\n`;
}

export function formatSrtTimestamp(milliseconds: number): string {
  const safe = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1_000);
  const fraction = safe % 1_000;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
    .concat(',', String(fraction).padStart(3, '0'));
}
