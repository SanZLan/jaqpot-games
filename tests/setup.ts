/**
 * Jest global setup file.
 *
 * Sets environment variables needed by the application config module
 * BEFORE any application code is imported. This prevents the env.ts
 * validation from throwing on missing required variables.
 *
 * For unit and integration tests, the actual values do not matter
 * because all external dependencies are mocked. For E2E tests, these
 * values must match the real running infrastructure (database, secrets).
 *
 * The secrets here must match what the HMAC signing helpers in tests use.
 */

process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5433/jaqpot_games';
process.env.CASINO_SECRET = 'test-casino-secret';
process.env.PROVIDER_SECRET = 'test-provider-secret';
process.env.PROVIDER_API_ENDPOINT = 'http://localhost:3000/provider';
process.env.CASINO_API_ENDPOINT = 'http://localhost:3000/casino';
process.env.PORT = '3000';
process.env.NODE_ENV = 'test';
