/**
 * Unit Tests: Wallet Service
 *
 * Tests debitWallet, creditWallet, rollbackTransaction, and getBalance
 * from casino/services/walletService.ts.
 *
 * The walletService imports the Prisma client from casinoRepository and
 * uses $transaction with raw queries. We mock the entire @prisma/client
 * and the repository's exported prisma instance.
 */

// ---------------------------------------------------------------------------
// Mock Prisma before importing the module under test
// ---------------------------------------------------------------------------

const mockFindUniqueTransaction = jest.fn();
const mockFindFirstTransaction = jest.fn();
const mockCreateTransaction = jest.fn();
const mockUpdateWallet = jest.fn();
const mockFindUniqueWallet = jest.fn();
const mockQueryRaw = jest.fn();

// The $transaction mock executes the callback with our mock tx object
const mockTransaction = jest.fn(async (callback: (tx: any) => Promise<any>, _options?: any) => {
  const tx = {
    cASINO_TRANSACTIONS: {
      findUnique: mockFindUniqueTransaction,
      findFirst: mockFindFirstTransaction,
      create: mockCreateTransaction,
    },
    cASINO_WALLETS: {
      update: mockUpdateWallet,
    },
    $queryRaw: mockQueryRaw,
  };
  return callback(tx);
});

const mockPrisma = {
  cASINO_WALLETS: {
    findUnique: mockFindUniqueWallet,
  },
  $transaction: mockTransaction,
};

// Mock the casinoRepository module to replace the exported prisma client
jest.mock('../../src/casino/repositories/casinoRepository', () => ({
  prisma: mockPrisma,
}));

// Now import the module under test (after mocks are in place)
import {
  getBalance,
  debitWallet,
  creditWallet,
  rollbackTransaction,
} from '../../src/casino/services/walletService';
import { InsufficientBalanceError, RollbackNotAllowedError } from '../../src/shared/errors/AppError';

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------

describe('WalletService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // getBalance
  // =========================================================================
  describe('getBalance', () => {
    it('should return the playable balance for a valid wallet', async () => {
      mockFindUniqueWallet.mockResolvedValue({
        id: 1,
        playableBalance: BigInt(100000),
      });

      const balance = await getBalance(1);

      expect(balance).toBe(BigInt(100000));
      expect(mockFindUniqueWallet).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('should throw an error if the wallet is not found', async () => {
      mockFindUniqueWallet.mockResolvedValue(null);

      await expect(getBalance(999)).rejects.toThrow('Wallet 999 not found');
    });
  });

  // =========================================================================
  // debitWallet
  // =========================================================================
  describe('debitWallet', () => {
    const walletId = 1;
    const sessionId = 10;
    const amount = BigInt(1000);
    const externalTransactionId = 'BET_tx-001';
    const externalRoundId = 'ROUND_001';

    it('should debit the wallet and return the new balance', async () => {
      // No existing transaction (not idempotent)
      mockFindUniqueTransaction.mockResolvedValue(null);
      // Lock wallet row
      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(100000) },
      ]);
      // Update wallet succeeds
      mockUpdateWallet.mockResolvedValue({});
      // Create transaction succeeds
      mockCreateTransaction.mockResolvedValue({});

      const result = await debitWallet(
        walletId,
        sessionId,
        amount,
        externalTransactionId,
        externalRoundId
      );

      expect(result.balanceAfter).toBe(BigInt(99000));
      expect(result.alreadyProcessed).toBe(false);

      // Verify wallet was updated with the new balance
      expect(mockUpdateWallet).toHaveBeenCalledWith({
        where: { id: walletId },
        data: { playableBalance: BigInt(99000) },
      });

      // Verify transaction record was created
      expect(mockCreateTransaction).toHaveBeenCalledWith({
        data: expect.objectContaining({
          walletId,
          sessionId,
          transactionType: 'DEBIT',
          amount,
          externalTransactionId,
          externalRoundId,
          balanceAfter: BigInt(99000),
        }),
      });
    });

    it('should return cached response for idempotent (duplicate) transaction', async () => {
      const cachedResponse = { success: true, balance: 99000, transactionId: externalTransactionId };
      mockFindUniqueTransaction.mockResolvedValue({
        balanceAfter: BigInt(99000),
        responseCache: cachedResponse,
      });

      const result = await debitWallet(
        walletId,
        sessionId,
        amount,
        externalTransactionId,
        externalRoundId
      );

      expect(result.alreadyProcessed).toBe(true);
      expect(result.balanceAfter).toBe(BigInt(99000));
      expect(result.cachedResponse).toEqual(cachedResponse);

      // Should NOT have locked wallet or created new records
      expect(mockQueryRaw).not.toHaveBeenCalled();
      expect(mockUpdateWallet).not.toHaveBeenCalled();
      expect(mockCreateTransaction).not.toHaveBeenCalled();
    });

    it('should throw InsufficientBalanceError when balance is too low', async () => {
      mockFindUniqueTransaction.mockResolvedValue(null);
      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(500) }, // Only 500 cents, need 1000
      ]);

      await expect(
        debitWallet(walletId, sessionId, amount, externalTransactionId, externalRoundId)
      ).rejects.toThrow(InsufficientBalanceError);
    });

    it('should throw an error when wallet is not found during lock', async () => {
      mockFindUniqueTransaction.mockResolvedValue(null);
      mockQueryRaw.mockResolvedValue([]); // No wallet rows

      await expect(
        debitWallet(walletId, sessionId, amount, externalTransactionId, externalRoundId)
      ).rejects.toThrow('Wallet 1 not found');
    });

    it('should debit exact balance (zero remaining)', async () => {
      mockFindUniqueTransaction.mockResolvedValue(null);
      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(1000) },
      ]);
      mockUpdateWallet.mockResolvedValue({});
      mockCreateTransaction.mockResolvedValue({});

      const result = await debitWallet(
        walletId,
        sessionId,
        BigInt(1000),
        externalTransactionId,
        externalRoundId
      );

      expect(result.balanceAfter).toBe(BigInt(0));
      expect(result.alreadyProcessed).toBe(false);
    });
  });

  // =========================================================================
  // creditWallet
  // =========================================================================
  describe('creditWallet', () => {
    const walletId = 1;
    const sessionId = 10;
    const amount = BigInt(2500);
    const externalTransactionId = 'WIN_tx-001';
    const externalRoundId = 'ROUND_001';

    it('should credit the wallet and return the new balance', async () => {
      mockFindUniqueTransaction.mockResolvedValue(null);
      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(98500) },
      ]);
      mockUpdateWallet.mockResolvedValue({});
      mockCreateTransaction.mockResolvedValue({});

      const result = await creditWallet(
        walletId,
        sessionId,
        amount,
        externalTransactionId,
        externalRoundId
      );

      expect(result.balanceAfter).toBe(BigInt(101000));
      expect(result.alreadyProcessed).toBe(false);

      expect(mockUpdateWallet).toHaveBeenCalledWith({
        where: { id: walletId },
        data: { playableBalance: BigInt(101000) },
      });

      expect(mockCreateTransaction).toHaveBeenCalledWith({
        data: expect.objectContaining({
          transactionType: 'CREDIT',
          amount,
          relatedExternalTransactionId: null,
        }),
      });
    });

    it('should include relatedTransactionId when provided', async () => {
      mockFindUniqueTransaction.mockResolvedValue(null);
      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(90000) },
      ]);
      mockUpdateWallet.mockResolvedValue({});
      mockCreateTransaction.mockResolvedValue({});

      await creditWallet(
        walletId,
        sessionId,
        amount,
        externalTransactionId,
        externalRoundId,
        'BET_tx-001'
      );

      expect(mockCreateTransaction).toHaveBeenCalledWith({
        data: expect.objectContaining({
          relatedExternalTransactionId: 'BET_tx-001',
        }),
      });
    });

    it('should return cached response for idempotent credit', async () => {
      const cachedResponse = { success: true, balance: 101000, transactionId: externalTransactionId };
      mockFindUniqueTransaction.mockResolvedValue({
        balanceAfter: BigInt(101000),
        responseCache: cachedResponse,
      });

      const result = await creditWallet(
        walletId,
        sessionId,
        amount,
        externalTransactionId,
        externalRoundId
      );

      expect(result.alreadyProcessed).toBe(true);
      expect(result.cachedResponse).toEqual(cachedResponse);
      expect(mockQueryRaw).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // rollbackTransaction
  // =========================================================================
  describe('rollbackTransaction', () => {
    const walletId = 1;
    const sessionId = 10;
    const rollbackTxId = 'ROLLBACK_tx-001';
    const roundId = 'ROUND_002';
    const originalTxId = 'BET_tx-003';

    it('should rollback a DEBIT transaction and return refunded balance', async () => {
      // Rollback tx does not exist yet
      mockFindUniqueTransaction
        .mockResolvedValueOnce(null) // Check rollback idempotency
        .mockResolvedValueOnce({      // Find original transaction
          transactionType: 'DEBIT',
          amount: BigInt(200),
        });

      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(100800) },
      ]);

      // No credit exists for this round
      mockFindFirstTransaction.mockResolvedValue(null);

      mockUpdateWallet.mockResolvedValue({});
      mockCreateTransaction.mockResolvedValue({});

      const result = await rollbackTransaction(
        walletId,
        sessionId,
        rollbackTxId,
        roundId,
        originalTxId
      );

      expect(result.balanceAfter).toBe(BigInt(101000));
      expect(result.alreadyProcessed).toBe(false);
      expect(result.tombstone).toBe(false);

      expect(mockUpdateWallet).toHaveBeenCalledWith({
        where: { id: walletId },
        data: { playableBalance: BigInt(101000) },
      });

      expect(mockCreateTransaction).toHaveBeenCalledWith({
        data: expect.objectContaining({
          transactionType: 'ROLLBACK',
          amount: BigInt(200),
          relatedExternalTransactionId: originalTxId,
        }),
      });
    });

    it('should create a tombstone when original transaction is not found', async () => {
      mockFindUniqueTransaction
        .mockResolvedValueOnce(null) // Rollback idempotency check
        .mockResolvedValueOnce(null); // Original tx not found

      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(101000) },
      ]);

      mockCreateTransaction.mockResolvedValue({});

      const result = await rollbackTransaction(
        walletId,
        sessionId,
        rollbackTxId,
        roundId,
        originalTxId
      );

      expect(result.tombstone).toBe(true);
      expect(result.alreadyProcessed).toBe(false);
      expect(result.balanceAfter).toBe(BigInt(101000));

      // Should NOT update wallet (balance unchanged for tombstone)
      expect(mockUpdateWallet).not.toHaveBeenCalled();

      expect(mockCreateTransaction).toHaveBeenCalledWith({
        data: expect.objectContaining({
          transactionType: 'ROLLBACK_TOMBSTONE',
          amount: BigInt(0),
          balanceAfter: BigInt(101000),
        }),
      });
    });

    it('should return cached response for idempotent rollback', async () => {
      const cachedResponse = {
        success: true,
        balance: 101000,
        transactionId: rollbackTxId,
        tombstone: false,
      };
      mockFindUniqueTransaction.mockResolvedValueOnce({
        balanceAfter: BigInt(101000),
        responseCache: cachedResponse,
        transactionType: 'ROLLBACK',
      });

      const result = await rollbackTransaction(
        walletId,
        sessionId,
        rollbackTxId,
        roundId,
        originalTxId
      );

      expect(result.alreadyProcessed).toBe(true);
      expect(result.tombstone).toBe(false);
      expect(result.cachedResponse).toEqual(cachedResponse);
    });

    it('should return tombstone=true for idempotent rollback of tombstone', async () => {
      mockFindUniqueTransaction.mockResolvedValueOnce({
        balanceAfter: BigInt(101000),
        responseCache: {},
        transactionType: 'ROLLBACK_TOMBSTONE',
      });

      const result = await rollbackTransaction(
        walletId,
        sessionId,
        rollbackTxId,
        roundId,
        originalTxId
      );

      expect(result.alreadyProcessed).toBe(true);
      expect(result.tombstone).toBe(true);
    });

    it('should throw RollbackNotAllowedError when original tx is a CREDIT', async () => {
      mockFindUniqueTransaction
        .mockResolvedValueOnce(null) // Rollback idempotency
        .mockResolvedValueOnce({      // Original tx is a CREDIT
          transactionType: 'CREDIT',
          amount: BigInt(2500),
        });

      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(101000) },
      ]);

      await expect(
        rollbackTransaction(walletId, sessionId, rollbackTxId, roundId, originalTxId)
      ).rejects.toThrow(RollbackNotAllowedError);
    });

    it('should throw RollbackNotAllowedError when round already has a payout', async () => {
      mockFindUniqueTransaction
        .mockResolvedValueOnce(null) // Rollback idempotency
        .mockResolvedValueOnce({      // Original tx is DEBIT
          transactionType: 'DEBIT',
          amount: BigInt(1000),
        });

      mockQueryRaw.mockResolvedValue([
        { id: walletId, playable_balance: BigInt(99000) },
      ]);

      // A CREDIT exists for this round
      mockFindFirstTransaction.mockResolvedValue({
        id: 99,
        transactionType: 'CREDIT',
        externalRoundId: roundId,
      });

      await expect(
        rollbackTransaction(walletId, sessionId, rollbackTxId, roundId, originalTxId)
      ).rejects.toThrow(RollbackNotAllowedError);
    });
  });
});
