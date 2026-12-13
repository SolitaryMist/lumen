// GET /api/guestbook -> latest 50 visitor notes
// POST /api/guestbook { name, message } -> append note with 30s per-IP cooldown
import { isConfigured, redis, pipeline, clientHash, readBody, sendJson } from './_redis.js';

const clean = (s, max) => String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  if (!isConfigured()) {
    if (req.method === 'GET') return sendJson(res, 200, { configured: false, entries: [] });
    return sendJson(res, 200, { configured: false, ok: true });
  }

  try {
    if (req.method === 'GET') {
      const raw = (await redis('LRANGE', 'lumen:guestbook', 0, 49)) || [];
      const entries = [];
      for (const item of raw) {
        try { entries.push(JSON.parse(item)); } catch {}
      }
      return sendJson(res, 200, { configured: true, entries });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const name = clean(body.name, 32) || 'Anonymous';
      const message = clean(body.message, 240);
      if (!message) return sendJson(res, 400, { ok: false, error: 'Message required' });

      const id = clientHash(req);
      const rlKey = `lumen:gb_rl:${id}`;
      const ok = await redis('SET', rlKey, '1', 'NX', 'EX', 30);
      if (ok !== 'OK') return sendJson(res, 429, { ok: false, limited: true, error: 'Please wait 30s before posting again' });

      const entry = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        message,
        at: new Date().toISOString()
      };

      await pipeline([
        ['LPUSH', 'lumen:guestbook', JSON.stringify(entry)],
        ['LTRIM', 'lumen:guestbook', 0, 199]
      ]);

      return sendJson(res, 200, { configured: true, ok: true, entry });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: 'Storage unavailable' });
  }
}
