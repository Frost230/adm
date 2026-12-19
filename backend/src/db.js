import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: true } : false
});

export async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS command_operations (
      id UUID PRIMARY KEY,
      idempotency_key UUID NOT NULL UNIQUE,
      source TEXT NOT NULL CHECK (source IN ('dashboard', 'roblox')),
      target_server_id TEXT,
      command TEXT NOT NULL,
      target_user_id BIGINT NOT NULL,
      requested_by TEXT NOT NULL,
      reason TEXT,
      duration_seconds INTEGER,
      status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'succeeded', 'failed')),
      message TEXT,
      claimed_by TEXT,
      claimed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS command_operations_created_at_idx
      ON command_operations (created_at DESC);
    CREATE INDEX IF NOT EXISTS command_operations_queue_idx
      ON command_operations (created_at ASC) WHERE status = 'queued';
    ALTER TABLE command_operations ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
    ALTER TABLE command_operations ADD COLUMN IF NOT EXISTS target_server_id TEXT;
    CREATE TABLE IF NOT EXISTS roblox_nonces (
      nonce UUID PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS roblox_heartbeats (
      server_id TEXT PRIMARY KEY,
      player_user_ids BIGINT[] NOT NULL DEFAULT '{}',
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE roblox_heartbeats ADD COLUMN IF NOT EXISTS player_user_ids BIGINT[] NOT NULL DEFAULT '{}';
    CREATE INDEX IF NOT EXISTS roblox_nonces_created_at_idx ON roblox_nonces (created_at);
  `);
}
