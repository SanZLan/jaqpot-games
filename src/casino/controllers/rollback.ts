import { Request, Response, NextFunction } from 'express';
import { RollbackRequest, RollbackResponse } from '../../shared/types';
import * as sessionService from '../services/sessionService';
import * as walletService from '../services/walletService';

/**
 * POST /casino/rollback
 *
 * Called by the Provider to roll back a previous DEBIT transaction.
 * Requires HMAC authentication via x-casino-signature.
 *
 * Rollback rules:
 * - Only DEBIT (bet) transactions can be rolled back
 * - No rollback if the round already has a CREDIT (payout)
 * - Tombstone pattern: if original transaction not found, a ROLLBACK_TOMBSTONE
 *   is created to prevent inconsistent retry behavior
 *
 * Request body: { sessionToken, playerId, transactionId, roundId, originalTransactionId }
 * Response: { success, balance, transactionId, tombstone? }
 */
export async function rollbackController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      sessionToken,
      transactionId,
      roundId,
      originalTransactionId,
    } = req.body as RollbackRequest;

    // Validate session exists and is active
    const session = await sessionService.validateSession(sessionToken);

    // Execute atomic rollback operation
    const result = await walletService.rollbackTransaction(
      session.walletId,
      session.id,
      transactionId,
      roundId,
      originalTransactionId
    );

    // If already processed, return the cached response directly
    if (result.alreadyProcessed && result.cachedResponse) {
      res.json(result.cachedResponse);
      return;
    }

    const response: RollbackResponse = {
      success: true,
      balance: Number(result.balanceAfter),
      transactionId,
      tombstone: result.tombstone || undefined,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
