/**
 * Integration Tests: Provider Endpoints
 *
 * Tests the Provider HTTP endpoints (launch, simulate) using supertest
 * against the actual Express app.
 *
 * Provider endpoints require x-provider-signature HMAC authentication.
 * We mock the provider repository, round service, and casino API client
 * to isolate HTTP/routing/middleware behavior.
 */

import { signBody } from '../../src/shared/utils/hmac';

// ---------------------------------------------------------------------------
// Mocks - must be set up BEFORE importing app
// ---------------------------------------------------------------------------

// Mock providerRepository
const mockFindCasinoByCode = jest.fn();
const mockFindGameByGameId = jest.fn();
const mockFindOrCreateCasinoUser = jest.fn();
const mockCreateRound = jest.fn();
const mockCreateBet = jest.fn();
const mockFindRoundById = jest.fn();
const mockUpdateRoundAmounts = jest.fn();

jest.mock('../../src/provider/repositories/providerRepository', () => ({
  findCasinoByCode: mockFindCasinoByCode,
  findGameByGameId: mockFindGameByGameId,
  findOrCreateCasinoUser: mockFindOrCreateCasinoUser,
  createRound: mockCreateRound,
  createBet: mockCreateBet,
  findRoundById: mockFindRoundById,
  updateRoundAmounts: mockUpdateRoundAmounts,
  prisma: {},
}));

// Mock casinoApiClient (used by simulate controller)
const mockCasinoGetBalance = jest.fn();
const mockCasinoDebit = jest.fn();
const mockCasinoCredit = jest.fn();
const mockCasinoRollback = jest.fn();

jest.mock('../../src/provider/services/casinoApiClient', () => ({
  getBalance: mockCasinoGetBalance,
  debit: mockCasinoDebit,
  credit: mockCasinoCredit,
  rollback: mockCasinoRollback,
}));

// Mock casinoRepository (loaded by casino routes)
jest.mock('../../src/casino/repositories/casinoRepository', () => ({
  findUserById: jest.fn(),
  findWalletByUserAndCurrency: jest.fn(),
  findGameById: jest.fn(),
  findSessionByToken: jest.fn(),
  createSession: jest.fn(),
  updateSessionProviderSessionId: jest.fn(),
  prisma: {},
}));

// Mock walletService (loaded by casino controllers)
jest.mock('../../src/casino/services/walletService', () => ({
  getBalance: jest.fn(),
  debitWallet: jest.fn(),
  creditWallet: jest.fn(),
  rollbackTransaction: jest.fn(),
}));

// Mock sessionService (loaded by casino controllers)
jest.mock('../../src/casino/services/sessionService', () => ({
  validateSession: jest.fn(),
  createGameSession: jest.fn(),
  updateProviderSessionId: jest.fn(),
  getSessionByToken: jest.fn(),
}));

// Mock httpClient to prevent real HTTP calls
jest.mock('../../src/shared/utils/httpClient', () => ({
  providerClient: { post: jest.fn() },
  casinoClient: { post: jest.fn() },
}));

import request from 'supertest';
import app from '../../src/app';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PROVIDER_SECRET = 'test-provider-secret';

function signForProvider(body: object): string {
  return signBody(body, PROVIDER_SECRET);
}

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------

describe('Provider Endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // POST /provider/launch
  // =========================================================================
  describe('POST /provider/launch', () => {
    const body = {
      sessionToken: 'session-token-abc',
      playerId: 1,
      gameId: 'SLOTS_001',
      currency: 'USD',
      casinoCode: 'JAQPOT',
    };

    it('should launch successfully and return sessionId and gameUrl', async () => {
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: true,
      });
      mockFindGameByGameId.mockResolvedValue({
        id: 1,
        gameId: 'SLOTS_001',
        isActive: true,
      });
      mockFindOrCreateCasinoUser.mockResolvedValue({
        id: 1,
        casinoId: 1,
        externalUserId: '1',
      });

      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('sessionId');
      expect(res.body.sessionId).toMatch(/^PROV_/);
      expect(res.body).toHaveProperty('gameUrl');
      expect(res.body.gameUrl).toContain('SLOTS_001');
    });

    it('should return 401 when signature is missing', async () => {
      const res = await request(app)
        .post('/provider/launch')
        .send(body);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    });

    it('should return 401 when signature is invalid', async () => {
      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
        .send(body);

      expect(res.status).toBe(401);
    });

    it('should return 404 when casino is not found', async () => {
      mockFindCasinoByCode.mockResolvedValue(null);

      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CASINO_NOT_FOUND');
    });

    it('should return 400 when casino is inactive', async () => {
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: false,
      });

      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CASINO_INACTIVE');
    });

    it('should return 404 when game is not found', async () => {
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: true,
      });
      mockFindGameByGameId.mockResolvedValue(null);

      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('GAME_NOT_FOUND');
    });

    it('should return 404 when game is inactive', async () => {
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: true,
      });
      mockFindGameByGameId.mockResolvedValue({
        id: 1,
        gameId: 'SLOTS_001',
        isActive: false,
      });

      const res = await request(app)
        .post('/provider/launch')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('GAME_NOT_FOUND');
    });
  });

  // =========================================================================
  // POST /provider/simulate
  // =========================================================================
  describe('POST /provider/simulate', () => {
    const body = {
      sessionToken: 'session-token-abc',
      playerId: 1,
    };

    it('should execute the 8-step simulation and return events', async () => {
      // Setup: casino and game exist
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: true,
      });
      mockFindGameByGameId.mockResolvedValue({
        id: 1,
        gameId: 'SLOTS_001',
        isActive: true,
      });
      mockFindOrCreateCasinoUser.mockResolvedValue({
        id: 1,
        casinoId: 1,
        externalUserId: '1',
      });
      mockCreateRound.mockResolvedValue({ id: 100 });
      mockCreateBet.mockResolvedValue({});
      mockFindRoundById.mockResolvedValue({
        id: 100,
        bets: [
          { betType: 'BET', amount: BigInt(1000) },
          { betType: 'BET', amount: BigInt(500) },
          { betType: 'PAYOUT', amount: BigInt(2500) },
        ],
      });
      mockUpdateRoundAmounts.mockResolvedValue({});

      // Casino API client responses (8 steps)
      // Step 1: Balance check
      mockCasinoGetBalance.mockResolvedValueOnce({ balance: 100000, currency: 'USD' });
      // Step 2: Bet1 debit
      mockCasinoDebit.mockResolvedValueOnce({ success: true, balance: 99000, transactionId: 'BET_1' });
      // Step 3: Bet2 debit
      mockCasinoDebit.mockResolvedValueOnce({ success: true, balance: 98500, transactionId: 'BET_2' });
      // Step 4: Win credit
      mockCasinoCredit.mockResolvedValueOnce({ success: true, balance: 101000, transactionId: 'WIN_1' });
      // Step 5: Bet3 debit (for rollback)
      mockCasinoDebit.mockResolvedValueOnce({ success: true, balance: 100800, transactionId: 'BET_3' });
      // Step 6: Rollback bet3
      mockCasinoRollback.mockResolvedValueOnce({ success: true, balance: 101000, transactionId: 'RB_1', tombstone: false });
      // Step 7: Replay bet1 (idempotent)
      mockCasinoDebit.mockResolvedValueOnce({ success: true, balance: 99000, transactionId: 'BET_1' });
      // Step 8: Final balance
      mockCasinoGetBalance.mockResolvedValueOnce({ balance: 101000, currency: 'USD' });

      const res = await request(app)
        .post('/provider/simulate')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.events).toHaveLength(8);

      // Verify event types in order
      expect(res.body.events[0].type).toBe('BALANCE_CHECK');
      expect(res.body.events[1].type).toBe('DEBIT');
      expect(res.body.events[2].type).toBe('DEBIT');
      expect(res.body.events[3].type).toBe('CREDIT');
      expect(res.body.events[4].type).toBe('DEBIT');
      expect(res.body.events[5].type).toBe('ROLLBACK');
      expect(res.body.events[6].type).toBe('REPLAY');
      expect(res.body.events[7].type).toBe('BALANCE_CHECK');

      // Verify step numbers
      for (let i = 0; i < 8; i++) {
        expect(res.body.events[i].step).toBe(i + 1);
      }
    });

    it('should return 401 when signature is missing', async () => {
      const res = await request(app)
        .post('/provider/simulate')
        .send(body);

      expect(res.status).toBe(401);
    });

    it('should return 500 with partial events when simulation fails mid-way', async () => {
      mockFindCasinoByCode.mockResolvedValue({
        id: 1,
        casinoCode: 'JAQPOT',
        isActive: true,
      });
      mockFindGameByGameId.mockResolvedValue({
        id: 1,
        gameId: 'SLOTS_001',
        isActive: true,
      });
      mockFindOrCreateCasinoUser.mockResolvedValue({
        id: 1,
        casinoId: 1,
        externalUserId: '1',
      });

      // Step 1 succeeds
      mockCasinoGetBalance.mockResolvedValueOnce({ balance: 100000, currency: 'USD' });
      // Step 2 fails
      mockCasinoDebit.mockRejectedValueOnce(new Error('Connection timeout'));

      const res = await request(app)
        .post('/provider/simulate')
        .set('x-provider-signature', signForProvider(body))
        .send(body);

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      // Should have partial events (step 1 balance check + error event)
      expect(res.body.events.length).toBeGreaterThanOrEqual(1);
    });
  });
});
