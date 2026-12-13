// Zero-dependency Upstash Redis REST client & shared request helpers for Vercel Functions.
import { createHash } from 'node:crypto';

const URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';

export const isConfigured = () => Boolean(URL && TOKEN);

export async function redis(...cmd) {
  if (!isConfigured()) return null;
  const r = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  if (!r.ok) throw new Error(`Redis error ${r.status}`);
  const data = await r.json();
  return data.result;
}

export async function pipeline(commands) {
  if (!isConfigured()) return null;
  const r = await fetch(`${URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands)
  });
  if (!r.ok) throw new Error(`Redis pipeline error ${r.status}`);
  const data = await r.json();
  return data.map(x => x.result);
}

// Convert Upstash HGETALL flat array [k1, v1, k2, v2, ...] into { k1: Number(v1), ... }
export function flatToNumMap(arr) {
  const out = {};
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < arr.length - 1; i += 2) {
    const n = Number(arr[i + 1]);
    if (!Number.isNaN(n)) out[arr[i]] = n;
  }
  return out;
}

export function clientHash(req) {
  const fwd = req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown';
  const ip = String(fwd).split(',')[0].trim();
  const salt = process.env.LUMEN_SALT || 'lumen-motion-v1';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 16);
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
