// xquest: the analytics totals as JSON on stdout, from the running server (admin socket).
//   docker compose exec -T api node xquest/stats.js [days]
import { askAdminSocket } from '../admin-socket.js';
try {
  const r = await askAdminSocket({ cmd: 'analytics', days: Number(process.argv[2]) || 30 });
  if (r.error) { console.error(r.error); process.exit(1); }
  process.stdout.write(JSON.stringify(r));
} catch (e) { console.error('could not reach the server:', e.message); process.exit(1); }
