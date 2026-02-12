import { Prisma } from '@prisma/client';
import { prisma } from '../repositories/casinoRepository';
import {
  InsufficientBalanceError,
  RollbackNotAllowedError,
} from '../../shared/errors/AppError';

// =============================================================================
// Wallet Service
//
// All balance-modifying operations are wrapped in Prisma interactive
// transactions with Serializable isolation and explicit row locking
// (SELECT ... FOR UPDATE) to prevent race conditions.
//
// Each operation checks for idempotency FIRST by looking up the
// externalTransactionId. If the transaction already exists, the cached
// response is returned without modifying the wallet.
// =============================================================================

/** Shape returned by wallet mutation operations. */
interface WalletOperationResult {
  balanceAfter: bigint;
  alreadyProcessed: boolean;
  cachedResponse?: unknown;
}

/** Shape returned by the rollback operation. */
interface RollbackResult {
  balanceAfter: bigint;
  alreadyProcessed: boolean;
  cachedResponse?: unknown;
  tombstone: boolean;
}

/**
 * Read the current playable balance for a wallet.
 *
 * @param walletId - The wallet's primary key
 * @returns The current playable balance as BigInt (cents)
 * @throws Error if wallet not found
 */
export async function getBalance(walletId: number): Promise<bigint> {
  const wallet = await prisma.cASINO_WALLETS.findUnique({
    where: { id: walletId },
  });
  if (!wallet) {
    throw new Error(`Wallet ${walletId} not found`);
  }
  return wallet.playableBalance;
}

/**
 * Atomically debit (subtract) an amount from a wallet.
 *
 * Uses a serializable transaction with row locking to ensure atomicity:
 * 1. Check idempotency (externalTransactionId)
 * 2. Lock wallet row (SELECT ... FOR UPDATE)
 * 3. Validate sufficient balance
 * 4. Calculate new balance
 * 5. Update wallet
 * 6. Create transaction record with response cache
 *
 * @param walletId - Wallet to debit
 * @param sessionId - The casino game session ID (FK)
 * @param amount - Amount in cents (BigInt)
 * @param externalTransactionId - Provider-generated unique transaction ID
 * @param externalRoundId - Provider-generated round ID
 * @returns Operation result with new balance and idempotency flag
 * @throws InsufficientBalanceError if balance is too low
 */
export async function debitWallet(
  walletId: number,
  sessionId: number,
  amount: bigint,
  externalTransactionId: string,
  externalRoundId: string
): Promise<WalletOperationResult> {
  return await prisma.$transaction(
    async (tx) => {
      // 1. Check idempotency first
      const existing = await tx.cASINO_TRANSACTIONS.findUnique({
        where: { externalTransactionId },
      });
      if (existing) {
        return {
          balanceAfter: existing.balanceAfter,
          alreadyProcessed: true,
          cachedResponse: existing.responseCache,
        };
      }

      // 2. Lock wallet row with SELECT ... FOR UPDATE
      const walletRows = await tx.$queryRaw<
        Array<{ id: number; playable_balance: bigint }>
      >`SELECT id, playable_balance FROM casino_wallets WHERE id = ${walletId} FOR UPDATE`;

      if (walletRows.length === 0) {
        throw new Error(`Wallet ${walletId} not found`);
      }

      const currentBalance = walletRows[0].playable_balance;

      // 3. Validate business rules
      if (currentBalance < amount) {
        throw new InsufficientBalanceError(
          `Insufficient balance: have ${currentBalance}, need ${amount}`
        );
      }

      // 4. Calculate new balance
      const newBalance = currentBalance - amount;

      // 5. Update wallet
      await tx.cASINO_WALLETS.update({
        where: { id: walletId },
        data: { playableBalance: newBalance },
      });

      // 6. Build the response that will be cached
      const response = {
        success: true,
        balance: Number(newBalance),
        transactionId: externalTransactionId,
      };

      // 7. Create transaction record with response cache
      await tx.cASINO_TRANSACTIONS.create({
        data: {
          walletId,
          sessionId,
          transactionType: 'DEBIT',
          amount,
          externalTransactionId,
          externalRoundId,
          balanceAfter: newBalance,
          responseCache: response,
        },
      });

      return { balanceAfter: newBalance, alreadyProcessed: false };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }
  );
}

/**
 * Atomically credit (add) an amount to a wallet.
 *
 * Same atomic pattern as debitWallet but adds funds instead of subtracting.
 *
 * @param walletId - Wallet to credit
 * @param sessionId - The casino game session ID (FK)
 * @param amount - Amount in cents (BigInt)
 * @param externalTransactionId - Provider-generated unique transaction ID
 * @param externalRoundId - Provider-generated round ID
 * @param relatedTransactionId - Optional reference to the original bet transaction
 * @returns Operation result with new balance and idempotency flag
 */
export async function creditWallet(
  walletId: number,
  sessionId: number,
  amount: bigint,
  externalTransactionId: string,
  externalRoundId: string,
  relatedTransactionId?: string
): Promise<WalletOperationResult> {
  return await prisma.$transaction(
    async (tx) => {
      // 1. Check idempotency first
      const existing = await tx.cASINO_TRANSACTIONS.findUnique({
        where: { externalTransactionId },
      });
      if (existing) {
        return {
          balanceAfter: existing.balanceAfter,
          alreadyProcessed: true,
          cachedResponse: existing.responseCache,
        };
      }

      // 2. Lock wallet row
      const walletRows = await tx.$queryRaw<
        Array<{ id: number; playable_balance: bigint }>
      >`SELECT id, playable_balance FROM casino_wallets WHERE id = ${walletId} FOR UPDATE`;

      if (walletRows.length === 0) {
        throw new Error(`Wallet ${walletId} not found`);
      }

      const currentBalance = walletRows[0].playable_balance;

      // 3. Calculate new balance (credit adds funds)
      const newBalance = currentBalance + amount;

      // 4. Update wallet
      await tx.cASINO_WALLETS.update({
        where: { id: walletId },
        data: { playableBalance: newBalance },
      });

      // 5. Build the response that will be cached
      const response = {
        success: true,
        balance: Number(newBalance),
        transactionId: externalTransactionId,
      };

      // 6. Create transaction record with response cache
      await tx.cASINO_TRANSACTIONS.create({
        data: {
          walletId,
          sessionId,
          transactionType: 'CREDIT',
          amount,
          externalTransactionId,
          externalRoundId,
          relatedExternalTransactionId: relatedTransactionId ?? null,
          balanceAfter: newBalance,
          responseCache: response,
        },
      });

      return { balanceAfter: newBalance, alreadyProcessed: false };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }
  );
}

/**
 * Atomically roll back a previous DEBIT transaction.
 *
 * Rollback rules:
 * 1. Only DEBIT transactions can be rolled back (never CREDIT)
 * 2. No rollback if the round already has a payout (CREDIT exists for externalRoundId)
 * 3. Tombstone pattern: if original transaction not found, create a ROLLBACK_TOMBSTONE
 *    record with zero amount and current balance (prevents inconsistent retry behavior)
 *
 * @param walletId - Wallet to potentially refund
 * @param sessionId - The casino game session ID (FK)
 * @param rollbackTxId - The new transaction ID for this rollback operation
 * @param roundId - The round to which the original transaction belongs
 * @param originalTxId - The external transaction ID of the DEBIT to reverse
 * @returns Rollback result including tombstone flag and new balance
 */
export async function rollbackTransaction(
  walletId: number,
  sessionId: number,
  rollbackTxId: string,
  roundId: string,
  originalTxId: string
): Promise<RollbackResult> {
  return await prisma.$transaction(
    async (tx) => {
      // 1. Check idempotency for the rollback transaction itself
      const existingRollback = await tx.cASINO_TRANSACTIONS.findUnique({
        where: { externalTransactionId: rollbackTxId },
      });
      if (existingRollback) {
        return {
          balanceAfter: existingRollback.balanceAfter,
          alreadyProcessed: true,
          cachedResponse: existingRollback.responseCache,
          tombstone:
            existingRollback.transactionType === 'ROLLBACK_TOMBSTONE',
        };
      }

      // 2. Lock wallet row
      const walletRows = await tx.$queryRaw<
        Array<{ id: number; playable_balance: bigint }>
      >`SELECT id, playable_balance FROM casino_wallets WHERE id = ${walletId} FOR UPDATE`;

      if (walletRows.length === 0) {
        throw new Error(`Wallet ${walletId} not found`);
      }

      const currentBalance = walletRows[0].playable_balance;

      // 3. Find the original transaction
      const originalTx = await tx.cASINO_TRANSACTIONS.findUnique({
        where: { externalTransactionId: originalTxId },
      });

      // 4. Tombstone: original transaction not found
      if (!originalTx) {
        const response = {
          success: true,
          balance: Number(currentBalance),
          transactionId: rollbackTxId,
          tombstone: true,
        };

        await tx.cASINO_TRANSACTIONS.create({
          data: {
            walletId,
            sessionId,
            transactionType: 'ROLLBACK_TOMBSTONE',
            amount: BigInt(0),
            externalTransactionId: rollbackTxId,
            externalRoundId: roundId,
            relatedExternalTransactionId: originalTxId,
            balanceAfter: currentBalance,
            responseCache: response,
          },
        });

        return {
          balanceAfter: currentBalance,
          alreadyProcessed: false,
          tombstone: true,
        };
      }

      // 5. Validate: only DEBIT can be rolled back
      if (originalTx.transactionType !== 'DEBIT') {
        throw new RollbackNotAllowedError(
          'Only DEBIT transactions can be rolled back'
        );
      }

      // 6. Check if round already has a CREDIT (payout) - no rollback allowed
      const creditExists = await tx.cASINO_TRANSACTIONS.findFirst({
        where: {
          externalRoundId: roundId,
          transactionType: 'CREDIT',
        },
      });
      if (creditExists) {
        throw new RollbackNotAllowedError(
          'Cannot rollback: round already has a payout'
        );
      }

      // 7. Calculate new balance (add back the debited amount)
      const newBalance = currentBalance + originalTx.amount;

      // 8. Update wallet
      await tx.cASINO_WALLETS.update({
        where: { id: walletId },
        data: { playableBalance: newBalance },
      });

      // 9. Build cached response
      const response = {
        success: true,
        balance: Number(newBalance),
        transactionId: rollbackTxId,
        tombstone: false,
      };

      // 10. Create rollback transaction record
      await tx.cASINO_TRANSACTIONS.create({
        data: {
          walletId,
          sessionId,
          transactionType: 'ROLLBACK',
          amount: originalTx.amount,
          externalTransactionId: rollbackTxId,
          externalRoundId: roundId,
          relatedExternalTransactionId: originalTxId,
          balanceAfter: newBalance,
          responseCache: response,
        },
      });

      return {
        balanceAfter: newBalance,
        alreadyProcessed: false,
        tombstone: false,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }
  );
}
