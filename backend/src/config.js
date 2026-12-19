import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: required('DATABASE_URL'),
  databaseSsl: process.env.DATABASE_SSL === 'true',
  adminToken: required('ADMIN_API_TOKEN'),
  robloxSecret: required('ROBLOX_SHARED_SECRET'),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  robloxAdminUserIds: new Set(
    (process.env.ROBLOX_ADMIN_USER_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
  )
};

if (config.adminToken.length < 32 || config.robloxSecret.length < 32) {
  throw new Error('ADMIN_API_TOKEN and ROBLOX_SHARED_SECRET must each be at least 32 characters.');
}
