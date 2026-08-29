import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { prisma } from '../packages/database/src/index.js';
import { scoreVisualDiversity } from '../packages/media/src/index.js';

type Post = { id: string; date: string; platform: 'INSTAGRAM' | 'X'; theme: string; headline: string };
type Base = { stage: string; concept: string; story: string; environment: string; emotion: string; objects: string[] };

const campaign = JSON.parse(await readFile(resolve('campaigns/1122-launch-2026.json'), 'utf8')) as { id: string; posts: Post[] };
const base: Record<string, Base> = {
  '2026-08-28': { stage: 'CURIOSITY', concept: 'A learner begins from a deliberately sparse brief instead of waiting for a teacher.', story: 'The first useful move is exploration: terminal, documentation, notes, then a decision.', environment: 'modest home software workspace', emotion: 'quiet agency and curiosity', objects: ['laptop', 'terminal', 'project folder', 'minimal task sheet', 'documentation', 'notebook'] },
  '2026-08-29': { stage: 'CURIOSITY', concept: 'A builder treats abundant AI output as material that still requires questions, evidence and judgment.', story: 'Generated output is compared with documentation and a running test before it is accepted or rejected.', environment: 'small mixed research and software desk', emotion: 'skeptical concentration', objects: ['laptop', 'AI assistant pane without legible text', 'documentation', 'test output', 'notebook'] },
  '2026-08-30': { stage: 'CURIOSITY', concept: 'Different media share one standard: turn an idea into something that works.', story: 'Software is central while systems diagrams and a restrained electronics test broaden the meaning of building.', environment: 'non-corporate multidisciplinary project studio', emotion: 'focused momentum', objects: ['code editor', 'terminal', 'architecture sketch', 'small electronics prototype', 'test notes'] },
  '2026-08-31': { stage: 'CURIOSITY', concept: 'A learner chooses a starting point among incomplete requirements and several defensible paths.', story: 'Ambiguity becomes a decision problem, not a panic scene.', environment: 'quiet research desk with adjacent whiteboard', emotion: 'deliberate uncertainty', objects: ['blank notebook', 'incomplete requirements', 'documentation', 'terminal', 'branching whiteboard sketch'] },
  '2026-09-01': { stage: 'CURIOSITY', concept: 'Independent work has already begun before permission or supervision arrives.', story: 'A running service, rough notes and an unfinished product show action preceding confidence.', environment: 'early-morning apartment workspace', emotion: 'self-directed resolve', objects: ['terminal', 'local service', 'rough notes', 'unfinished interface prototype', 'water bottle'] },
  '2026-09-02': { stage: 'CURIOSITY', concept: 'A sparse working environment hints at Sahara through constraints rather than desert spectacle.', story: 'Limited resources force the learner to find a route through a real technical problem.', environment: 'dark minimal software room with one task light', emotion: 'contained tension and resourcefulness', objects: ['terminal', 'notebook', 'timer', 'water bottle', 'minimal task sheet'] },
  '2026-09-03': { stage: 'REVEAL', concept: 'An environment supports simultaneous software building, discussion, systems thinking, testing and peer review.', story: 'Nobody faces a lecturer; every person is making, questioning or validating something.', environment: 'authentic-looking shared builder studio', emotion: 'serious collective energy', objects: ['laptops', 'terminals', 'architecture whiteboard', 'test station', 'small prototype', 'review notes'] },
  '2026-09-04': { stage: 'REVEAL', concept: 'The journey starts with a focused person choosing to enter the application experience.', story: 'A simple home setup and restrained 1122 screen treatment make the decision feel accessible and real.', environment: 'simple home or library workspace', emotion: 'commitment and concentration', objects: ['laptop', 'keyboard', 'subtle application screen', 'notebook'] },
  '2026-09-05': { stage: 'REVEAL', concept: 'A learner investigates an unfamiliar technical problem using research and experiments.', story: 'Questions, diagrams and failed assumptions accumulate because understanding is needed to continue.', environment: 'compact software research workstation', emotion: 'active curiosity', objects: ['documentation', 'terminal', 'source code', 'browser research', 'question notebook'] },
  '2026-09-06': { stage: 'REVEAL', concept: 'A solution changes after tests and feedback disagree with the original architecture.', story: 'Failure is visible, but the visual emphasis is the revised decision being implemented.', environment: 'software testing desk with paper architecture beside it', emotion: 'responsive persistence', objects: ['failing test panel', 'revised architecture sketch', 'code editor', 'feedback notes'] },
  '2026-09-07': { stage: 'REVEAL', concept: 'Sahara is represented as stripped-down software problem solving under time and resource constraints.', story: 'The learner owns the shell, C files, notebook and next decision; no desert adventure imagery is needed.', environment: 'sparse dark coding room', emotion: 'pressure with composure', objects: ['terminal', 'shell', 'C source files', 'notebook', 'timer'] },
  '2026-09-08': { stage: 'REVEAL', concept: 'One workspace contains visible evidence of attempt, failure, research, modification and testing.', story: 'The loop is reconstructed from real work artifacts rather than explanatory arrows.', environment: 'lived-in project desk over one long session', emotion: 'earned progress', objects: ['crossed-out note', 'error log', 'documentation', 'updated code', 'passing test'] },
  '2026-09-09': { stage: 'REVEAL', concept: 'After the sparse entry experience, builders work on larger systems individually and together.', story: 'A project board and architecture link independent tasks into one consequential system.', environment: 'larger collaborative builder environment', emotion: 'expansion and responsibility', objects: ['project board', 'software architecture', 'laptops', 'review area', 'integration test display'] },
  '2026-09-10': { stage: 'CONVERSION', concept: 'Different working behaviors appear without demographic targeting or posed diversity.', story: 'Debugging, research, sketching and testing show willingness to engage with difficulty.', environment: 'shared project room with distinct work zones', emotion: 'serious inclusion through action', objects: ['debug terminal', 'documentation', 'system sketch', 'test fixture'] },
  '2026-09-11': { stage: 'CONVERSION', concept: 'A learner chooses the active side of a workspace: running project and errors over paused instruction.', story: 'The contrast is environmental and believable, not a cheesy split-screen graphic.', environment: 'single desk transitioning from tutorial to project work', emotion: 'honest self-selection', objects: ['paused tutorial', 'passive notes', 'terminal', 'running project', 'test errors'] },
  '2026-09-12': { stage: 'CONVERSION', concept: 'A cohort is a network of builders doing different work beside one another.', story: 'Parallel software, review, systems and restrained hardware tasks form a shared environment, not a classroom.', environment: 'shared tables in an informal builder studio', emotion: 'belonging through work', objects: ['individual laptops', 'whiteboard', 'code review', 'small hardware corner', 'discussion notes'] },
  '2026-09-13': { stage: 'CONVERSION', concept: 'An open builder prompt becomes the first concrete artifact of an answer.', story: 'The workspace moves from question to diagram, terminal, code and an early prototype.', environment: 'simple project desk with generous empty working area', emotion: 'possibility becoming action', objects: ['prompt sheet', 'diagram', 'terminal', 'source code', 'early prototype'] },
  '2026-09-14': { stage: 'CONVERSION', concept: 'A candidate confronts a real problem alone without performing for an interview panel.', story: 'What matters is the sequence of moves made when the answer is not known.', environment: 'quiet assessment-like project room', emotion: 'reflective courage', objects: ['unfinished task', 'terminal', 'notebook', 'clock'] },
  '2026-09-15': { stage: 'CONVERSION', concept: 'A prepared but empty builder environment creates restrained anticipation.', story: 'Ready workstations and project materials imply that participation is about to begin.', environment: 'empty multi-medium builder studio before opening', emotion: 'quiet anticipation', objects: ['monitors', 'workstations', 'notebooks', 'project materials', 'chairs', 'subtle official logo placement area'] },
  '2026-09-16': { stage: 'CONVERSION', concept: 'A learner reaches the precise threshold where observation ends and building begins.', story: 'Camera behind the learner; the hand is about to touch the keyboard in front of a minimal task and timer.', environment: 'focused entry workstation inside a dark builder space', emotion: 'decisive commitment', objects: ['workstation', 'terminal', 'minimal task', 'timer', 'keyboard'] },
};

// One primary medium per campaign idea. Platform variants recompose the same
// idea; they must not manufacture diversity by relabelling an X crop.
const mediumByDate: Record<string, string> = {
  '2026-08-28': 'Software',
  '2026-08-29': 'AI as a Tool',
  '2026-08-30': 'Physical Building',
  '2026-08-31': 'Research',
  '2026-09-01': 'Software',
  '2026-09-02': 'Symbolic Environment',
  '2026-09-03': 'Systems Thinking',
  '2026-09-04': 'Building the Self',
  '2026-09-05': 'Research',
  '2026-09-06': 'Project Defense',
  '2026-09-07': 'Software',
  '2026-09-08': 'Project Defense',
  '2026-09-09': 'Systems Thinking',
  '2026-09-10': 'Peer Learning',
  '2026-09-11': 'Software',
  '2026-09-12': 'Peer Learning',
  '2026-09-13': 'Physical Building',
  '2026-09-14': 'Software',
  '2026-09-15': 'Symbolic Environment',
  '2026-09-16': 'Building the Self',
};
const cameras = ['over-shoulder portrait','top-down evidence view','side-profile medium shot','wide observational frame','close hands-and-screen detail','rear three-quarter view','low seated eye level','doorway frame','high corner documentary angle','screen-reflection detail','long-lens candid frame','desk-level foreground frame','symmetrical empty-room frame'];
const directions = campaign.posts.map((post, index) => {
  const item = base[post.date]!;
  const siblingIndex = campaign.posts.filter((candidate) => candidate.date === post.date).findIndex((candidate) => candidate.id === post.id);
  const medium = mediumByDate[post.date]!;
  // The 2026-08-28 contact-sheet review found that every current underlay is
  // dominated by machinery, fabrication, literal desert imagery, or generic
  // workshop scenes. None supports its new post-specific direction closely
  // enough to retain without misleading the reviewer.
  const decision = 'REPLACE';
  const platformShape = post.platform === 'INSTAGRAM' ? '4:5 portrait, subject inside central safe region, vertical depth and restrained title area' : '16:9 landscape, scene recomposed horizontally with subject and evidence balanced against a clean title-safe region';
  const scene = `${item.concept} ${post.platform === 'INSTAGRAM' ? 'The primary subject anchors a vertical observational scene.' : siblingIndex === 1 ? 'The landscape view emphasizes process and evidence rather than the person.' : 'The alternate landscape view emphasizes the consequential decision and its result.'}`;
  return {
    postId: post.id, date: post.date, platform: post.platform, campaignStage: item.stage, contentPillar: post.theme,
    builderMedium: medium, visualConcept: item.concept, scene, visualStory: item.story,
    environment: item.environment, subjects: medium === 'Symbolic Environment' ? 'No person; prepared environment is the subject' : siblingIndex === 2 ? 'Two builders engaged in technical review or validation' : 'One learner working naturally without facing the camera',
    objects: item.objects, emotion: item.emotion,
    visualMetaphor: `Building ${post.theme.toLowerCase()} means producing evidence through action, not posing or consuming instruction.`,
    prohibitedElements: ['holograms','AI brains','robots as AI symbols','neon cyberpunk','stock-photo smiles','camera-facing pose','lecture scene','fake 1122 logo','watermark','prominent generated text','impossible electronics','malformed hands or screens'],
    instagramComposition: post.platform === 'INSTAGRAM' ? platformShape : `Related date master should use 4:5 portrait with a different camera position from ${post.id}.`,
    xComposition: post.platform === 'X' ? platformShape : `Related date master should use 16:9 landscape re-composed rather than cropped from ${post.id}.`,
    linkedinComposition: '1.91:1 professional landscape using the same visual world, calmer title-safe area, independently composed rather than cropped',
    composition: platformShape, realMediaAvailable: false,
    sourceAsset: 'None: production Video Library, Video Inbox, Image Inbox and original MediaAsset registry were empty on 2026-08-28.',
    generatedMediaStatus: 'REPLACEMENT_REQUIRED_NOT_GENERATED',
    cameraAngle: cameras[index % cameras.length]!, dominantConcept: `${post.theme}: ${medium}`,
    userGuidance: 'Preserve documentary realism; show work evidence; generated scene is campaign artwork, not an actual 1122 learner or facility.',
    hasPeople: medium !== 'Symbolic Environment', indoor: medium !== 'Building the Self' || index % 2 === 0,
    qualityScore: 45,
    brandScore: 52,
    decision,
    decisionRationale: 'Contact-sheet review: the existing asset is machinery, fabrication, literal desert, or generic workshop imagery and does not directly realize this post-specific Visual Direction.',
    approvalStatus: 'BLOCKED_PENDING_REPLACEMENT_QA',
  };
});

const diversity = scoreVisualDiversity(directions.map((item) => ({ id: item.postId, sequenceKey: item.date, medium: item.builderMedium, environment: item.environment, cameraAngle: item.cameraAngle, subject: item.subjects, dominantConcept: item.dominantConcept, hasPeople: item.hasPeople, indoor: item.indoor })));
const report = { campaign: campaign.id, authenticMediaAudit: { available: false, checkedAt: '2026-08-28', sources: ['Video Library','Video Inbox','Image Inbox','original MediaAsset registry'] }, visualDiversity: diversity, posts: directions };
await writeFile(resolve('campaigns/1122-launch-2026-visual-directions.json'), `${JSON.stringify(report, null, 2)}\n`);

if (process.env.SEED_DATABASE === 'true') {
  for (const item of directions) {
    const id = deterministicUuid(`${item.postId}:variant`);
    await prisma.contentVariant.update({ where: { id }, data: { visualDirection: { builderMedium: item.builderMedium, visualConcept: item.visualConcept, scene: item.scene, visualStory: item.visualStory, environment: item.environment, subjects: item.subjects, objects: item.objects, emotion: item.emotion, visualMetaphor: item.visualMetaphor, prohibitedElements: item.prohibitedElements, instagramComposition: item.instagramComposition, xComposition: item.xComposition, linkedinComposition: item.linkedinComposition, sourceAsset: item.sourceAsset, generatedMediaStatus: item.generatedMediaStatus, cameraAngle: item.cameraAngle, dominantConcept: item.dominantConcept, userGuidance: item.userGuidance, realMediaAvailable: item.realMediaAvailable, hasPeople: item.hasPeople, indoor: item.indoor }, visualDecision: item.decision, visualDecisionRationale: item.decisionRationale, visualQualityScore: item.qualityScore, visualBrandScore: item.brandScore, visualDiversityScore: diversity.score, realMediaAvailable: false, generatedMediaStatus: item.generatedMediaStatus } });
  }
  await prisma.auditLog.create({ data: { actor: 'codex-visual-rework', action: 'CAMPAIGN_VISUAL_DIRECTIONS_STORED', entityType: 'Campaign', entityId: campaign.id, metadata: { variants: directions.length, diversityScore: diversity.score, authenticMediaAvailable: false } } });
  await prisma.$disconnect();
}
console.info(JSON.stringify({ posts: directions.length, score: diversity.score, warnings: diversity.warnings.length, distribution: diversity.distribution, decisions: Object.groupBy(directions, (item) => item.decision) }, null, 2));

function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split(''); hex[12] = '5'; hex[16] = ((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  return `${hex.slice(0,8).join('')}-${hex.slice(8,12).join('')}-${hex.slice(12,16).join('')}-${hex.slice(16,20).join('')}-${hex.slice(20).join('')}`;
}
