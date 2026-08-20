import './load-env.js';
import { hashPassword, prisma } from '../packages/database/src/index.js';

await prisma.setting.upsert({
  where: { key: 'approval_mode' },
  update: {},
  create: { key: 'approval_mode', value: process.env.APPROVAL_MODE ?? 'MANUAL' },
});
await prisma.setting.upsert({
  where: { key: 'content_pillars' },
  update: {},
  create: {
    key: 'content_pillars',
    value: [
      'AI_EDUCATION',
      'BUILDERS',
      'LEARNING',
      '1122',
      'TECHNOLOGY',
      'QUESTIONS',
      'COMMUNITY',
      'BEHIND_THE_SCENES',
    ],
  },
});
await prisma.setting.upsert({
  where: { key: 'daily_content_target' },
  update: {},
  create: { key: 'daily_content_target', value: 3 },
});
await prisma.setting.upsert({
  where: { key: 'content_channels' },
  update: {},
  create: {
    key: 'content_channels',
    value: {
      standard: ['INSTAGRAM', 'LINKEDIN', 'X'],
      video: ['INSTAGRAM', 'LINKEDIN', 'YOUTUBE', 'TIKTOK'],
    },
  },
});
await prisma.setting.upsert({
  where: { key: 'quality_thresholds' },
  update: {},
  create: {
    key: 'quality_thresholds',
    value: { trend: 65, clip: 75, humanVoice: 85, originality: 75, editorial: 85 },
  },
});

const adminEmail = (process.env.MARKETING_ADMIN_EMAIL ?? 'abdeljalil@1122.academy')
  .trim()
  .toLowerCase();
const existingAdmin = await prisma.adminUser.findUnique({ where: { email: adminEmail } });
if (!existingAdmin) {
  const initialPassword = process.env.MARKETING_ADMIN_INITIAL_PASSWORD;
  if (!initialPassword) {
    throw new Error(
      'MARKETING_ADMIN_INITIAL_PASSWORD is required when the default marketing administrator does not exist.',
    );
  }
  await prisma.adminUser.create({
    data: {
      email: adminEmail,
      displayName: 'Abdeljalil',
      passwordHash: await hashPassword(initialPassword),
      role: 'ADMIN',
      active: true,
      mustChangePassword: true,
    },
  });
  console.info('Seed administrator: CREATED (password change required)');
} else {
  console.info('Seed administrator: EXISTS');
}
console.info('Seed configuration: PASS');
await prisma.$disconnect();
