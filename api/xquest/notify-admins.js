// xquest: a push notification to every admin's devices, from the server's own admin socket
// (admin-socket.js). Used by the host's backup and uptime checks:
//   docker compose exec -T api node xquest/notify-admins.js "Nightly backup failed" [tag]
import { askAdminSocket } from '../admin-socket.js';

const [body, tag] = process.argv.slice(2);
if (!body) { console.error('usage: node xquest/notify-admins.js "<message>" [tag]'); process.exit(2); }
try {
  const r = await askAdminSocket({ cmd: 'notify-admins', body, tag: tag || 'alert' });
  if (r.error) { console.error(r.error); process.exit(1); }
  console.log(`sent to ${r.sent} admin(s), ${r.devices} device(s)`);
} catch (e) { console.error('could not reach the server:', e.message); process.exit(1); }
