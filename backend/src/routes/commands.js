import { Router } from 'express';
import { config } from '../config.js';
import { adminRateLimit, requireAdmin, requireRoblox, robloxRateLimit } from '../middleware/auth.js';
import { claimNextOperation, completeOperation, createOperation, getOperationStatus, listOperations, recordHeartbeat } from '../services/operations.js';
import { commandDefinitions, validateCommand } from '../utils/commands.js';

const router = Router();
const limitAdminRequests = adminRateLimit();

router.get('/commands', limitAdminRequests, requireAdmin, (_req, res) => {
  res.json({ commands: Object.entries(commandDefinitions).map(([name, definition]) => ({ name, ...definition })) });
});

router.post('/commands', limitAdminRequests, requireAdmin, async (req, res, next) => {
  try {
    const validation = validateCommand(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const result = await createOperation({ input: validation.value, source: 'dashboard', requestedBy: 'dashboard' });
    if (result.conflict) return res.status(409).json({ error: 'idempotencyKey was already used for a different operation.' });
    res.status(result.duplicate ? 200 : 202).json(result);
  } catch (error) {
    next(error);
  }
});

router.get('/commands/status', limitAdminRequests, requireAdmin, async (_req, res, next) => {
  try {
    res.json(await getOperationStatus());
  } catch (error) {
    next(error);
  }
});

router.get('/logs', limitAdminRequests, requireAdmin, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    res.json({ operations: await listOperations(limit, offset), limit, offset });
  } catch (error) {
    next(error);
  }
});

router.post('/roblox/commands', robloxRateLimit(), requireRoblox, async (req, res, next) => {
  try {
    const validation = validateCommand(req.body, { allowRequestedBy: true });
    if (validation.error) return res.status(400).json({ error: validation.error });
    const requestedBy = String(req.body.requestedBy || '');
    if (!/^\d{1,20}$/.test(requestedBy) || !config.robloxAdminUserIds.has(requestedBy)) {
      return res.status(403).json({ error: 'Requester is not an allowed Roblox administrator.' });
    }
    const targetServerId = String(req.body.serverId || '');
    if (!targetServerId || targetServerId.length > 100) {
      return res.status(400).json({ error: 'A valid serverId is required.' });
    }
    const result = await createOperation({
      input: validation.value,
      source: 'roblox',
      requestedBy,
      targetServerId: validation.value.command === 'ban' ? null : targetServerId
    });
    if (result.conflict) return res.status(409).json({ error: 'idempotencyKey was already used for a different operation.' });
    res.status(result.duplicate ? 200 : 202).json(result);
  } catch (error) {
    next(error);
  }
});

router.get('/roblox/commands/next', robloxRateLimit(), requireRoblox, async (req, res, next) => {
  try {
    const serverId = String(req.query.serverId || '');
    if (!serverId || serverId.length > 100) return res.status(400).json({ error: 'A valid serverId is required.' });
    const operation = await claimNextOperation(serverId);
    res.json({ operation });
  } catch (error) {
    next(error);
  }
});

router.post('/roblox/commands/:id/result', robloxRateLimit(), requireRoblox, async (req, res, next) => {
  try {
    const { serverId, status, message } = req.body || {};
    if (typeof serverId !== 'string' || serverId.length > 100 ||
        !['succeeded', 'failed'].includes(status) ||
        typeof message !== 'string' || message.length > 500) {
      return res.status(400).json({ error: 'Invalid command result.' });
    }
    const operation = await completeOperation(req.params.id, serverId, status, message);
    if (!operation) return res.status(409).json({ error: 'Operation is not processing on this server.' });
    res.json({ operation });
  } catch (error) {
    next(error);
  }
});

router.post('/roblox/heartbeat', robloxRateLimit(), requireRoblox, async (req, res, next) => {
  try {
    const { serverId, playerUserIds } = req.body || {};
    if (typeof serverId !== 'string' || !serverId || serverId.length > 100 ||
        !Array.isArray(playerUserIds) || playerUserIds.length > 100 ||
        playerUserIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      return res.status(400).json({ error: 'A valid serverId and playerUserIds array are required.' });
    }
    await recordHeartbeat(serverId, playerUserIds);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
