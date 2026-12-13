// GET /api/stats -> all study spark & view counts
// POST /api/stats { type: 'spark' | 'view', slug } -> increment with lightweight IP rate-limiting
import { isConfigured, pipeline, redis, flatToNumMap, clientHash, readBody, sendJson } from './_redis.js';

const MAX_SPARKS_PER_VISITOR = 10;
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  if (!isConfigured()) {
    if (req.method === 'GET') return sendJson(res, 200, { configured: false, sparks: {}, views: {} });
    return sendJson(res, 200, { configured: false, ok: true });
  }

  try {
    if (req.method === 'GET') {
      const [rawSparks, rawViews] = await pipeline([
        ['HGETALL', 'lumen:sparks'],
        ['HGETALL', 'lumen:views']
      ]);
      return sendJson(res, 200, {
        configured: true,
        sparks: flatToNumMap(rawSparks),
        views: flatToNumMap(rawViews)
      });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const type = body.type;
      const slug = String(body.slug || '').trim().toLowerCase();
      if (!SLUG_RE.test(slug)) return sendJson(res, 400, { ok: false, error: 'Invalid slug' });

      const id = clientHash(req);

      if (type === 'spark') {
        const rlKey = `lumen:spark_rl:${slug}`;
        const used = Number(await redis('HGET', rlKey, id)) || 0;
        if (used >= MAX_SPARKS_PER_VISITOR) {
          const current = Number(await redis('HGET', 'lumen:sparks', slug)) || 0;
          return sendJson(res, 200, { ok: false, limited: true, slug, sparks: current, remaining: 0 });
        }
        const [newCount, newUsed] = await pipeline([
          ['HINCRBY', 'lumen:sparks', slug, 1],
          ['HINCRBY', rlKey, id, 1]
        ]);
        return sendJson(res, 200, {
          ok: true,
          slug,
          sparks: Number(newCount) || 1,
          remaining: Math.max(0, MAX_SPARKS_PER_VISITOR - (Number(newUsed) || 1))
        });
      }

      if (type === 'view') {
        const day = new Date().toISOString().slice(0, 10);
        const dedupKey = `lumen:view_rl:${day}:${slug}:${id}`;
        const firstToday = await redis('SET', dedupKey, '1', 'NX', 'EX', 86400);
        let views;
        if (firstToday === 'OK') {
          views = Number(await redis('HINCRBY', 'lumen:views', slug, 1)) || 1;
        } else {
          views = Number(await redis('HGET', 'lumen:views', slug)) || 1;
        }
        return sendJson(res, 200, { ok: true, slug, views });
      }

      return sendJson(res, 400, { ok: false, error: 'Invalid type' });
    }

    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: 'Storage unavailable' });
  }
}
