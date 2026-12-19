import { timingSafeEqual } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { pool } from '../db.js';

function safeEqual(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

export function requireAdmin(req, res, next) {
  const authorization = req.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token || !safeEqual(token, config.adminToken)) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }
  next();
}

export async function requireRoblox(req, res, next) {
  try {
    const secret = req.get('x-drip-secret') || '';
    const timestamp = Number(req.get('x-drip-timestamp'));
    const nonce = req.get('x-drip-nonce') || '';
    const now = Math.floor(Date.now() / 1000);
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!safeEqual(secret, config.robloxSecret) || !Number.isInteger(timestamp) ||
        Math.abs(now - timestamp) > 60 || !uuidPattern.test(nonce)) {
      return res.status(401).json({ error: 'Invalid or expired Roblox service credentials.' });
    }

    await pool.query('DELETE FROM roblox_nonces WHERE created_at < NOW() - INTERVAL \'5 minutes\'');
    await pool.query('INSERT INTO roblox_nonces (nonce) VALUES ($1)', [nonce]);
    next();
  } catch (error) {
    if (error.code === '23505') return res.status(401).json({ error: 'Request nonce has already been used.' });
    next(error);
  }
}

export function robloxRateLimit() {
  return rateLimit({
    windowMs: 60_000,
    limit: 3000,
    standardHeaders: 'draft-7',
    legacyHeaders: false
  });
}

export function adminRateLimit() {
  return rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false
  });
}
