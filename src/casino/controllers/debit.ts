import { Request, Response, NextFunction } from 'express';
import { DebitRequest, DebitResponse } from '../../shared/types';
import * as sessionService from '../services/sessionService';
import * as walletService from '../services/walletService';

/**
 * POST /casino/debit
 *
 * Called by the Provider to debit (subtract) funds from the player's wallet
 * for a bet placement. Requires HMAC authentication via x-casino-signature.
 *
 * Request body: { sessionToken, playerId, transactionId, roundId, amount, currency }
 * Response: { success, balance, transactionId }
 */
export async function debitController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      sessionToken,
      transactionId,
      roundId,
      amount,
    } = req.body as DebitRequest;

    // Validate session exists and is active
    const session = await sessionService.validateSession(sessionToken);

    // Convert amount from number (API) to BigInt (database)
    const amountBigInt = BigInt(amount);

    // Execute atomic debit operation
    const result = await walletService.debitWallet(
      session.walletId,
      session.id,
      amountBigInt,
      transactionId,
      roundId
    );

    // If already processed, return the cached response directly
    if (result.alreadyProcessed && result.cachedResponse) {
      res.json(result.cachedResponse);
      return;
    }

    const response: DebitResponse = {
      success: true,
      balance: Number(result.balanceAfter),
      transactionId,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
