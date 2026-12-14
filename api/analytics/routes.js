// xquest: POST /api/analytics/open (the app says it started, and how) and the admin's report.
import { analyticsReport, dailyCsv } from './report.js';
import { dayUTC } from './store.js';

const PLATFORMS = new Set(['ios', 'android', 'desktop']);
// The same report for the server's own tools (admin socket `analytics`: the Discord bot's /stats).
export const analyticsNow = { report: null };

export function analyticsRoutes({ json, readBody, readSession, requireAdmin, audit, activity, xdb, users, stateOf, tokens, subs }) {
  const nutritionDoc = xdb.prepare('SELECT doc FROM nutrition WHERE uid = ?');
  const friendRows = xdb.prepare('SELECT a, b, status, created FROM friendships');
  const nutritionOf = uid => { try { const r = nutritionDoc.get(uid); return r ? JSON.parse(r.doc) : null; } catch { return null; } };
  const report = (url, now = Date.now()) => {
    const days = Math.min(365, Math.max(7, parseInt(url.searchParams.get('days'), 10) || 60));
    // Activity from far enough back for twelve weekly cohorts and the 30-day figures.
    const from = dayUTC(now - Math.max(days, 7 * 17) * 86400000);
    return analyticsReport({ users: users(), stateOf, nutritionOf, friendships: friendRows.all(), tokens: tokens(), subs: subs(), activity: activity.rows(from), now, days });
  };
  analyticsNow.report = (days = 30) => report(new URL('http://x/?days=' + days));
  return {
    'POST /api/analytics/open': async (req, res) => {
      const user = readSession(req);
      if (!user) return json(res, 401, { error: 'not signed in' });
      const body = await readBody(req);
      activity.record(user.id, 'open');
      if (body?.standalone === true) activity.record(user.id, 'pwa');
      if (PLATFORMS.has(body?.platform)) activity.record(user.id, 'plat:' + body.platform);
      json(res, 200, { ok: true });
    },
    'GET /api/admin/analytics': async (req, res) => {
      const admin = requireAdmin(req, res); if (!admin) return;
      const url = new URL(req.url, 'http://x');
      const r = report(url);
      audit(req, 'admin.analytics', { user: admin });
      if (url.searchParams.get('format') === 'csv') {
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="liftboard-daily-${r.today}.csv"`, 'Cache-Control': 'no-store' });
        return res.end(dailyCsv(r));
      }
      json(res, 200, r);
    },
  };
}
