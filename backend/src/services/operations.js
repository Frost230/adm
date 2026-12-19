import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';

const operationColumns = `
  id, idempotency_key AS "idempotencyKey", source, command,
  target_user_id::double precision AS "targetUserId", requested_by AS "requestedBy",
  target_server_id AS "targetServerId",
  reason, duration_seconds AS "durationSeconds", status, message,
  created_at AS "createdAt", updated_at AS "updatedAt", completed_at AS "completedAt"
`;

export async function createOperation({ input, source, requestedBy, targetServerId = null }) {
  const id = randomUUID();
  const result = await pool.query(
    `INSERT INTO command_operations
      (id, idempotency_key, source, target_server_id, command, target_user_id, requested_by,
       reason, duration_seconds, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued')
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING ${operationColumns}`,
    [
      id,
      input.idempotencyKey,
      source,
      targetServerId,
      input.command,
      input.targetUserId,
      requestedBy,
      input.reason || null,
      input.durationSeconds ?? null
    ]
  );
  if (result.rows[0]) return { operation: result.rows[0], duplicate: false };

  const existing = await pool.query(
    `SELECT ${operationColumns} FROM command_operations WHERE idempotency_key = $1`,
    [input.idempotencyKey]
  );
  const operation = existing.rows[0];
  const matches = operation.source === source &&
  operation.targetServerId === targetServerId &&
    operation.command === input.command &&
    operation.targetUserId === input.targetUserId &&
    operation.requestedBy === requestedBy &&
    operation.reason === (input.reason || null) &&
    operation.durationSeconds === (input.durationSeconds ?? null);
  return { operation, duplicate: true, conflict: !matches };
}

export async function claimNextOperation(serverId) {
  await pool.query(`
    UPDATE command_operations
    SET status = 'failed',
      message = 'Execution lease expired; outcome is unknown and requires manual review.',
      updated_at = NOW(),
      completed_at = NOW()
    WHERE status = 'processing' AND claimed_at < NOW() - INTERVAL '2 minutes'
  `);
  await pool.query(`
    UPDATE command_operations
    SET status = 'failed',
      message = 'Target was not available on a connected Roblox server before the queue expired.',
      updated_at = NOW(),
      completed_at = NOW()
    WHERE status = 'queued'
      AND (command <> 'ban' OR target_server_id IS NOT NULL)
      AND created_at < NOW() - INTERVAL '5 minutes'
  `);
  const result = await pool.query(
    `WITH next_operation AS (
       SELECT id FROM command_operations
       WHERE status = 'queued'
         AND (
           target_server_id = $1
           OR (command = 'ban' AND target_server_id IS NULL)
           OR (
             target_server_id IS NULL
             AND command <> 'ban'
             AND EXISTS (
               SELECT 1 FROM roblox_heartbeats AS heartbeat
               WHERE heartbeat.server_id = $1
                 AND target_user_id = ANY(heartbeat.player_user_ids)
             )
           )
         )
       ORDER BY created_at ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE command_operations AS operation
     SET status = 'processing', claimed_by = $1, claimed_at = NOW(), updated_at = NOW()
     FROM next_operation
     WHERE operation.id = next_operation.id
     RETURNING operation.id, operation.idempotency_key AS "idempotencyKey",
       operation.source, operation.command,
       operation.target_server_id AS "targetServerId",
       operation.target_user_id::double precision AS "targetUserId",
       operation.requested_by AS "requestedBy", operation.reason,
       operation.duration_seconds AS "durationSeconds", operation.status,
       operation.message, operation.created_at AS "createdAt",
       operation.updated_at AS "updatedAt", operation.completed_at AS "completedAt"`,
    [serverId]
  );
  return result.rows[0] || null;
}

export async function completeOperation(id, serverId, status, message) {
  const result = await pool.query(
    `UPDATE command_operations
     SET status = $3, message = $4, updated_at = NOW(), completed_at = NOW()
     WHERE id = $1 AND claimed_by = $2 AND status = 'processing'
     RETURNING ${operationColumns}`,
    [id, serverId, status, message]
  );
  return result.rows[0] || null;
}

export async function listOperations(limit, offset) {
  const result = await pool.query(
    `SELECT ${operationColumns}
     FROM command_operations
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  return result.rows;
}

export async function getOperationStatus() {
  const [counts, heartbeat] = await Promise.all([
    pool.query(`
      SELECT COUNT(*) FILTER (WHERE status IN ('succeeded', 'failed'))::int AS total,
        COUNT(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE status IN ('queued', 'processing'))::int AS pending
      FROM command_operations
    `),
    pool.query(`
      SELECT MAX(last_seen) AS last_seen FROM roblox_heartbeats
    `)
  ]);
  const lastSeen = heartbeat.rows[0].last_seen;
  const isConnected = Boolean(lastSeen && Date.now() - new Date(lastSeen).getTime() < 90_000);
  return { ...counts.rows[0], robloxConnected: isConnected, robloxLastSeen: lastSeen };
}

export async function recordHeartbeat(serverId, playerUserIds) {
  await pool.query(
    `INSERT INTO roblox_heartbeats (server_id, player_user_ids, last_seen)
     VALUES ($1, $2::bigint[], NOW())
     ON CONFLICT (server_id) DO UPDATE
     SET player_user_ids = EXCLUDED.player_user_ids, last_seen = NOW()`,
    [serverId, playerUserIds]
  );
}
