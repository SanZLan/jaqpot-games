/**
 * E2E Tests: Full Simulation Flow
 *
 * Tests the complete /casino/simulateRound endpoint against the real
 * Express application with a real database. This test exercises the
 * full integration including:
 *
 * - Casino routes, middleware, controllers, services, repositories
 * - Provider routes, middleware, controllers, services, repositories
 * - HMAC authentication in both directions
 * - Prisma database operations (transactions, locking, idempotency)
 * - Inter-service HTTP communication (Casino <-> Provider)
 *
 * Requirements:
 *   - PostgreSQL running on port 5433 (via docker compose)
 *   - Database freshly seeded (npx prisma db push --force-reset && npm run prisma:seed)
 *
 * Balance progression verified (from plan.md line 440-449):
 *   Initial:       100000 cents ($1000.00)
 *   After bet1:     99000 cents ($990.00)   - debit 1000
 *   After bet2:     98500 cents ($985.00)   - debit 500
 *   After win:     101000 cents ($1010.00)  - credit 2500
 *   After bet3:    100800 cents ($1008.00)  - debit 200
 *   After rollback: 101000 cents ($1010.00) - rollback 200
 *   Replay bet1:   101000 cents ($1010.00)  - idempotent, no change
 *   Final:         101000 cents ($1010.00)
 */

import http from 'http';
import app from '../../src/app';
import { PrismaClient } from '@prisma/client';

// ---------------------------------------------------------------------------
// E2E Test Configuration
// ---------------------------------------------------------------------------

const SKIP_E2E = process.env.SKIP_E2E === 'true';
const describeE2E = SKIP_E2E ? describe.skip : describe;

// The server port - must match PROVIDER_API_ENDPOINT and CASINO_API_ENDPOINT
const PORT = 3000;

const prisma = new PrismaClient();

describeE2E('E2E: Full Simulation Flow', () => {
  let server: http.Server;

  // Allow longer timeout for E2E tests that hit the real database
  jest.setTimeout(30000);

  beforeAll(async () => {
    // Reset the database before starting E2E tests
    // This ensures consistent starting state for every test run
    console.log('Resetting database for E2E tests...');

    try {
      // Clear all tables and reset sequences
      // RESTART IDENTITY resets the auto-increment sequences to 1
      await prisma.$executeRaw`TRUNCATE TABLE casino_transactions RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE casino_game_sessions RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE casino_wallets RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE casino_games RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE casino_game_providers RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE casino_users RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE provider_bets RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE provider_game_rounds RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE provider_casino_users RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE provider_casinos RESTART IDENTITY CASCADE`;
      await prisma.$executeRaw`TRUNCATE TABLE provider_games RESTART IDENTITY CASCADE`;

      // Reseed the database
      console.log('Reseeding database...');

      // Create test user
      const user = await prisma.cASINO_USERS.create({
        data: {
          username: 'testplayer',
          email: 'testplayer@example.com',
        },
      });

      // Create wallet with initial balance (1000.00 USD = 100000 cents)
      await prisma.cASINO_WALLETS.create({
        data: {
          userId: user.id,
          currencyCode: 'USD',
          playableBalance: BigInt(100000),
          redeemableBalance: BigInt(0),
        },
      });

      // Create game provider
      const provider = await prisma.cASINO_GAME_PROVIDERS.create({
        data: {
          code: 'JAQPOT',
          name: 'Jaqpot Games',
          apiEndpoint: process.env.PROVIDER_API_ENDPOINT || 'http://localhost:3000/provider',
          secretKey: process.env.PROVIDER_SECRET || 'provider-secret-key',
        },
      });

      // Create casino game
      await prisma.cASINO_GAMES.create({
        data: {
          providerId: provider.id,
          providerGameId: 'SLOTS_001',
          name: 'Lucky Slots',
          minBet: BigInt(100),
          maxBet: BigInt(10000),
        },
      });

      // Provider side - Create game
      await prisma.pROVIDER_GAMES.create({
        data: {
          gameId: 'SLOTS_001',
          name: 'Lucky Slots',
          minBet: BigInt(100),
          maxBet: BigInt(10000),
        },
      });

      // Provider side - Create casino record
      await prisma.pROVIDER_CASINOS.create({
        data: {
          casinoCode: 'JAQPOT',
          name: 'Jaqpot Casino',
          casinoApiEndpoint: process.env.CASINO_API_ENDPOINT || 'http://localhost:3000/casino',
          casinoSecret: process.env.CASINO_SECRET || 'casino-secret-key',
        },
      });

      console.log('Database reset complete. Starting server...');
    } catch (error) {
      console.error('Failed to reset database:', error);
      throw error;
    }

    // Start the actual Express server so inter-service HTTP calls work
    await new Promise<void>((resolve) => {
      server = app.listen(PORT, () => {
        console.log('Test server started on port', PORT);
        resolve();
      });
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('should execute a full simulation round with correct balance progression', async () => {
    // Use native http to call the running server
    const response = await makeRequest('POST', '/casino/simulateRound', {
      userId: 1,
      gameId: 1,
      currency: 'USD',
    });

    // The simulation should succeed
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.events).toBeDefined();
    expect(Array.isArray(response.body.events)).toBe(true);

    const events = response.body.events;

    // Should have 8 simulation events
    expect(events).toHaveLength(8);

    // =================================================================
    // Step 1: Initial balance check - 100000 cents ($1000.00)
    // =================================================================
    expect(events[0]).toMatchObject({
      step: 1,
      action: 'GET_BALANCE',
      type: 'BALANCE_CHECK',
      balanceAfter: 100000,
    });

    // =================================================================
    // Step 2: Bet1 (debit $10.00) - Balance becomes 99000 ($990.00)
    // =================================================================
    expect(events[1]).toMatchObject({
      step: 2,
      action: 'DEBIT_BET1',
      type: 'DEBIT',
      balanceAfter: 99000,
    });
    expect(events[1].transactionId).toBeDefined();

    // =================================================================
    // Step 3: Bet2 (debit $5.00) - Balance becomes 98500 ($985.00)
    // =================================================================
    expect(events[2]).toMatchObject({
      step: 3,
      action: 'DEBIT_BET2',
      type: 'DEBIT',
      balanceAfter: 98500,
    });

    // =================================================================
    // Step 4: Win payout (credit $25.00) - Balance: 101000 ($1010.00)
    // =================================================================
    expect(events[3]).toMatchObject({
      step: 4,
      action: 'CREDIT_WIN',
      type: 'CREDIT',
      balanceAfter: 101000,
    });

    // =================================================================
    // Step 5: Bet3 on new round (debit $2.00) - Balance: 100800 ($1008.00)
    // =================================================================
    expect(events[4]).toMatchObject({
      step: 5,
      action: 'DEBIT_BET3',
      type: 'DEBIT',
      balanceAfter: 100800,
    });

    // =================================================================
    // Step 6: Rollback bet3 - Balance returns to 101000 ($1010.00)
    // =================================================================
    expect(events[5]).toMatchObject({
      step: 6,
      action: 'ROLLBACK_BET3',
      type: 'ROLLBACK',
      balanceAfter: 101000,
    });
    expect(events[5].tombstone).toBeFalsy();

    // =================================================================
    // Step 7: Replay bet1 (idempotency test)
    // The balance returned is from the cached response (99000 at time
    // of original debit). The important thing is alreadyProcessed=true
    // and the actual wallet was NOT debited again.
    // =================================================================
    expect(events[6]).toMatchObject({
      step: 7,
      action: 'DEBIT_BET1_REPLAY',
      type: 'REPLAY',
      alreadyProcessed: true,
    });
    expect(events[6].transactionId).toBeDefined();

    // =================================================================
    // Step 8: Final balance check - 101000 ($1010.00)
    // Confirms the wallet was never double-charged by the replay.
    // =================================================================
    expect(events[7]).toMatchObject({
      step: 8,
      action: 'FINAL_BALANCE',
      type: 'BALANCE_CHECK',
      balanceAfter: 101000,
    });

    // =================================================================
    // Final balance from response
    // =================================================================
    expect(response.body.finalBalance).toBe(101000);
  });

  it('should return 404 for non-existent user', async () => {
    const response = await makeRequest('POST', '/casino/simulateRound', {
      userId: 99999,
      gameId: 1,
      currency: 'USD',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('should return 404 for non-existent game', async () => {
    const response = await makeRequest('POST', '/casino/simulateRound', {
      userId: 1,
      gameId: 99999,
      currency: 'USD',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('GAME_NOT_FOUND');
  });

  it('should return 404 for non-existent wallet currency', async () => {
    const response = await makeRequest('POST', '/casino/simulateRound', {
      userId: 1,
      gameId: 1,
      currency: 'EUR',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('WALLET_NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// Helper: make HTTP request to the running server
// ---------------------------------------------------------------------------

function makeRequest(
  method: string,
  path: string,
  body: object
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);

    const options: http.RequestOptions = {
      hostname: '127.0.0.1',
      port: PORT,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };

    const req = http.request(options, (res) => {
      let responseBody = '';
      res.on('data', (chunk) => {
        responseBody += chunk;
      });
      res.on('end', () => {
        try {
          resolve({
            status: res.statusCode ?? 500,
            body: JSON.parse(responseBody),
          });
        } catch {
          resolve({
            status: res.statusCode ?? 500,
            body: responseBody,
          });
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}
