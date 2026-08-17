import { processPendingVideoAnalysis } from './video-analysis.js';
import { scanAndIngestVideoInbox } from './video-inbox.js';
import { processPendingVideoRenders } from './video-rendering.js';
import { processPendingLongForm } from './video-long-form.js';
import { processPendingTranscriptions } from './video-transcription.js';

const interval = Number(process.env.VIDEO_STABLE_INTERVAL_MS ?? 30_000);

async function tick(): Promise<void> {
  try {
    const ingestion = await scanAndIngestVideoInbox();
    if (ingestion.observed)
      console.info(JSON.stringify({ event: 'video_scan_completed', ...ingestion }));
    const transcription = await processPendingTranscriptions();
    if (transcription.considered)
      console.info(JSON.stringify({ event: 'video_transcription_completed', ...transcription }));
    const analysis = await processPendingVideoAnalysis();
    if (analysis.considered)
      console.info(JSON.stringify({ event: 'video_analysis_completed', ...analysis }));
    const rendering = await processPendingVideoRenders();
    if (rendering.considered)
      console.info(JSON.stringify({ event: 'video_rendering_completed', ...rendering }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'video_worker_failed', error: String(error) }));
  }
  const longForm = await processPendingLongForm();
  if (longForm.considered)
    console.info(JSON.stringify({ event: 'video_long_form_completed', ...longForm }));
}

void tick();
setInterval(() => void tick(), Math.max(1_000, interval));
