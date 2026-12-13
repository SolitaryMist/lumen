// GET /api/subscribe -> public subscriber count
// POST /api/subscribe { email } -> store subscriber email in Upstash Redis Set
import { isConfigured, redis, pipeline, clientHash, readBody, sendJson } from './_redis.js';

const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$/;

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  if (!isConfigured()) {
    if (req.method === 'GET') return sendJson(res, 200, { configured: false, count: 0 });
    return sendJson(res, 200, { configured: false, ok: true });
  }

  try {
    if (req.method === 'GET') {
      const count = Number(await redis('SCARD', 'lumen:subscribers')) || 0;
      return sendJson(res, 200, { configured: true, count });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return sendJson(res, 400, { ok: false, error: 'Invalid email' });

      const id = clientHash(req);
      const rlKey = `lumen:sub_rl:${id}`;
      const hits = Number(await redis('INCR', rlKey)) || 1;
      if (hits === 1) await redis('EXPIRE', rlKey, 3600);
      if (hits > 6) return sendJson(res, 429, { ok: false, error: 'Too many requests' });

      const [added, , count] = await pipeline([
        ['SADD', 'lumen:subscribers', email],
        ['HSET', 'lumen:subscribers:meta', email, new Date().toISOString()],
        ['SCARD', 'lumen:subscribers']
      ]);

      return sendJson(res, 200, {
        configured: true,
        ok: true,
        already: Number(added) === 0,
        count: Number(count) || 1
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: 'Storage unavailable' });
  }
}
