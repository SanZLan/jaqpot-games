/**
 * Integration Tests: Casino Endpoints
 *
 * Tests the Casino HTTP endpoints (getBalance, debit, credit, rollback,
 * launchGame) using supertest against the actual Express app.
 *
 * We mock the service layer (walletService, sessionService) and
 * casinoRepository to isolate HTTP/routing/middleware behavior from
 * database concerns.
 *
 * HMAC-authenticated endpoints require a valid x-casino-signature header
 * computed with the test CASINO_SECRET from setup.ts.
 */

import { signBody } from '../../src/shared/utils/hmac';

// ---------------------------------------------------------------------------
// Mocks - must be set up BEFORE importing app
// ---------------------------------------------------------------------------

// Mock walletService
const mockGetBalance = jest.fn();
const mockDebitWallet = jest.fn();
const mockCreditWallet = jest.fn();
const mockRollbackTransaction = jest.fn();

jest.mock('../../src/casino/services/walletService', () => ({
  getBalance: mockGetBalance,
  debitWallet: mockDebitWallet,
  creditWallet: mockCreditWallet,
  rollbackTransaction: mockRollbackTransaction,
}));

// Mock sessionService
const mockValidateSession = jest.fn();
const mockCreateGameSession = jest.fn();
const mockUpdateProviderSessionId = jest.fn();

jest.mock('../../src/casino/services/sessionService', () => ({
  validateSession: mockValidateSession,
  createGameSession: mockCreateGameSession,
  updateProviderSessionId: mockUpdateProviderSessionId,
  getSessionByToken: jest.fn(),
}));

// Mock casinoRepository (used by launchGame controller)
const mockFindUserById = jest.fn();
const mockFindWalletByUserAndCurrency = jest.fn();
const mockFindGameById = jest.fn();

jest.mock('../../src/casino/repositories/casinoRepository', () => ({
  findUserById: mockFindUserById,
  findWalletByUserAndCurrency: mockFindWalletByUserAndCurrency,
  findGameById: mockFindGameById,
  findSessionByToken: jest.fn(),
  prisma: {},
}));

// Mock the httpClient to prevent real HTTP calls to the provider
const mockProviderClientPost = jest.fn();
jest.mock('../../src/shared/utils/httpClient', () => ({
  providerClient: {
    post: mockProviderClientPost,
  },
  casinoClient: {
    post: jest.fn(),
  },
}));

// Mock providerRepository (loaded by provider routes even though we only test casino)
jest.mock('../../src/provider/repositories/providerRepository', () => ({
  findCasinoByCode: jest.fn(),
  findGameByGameId: jest.fn(),
  findOrCreateCasinoUser: jest.fn(),
  createRound: jest.fn(),
  createBet: jest.fn(),
  findRoundById: jest.fn(),
  updateRoundAmounts: jest.fn(),
  prisma: {},
}));

import request from 'supertest';
import app from '../../src/app';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CASINO_SECRET = 'test-casino-secret';

/** Create a valid HMAC signature for a given body using the test casino secret. */
function signForCasino(body: object): string {
  return signBody(body, CASINO_SECRET);
}

/** Build a mock session object that sessionService.validateSession returns. */
function buildMockSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    token: 'session-token-abc',
    userId: 1,
    walletId: 1,
    gameId: 1,
    isActive: true,
    wallet: {
      id: 1,
      currencyCode: 'USD',
      playableBalance: BigInt(100000),
    },
    game: {
      id: 1,
      name: 'Lucky Slots',
      providerGameId: 'SLOTS_001',
      provider: {
        id: 1,
        code: 'JAQPOT',
        apiEndpoint: 'http://localhost:3000/provider',
        secretKey: 'test-provider-secret',
        isDisabled: false,
      },
    },
    user: { id: 1, username: 'testplayer' },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------

describe('Casino Endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // POST /casino/getBalance
  // =========================================================================
  describe('POST /casino/getBalance', () => {
    const body = { sessionToken: 'session-token-abc', playerId: 1 };

    it('should return balance and currency for a valid session', async () => {
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockGetBalance.mockResolvedValue(BigInt(100000));

      const res = await request(app)
        .post('/casino/getBalance')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        balance: 100000,
        currency: 'USD',
      });
    });

    it('should return 401 when HMAC signature is missing', async () => {
      const res = await request(app)
        .post('/casino/getBalance')
        .send(body);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    });

    it('should return 401 when HMAC signature is invalid', async () => {
      const res = await request(app)
        .post('/casino/getBalance')
        .set('x-casino-signature', 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef')
        .send(body);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    });

    it('should return 404 when session is not found', async () => {
      const { SessionNotFoundError } = require('../../src/shared/errors/AppError');
      mockValidateSession.mockRejectedValue(new SessionNotFoundError());

      const res = await request(app)
        .post('/casino/getBalance')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SESSION_NOT_FOUND');
    });
  });

  // =========================================================================
  // POST /casino/debit
  // =========================================================================
  describe('POST /casino/debit', () => {
    const body = {
      sessionToken: 'session-token-abc',
      playerId: 1,
      transactionId: 'BET_tx-001',
      roundId: 'ROUND_001',
      amount: 1000,
      currency: 'USD',
    };

    it('should debit successfully and return new balance', async () => {
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockDebitWallet.mockResolvedValue({
        balanceAfter: BigInt(99000),
        alreadyProcessed: false,
      });

      const res = await request(app)
        .post('/casino/debit')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        balance: 99000,
        transactionId: 'BET_tx-001',
      });
    });

    it('should return cached response for duplicate transaction', async () => {
      const cachedResponse = {
        success: true,
        balance: 99000,
        transactionId: 'BET_tx-001',
      };
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockDebitWallet.mockResolvedValue({
        balanceAfter: BigInt(99000),
        alreadyProcessed: true,
        cachedResponse,
      });

      const res = await request(app)
        .post('/casino/debit')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(cachedResponse);
    });

    it('should return 400 for insufficient balance', async () => {
      const { InsufficientBalanceError } = require('../../src/shared/errors/AppError');
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockDebitWallet.mockRejectedValue(new InsufficientBalanceError());

      const res = await request(app)
        .post('/casino/debit')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INSUFFICIENT_BALANCE');
    });

    it('should return 401 without valid signature', async () => {
      const res = await request(app)
        .post('/casino/debit')
        .send(body);

      expect(res.status).toBe(401);
    });
  });

  // =========================================================================
  // POST /casino/credit
  // =========================================================================
  describe('POST /casino/credit', () => {
    const body = {
      sessionToken: 'session-token-abc',
      playerId: 1,
      transactionId: 'WIN_tx-001',
      roundId: 'ROUND_001',
      amount: 2500,
      currency: 'USD',
      relatedTransactionId: 'BET_tx-001',
    };

    it('should credit successfully and return new balance', async () => {
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockCreditWallet.mockResolvedValue({
        balanceAfter: BigInt(101000),
        alreadyProcessed: false,
      });

      const res = await request(app)
        .post('/casino/credit')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        balance: 101000,
        transactionId: 'WIN_tx-001',
      });
    });

    it('should return cached response for duplicate credit', async () => {
      const cachedResponse = {
        success: true,
        balance: 101000,
        transactionId: 'WIN_tx-001',
      };
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockCreditWallet.mockResolvedValue({
        balanceAfter: BigInt(101000),
        alreadyProcessed: true,
        cachedResponse,
      });

      const res = await request(app)
        .post('/casino/credit')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(cachedResponse);
    });

    it('should return 401 without valid signature', async () => {
      const res = await request(app)
        .post('/casino/credit')
        .send(body);

      expect(res.status).toBe(401);
    });
  });

  // =========================================================================
  // POST /casino/rollback
  // =========================================================================
  describe('POST /casino/rollback', () => {
    const body = {
      sessionToken: 'session-token-abc',
      playerId: 1,
      transactionId: 'ROLLBACK_tx-001',
      roundId: 'ROUND_002',
      originalTransactionId: 'BET_tx-003',
    };

    it('should rollback successfully and return refunded balance', async () => {
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockRollbackTransaction.mockResolvedValue({
        balanceAfter: BigInt(101000),
        alreadyProcessed: false,
        tombstone: false,
      });

      const res = await request(app)
        .post('/casino/rollback')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        balance: 101000,
        transactionId: 'ROLLBACK_tx-001',
      });
      // tombstone should be undefined (false is filtered out by the controller)
      expect(res.body.tombstone).toBeUndefined();
    });

    it('should return tombstone=true when original transaction not found', async () => {
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockRollbackTransaction.mockResolvedValue({
        balanceAfter: BigInt(101000),
        alreadyProcessed: false,
        tombstone: true,
      });

      const res = await request(app)
        .post('/casino/rollback')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body.tombstone).toBe(true);
    });

    it('should return 400 when rollback is not allowed', async () => {
      const { RollbackNotAllowedError } = require('../../src/shared/errors/AppError');
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockRollbackTransaction.mockRejectedValue(
        new RollbackNotAllowedError('Only DEBIT transactions can be rolled back')
      );

      const res = await request(app)
        .post('/casino/rollback')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ROLLBACK_NOT_ALLOWED');
    });

    it('should return cached response for idempotent rollback', async () => {
      const cachedResponse = {
        success: true,
        balance: 101000,
        transactionId: 'ROLLBACK_tx-001',
        tombstone: false,
      };
      mockValidateSession.mockResolvedValue(buildMockSession());
      mockRollbackTransaction.mockResolvedValue({
        balanceAfter: BigInt(101000),
        alreadyProcessed: true,
        cachedResponse,
        tombstone: false,
      });

      const res = await request(app)
        .post('/casino/rollback')
        .set('x-casino-signature', signForCasino(body))
        .send(body);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(cachedResponse);
    });
  });

  // =========================================================================
  // POST /casino/launchGame
  // =========================================================================
  describe('POST /casino/launchGame', () => {
    const body = { userId: 1, gameId: 1, currency: 'USD' };

    it('should launch a game and return session info', async () => {
      mockFindUserById.mockResolvedValue({ id: 1, username: 'testplayer' });
      mockFindWalletByUserAndCurrency.mockResolvedValue({
        id: 1,
        userId: 1,
        currencyCode: 'USD',
        playableBalance: BigInt(100000),
      });
      mockFindGameById.mockResolvedValue({
        id: 1,
        name: 'Lucky Slots',
        isActive: true,
        providerGameId: 'SLOTS_001',
        provider: {
          id: 1,
          code: 'JAQPOT',
          apiEndpoint: 'http://localhost:3000/provider',
          isDisabled: false,
        },
      });
      mockCreateGameSession.mockResolvedValue({
        id: 10,
        token: 'mock-session-token',
      });
      mockProviderClientPost.mockResolvedValue({
        data: {
          sessionId: 'PROV_mock-session',
          gameUrl: 'https://games.jaqpot.io/play/SLOTS_001?session=PROV_mock-session',
        },
      });
      mockUpdateProviderSessionId.mockResolvedValue({});

      const res = await request(app)
        .post('/casino/launchGame')
        .send(body);

      // launchGame is a public endpoint (no HMAC required)
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('sessionToken');
      expect(res.body).toHaveProperty('providerSessionId', 'PROV_mock-session');
      expect(res.body).toHaveProperty('gameUrl');
    });

    it('should return 404 when user is not found', async () => {
      mockFindUserById.mockResolvedValue(null);

      const res = await request(app)
        .post('/casino/launchGame')
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('USER_NOT_FOUND');
    });

    it('should return 404 when wallet is not found', async () => {
      mockFindUserById.mockResolvedValue({ id: 1 });
      mockFindWalletByUserAndCurrency.mockResolvedValue(null);

      const res = await request(app)
        .post('/casino/launchGame')
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('WALLET_NOT_FOUND');
    });

    it('should return 404 when game is not found', async () => {
      mockFindUserById.mockResolvedValue({ id: 1 });
      mockFindWalletByUserAndCurrency.mockResolvedValue({ id: 1 });
      mockFindGameById.mockResolvedValue(null);

      const res = await request(app)
        .post('/casino/launchGame')
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('GAME_NOT_FOUND');
    });

    it('should return 404 when game is inactive', async () => {
      mockFindUserById.mockResolvedValue({ id: 1 });
      mockFindWalletByUserAndCurrency.mockResolvedValue({ id: 1 });
      mockFindGameById.mockResolvedValue({
        id: 1,
        isActive: false,
        provider: { isDisabled: false },
      });

      const res = await request(app)
        .post('/casino/launchGame')
        .send(body);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('GAME_NOT_FOUND');
    });
  });

  // =========================================================================
  // GET /health
  // =========================================================================
  describe('GET /health', () => {
    it('should return status ok', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });
  });
});
