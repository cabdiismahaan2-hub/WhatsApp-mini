import 'dotenv/config';
import { loadConfig } from '../configuration/env.ts';
import { DataStore } from './store.ts';
import { logger } from '../utilities/logger.ts';

async function seed() {
  const password = process.env.SEED_TEST_PASSWORD;
  if (!password || password.length < 8) {
    logger.error('Set SEED_TEST_PASSWORD (min 8 chars) before running the development seed script.');
    process.exit(1);
  }

  const config = loadConfig();
  const store = new DataStore(config);

  const profiles = [
    {
      email: 'amina@iskuxidhka.so',
      username: 'amina_hassan',
      fullName: 'Amina Xasan Maxamed',
      phoneNumber: '+252615000101',
      language: 'so' as const,
    },
    {
      email: 'hassan@iskuxidhka.so',
      username: 'xasan_cali',
      fullName: 'Xasan Cali Nuur',
      phoneNumber: '+252615000102',
      language: 'so' as const,
    },
    {
      email: 'layla@iskuxidhka.so',
      username: 'layla_warsame',
      fullName: 'Layla Warsame Axmed',
      phoneNumber: '+252615000103',
      language: 'en' as const,
    },
  ];

  const createdIds: string[] = [];
  for (const p of profiles) {
    try {
      const res = await store.registerUser({ ...p, password });
      createdIds.push(res.user.id);
      logger.info('Seeded user profile', { username: p.username });
    } catch {
      logger.info('Skipped existing profile', { username: p.username });
    }
  }

  if (createdIds.length >= 2) {
    const conv = await store.createOrGetDirectConversation(createdIds[0], createdIds[1]);
    await store.sendMessage({
      senderId: createdIds[0],
      conversationId: conv.id,
      type: 'text',
      content: 'Asalaamu calaykum! Ku soo dhawoow Isku Xidhka Bulshada.',
    });
    await store.createGroup({
      creatorId: createdIds[0],
      title: 'Golaha Bulshada Muqdisho',
      description: 'Wada-tashiga iyo wararka bulshada',
      memberIds: createdIds.slice(1),
    });
  }

  logger.info('Development seed completed');
}

seed().catch((err) => {
  logger.error('Seed failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
