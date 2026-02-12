import dotenv from 'dotenv';

dotenv.config();

export const config = {
  DATABASE_URL: process.env.DATABASE_URL || '',
  PORT: parseInt(process.env.PORT || '3000', 10),
  CASINO_SECRET: process.env.CASINO_SECRET || '',
  PROVIDER_SECRET: process.env.PROVIDER_SECRET || '',
  PROVIDER_API_ENDPOINT: process.env.PROVIDER_API_ENDPOINT || 'http://localhost:3000/provider',
  CASINO_API_ENDPOINT: process.env.CASINO_API_ENDPOINT || 'http://localhost:3000/casino',
  NODE_ENV: process.env.NODE_ENV || 'development',
};

// Validate required environment variables
const requiredEnvVars = ['DATABASE_URL', 'CASINO_SECRET', 'PROVIDER_SECRET'];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}
