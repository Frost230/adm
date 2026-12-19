import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand } from '../src/utils/commands.js';

const idempotencyKey = '123e4567-e89b-42d3-a456-426614174000';

test('accepts a valid kick request with an optional reason', () => {
  const result = validateCommand({
    command: 'kick',
    targetUserId: 12345,
    reason: 'Rule violation',
    idempotencyKey
  });
  assert.equal(result.error, undefined);
  assert.equal(result.value.command, 'kick');
});

test('requires a bounded duration for ban', () => {
  assert.match(validateCommand({
    command: 'ban',
    targetUserId: 12345,
    idempotencyKey
  }).error, /durationSeconds/);

  assert.equal(validateCommand({
    command: 'ban',
    targetUserId: 12345,
    durationSeconds: 3600,
    idempotencyKey
  }).error, undefined);

  assert.match(validateCommand({
    command: 'ban',
    targetUserId: 12345,
    durationSeconds: 59,
    idempotencyKey
  }).error, /durationSeconds/);
});

test('rejects invalid targets, unsupported fields, and command-specific parameters', () => {
  assert.match(validateCommand({
    command: 'kill',
    targetUserId: 0,
    idempotencyKey
  }).error, /targetUserId/);

  assert.match(validateCommand({
    command: 'kill',
    targetUserId: 12345,
    reason: 'not supported for kill',
    idempotencyKey
  }).error, /reason/);

  assert.match(validateCommand({
    command: 'freeze',
    targetUserId: 12345,
    idempotencyKey,
    extra: true
  }).error, /unsupported fields/);
});

test('accepts trusted Roblox requester fields only for service requests', () => {
  const input = {
    command: 'freeze',
    targetUserId: 12345,
    requestedBy: '999',
    serverId: 'job-123',
    idempotencyKey
  };
  assert.match(validateCommand(input).error, /unsupported fields/);
  assert.equal(validateCommand(input, { allowRequestedBy: true }).error, undefined);
});
