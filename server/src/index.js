import 'dotenv/config';
import { createMindArenaApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const { server, gameManager, store } = createMindArenaApp();

await store.ready;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n⚡ MIND ARENA Server running on http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  gameManager.cleanupAllTimers();
  server.close(() => process.exit(0));
});
process.on('SIGTERM', () => {
  gameManager.cleanupAllTimers();
  server.close(() => process.exit(0));
});
