export const commandDefinitions = {
  kick: { label: 'Kick', optional: ['reason'] },
  ban: { label: 'Ban', required: ['durationSeconds'], optional: ['reason'] },
  kill: { label: 'Kill' },
  killplus: { label: 'Killplus' },
  fling: { label: 'Fling' },
  backrooms: { label: 'Backrooms' },
  freeze: { label: 'Freeze' },
  unfreeze: { label: 'Unfreeze' },
  jail: { label: 'Jail' },
  unjail: { label: 'Unjail' },
  verifique: { label: 'Verifique' }
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BAN_SECONDS = 10 * 365 * 24 * 60 * 60;

export function validateCommand(input, { allowRequestedBy = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Body must be a JSON object.' };
  }

  const definition = commandDefinitions[input.command];
  if (!definition) return { error: 'Unsupported command.' };

  if (!Number.isSafeInteger(input.targetUserId) || input.targetUserId < 1) {
    return { error: 'targetUserId must be a positive integer.' };
  }

  const allowedFields = new Set([
    'command',
    'targetUserId',
    'reason',
    'durationSeconds',
    'idempotencyKey'
  ]);
  if (allowRequestedBy) {
    allowedFields.add('requestedBy');
    allowedFields.add('serverId');
  }
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    return { error: 'Request contains unsupported fields.' };
  }

  if (input.reason !== undefined && !definition.optional?.includes('reason')) {
    return { error: 'reason is only accepted for kick and ban.' };
  }
  if (definition.required?.includes('durationSeconds')) {
    if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 60 || input.durationSeconds > MAX_BAN_SECONDS) {
      return { error: `durationSeconds must be between 60 and ${MAX_BAN_SECONDS}.` };
    }
  } else if (input.durationSeconds !== undefined) {
    return { error: 'durationSeconds is only accepted for ban.' };
  }

  if (input.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 300)) {
    return { error: 'reason must be a string of at most 300 characters.' };
  }

  if (typeof input.idempotencyKey !== 'string' || !UUID_PATTERN.test(input.idempotencyKey)) {
    return { error: 'idempotencyKey must be a valid UUID.' };
  }

  return { value: input };
}
