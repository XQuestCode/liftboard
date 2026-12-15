// xquest: "something of yours changed", pushed to the open app (GET /api/events, server-sent
// events). When the AI logs a meal or a workout through the MCP tools, or another device saves,
// every open copy of the app hears it within a moment and reads that part again, instead of
// waiting for its half-minute check (workouts and plan) or a reload (diet, friends).
//
// Only a nudge travels: { kind: 'data' | 'nutrition' | 'friends', at }. The app then reads what
// it needs through the routes it already uses, with its own session, so nothing here can leak or
// race with a sync. A connection is one per open app; a profile has at most MAX_PER_USER, and the
// oldest is let go first. A comment every HEARTBEAT_MS keeps proxies from closing a quiet one.
export const KINDS = ['data', 'nutrition', 'friends'];

export function createLiveEvents({ heartbeatMs = 25000, maxPerUser = 12, log = () => {} } = {}) {
  const subs = new Map(); // uid -> Set<{ res, beat }>

  function drop(uid, sub) {
    clearInterval(sub.beat);
    const set = subs.get(uid);
    if (!set) return;
    set.delete(sub);
    if (!set.size) subs.delete(uid);
  }

  /** Holds `res` open as an event stream for `uid` until the client goes. */
  function subscribe(uid, req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      // Not kept alive afterwards: a stream that ends (a deploy's handover) frees its socket at
      // once instead of holding the old server open for its keep-alive time.
      Connection: 'close',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    let set = subs.get(uid);
    if (!set) subs.set(uid, (set = new Set()));
    while (set.size >= maxPerUser) {
      const oldest = set.values().next().value;
      try { oldest.res.end(); } catch { /* gone */ }
      drop(uid, oldest);
    }
    const sub = { res, beat: null };
    sub.beat = setInterval(() => { try { res.write(': beat\n\n'); } catch { drop(uid, sub); } }, heartbeatMs);
    sub.beat.unref?.();
    set.add(sub);
    const gone = () => drop(uid, sub);
    req.on('close', gone);
    res.on('error', gone);
    res.on('close', gone);
  }

  /** Tells every open app of `uid` that `kind` changed. → how many were told. */
  function emit(uid, kind, extra = {}) {
    const set = subs.get(uid);
    if (!set || !KINDS.includes(kind)) return 0;
    const line = `event: change\ndata: ${JSON.stringify({ kind, ...extra, at: Date.now() })}\n\n`;
    let n = 0;
    for (const sub of [...set]) {
      try { sub.res.write(line); n++; } catch (e) { log('live-events write', e?.message); drop(uid, sub); }
    }
    return n;
  }

  /** Ends every stream (shutdown): the apps reconnect to whichever server answers next. */
  function closeAll() {
    for (const [uid, set] of subs) for (const sub of [...set]) { try { sub.res.end(); } catch { /* gone */ } drop(uid, sub); }
  }

  const count = uid => (uid ? subs.get(uid)?.size || 0 : [...subs.values()].reduce((n, s) => n + s.size, 0));
  return { subscribe, emit, closeAll, count };
}
