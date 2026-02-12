import { Request, Response, NextFunction } from 'express';
import { CreditRequest, CreditResponse } from '../../shared/types';
import * as sessionService from '../services/sessionService';
import * as walletService from '../services/walletService';

/**
 * POST /casino/credit
 *
 * Called by the Provider to credit (add) funds to the player's wallet
 * for a payout/win. Requires HMAC authentication via x-casino-signature.
 *
 * Request body: { sessionToken, playerId, transactionId, roundId, amount, currency, relatedTransactionId? }
 * Response: { success, balance, transactionId }
 */
export async function creditController(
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
      relatedTransactionId,
    } = req.body as CreditRequest;

    // Validate session exists and is active
    const session = await sessionService.validateSession(sessionToken);

    // Convert amount from number (API) to BigInt (database)
    const amountBigInt = BigInt(amount);

    // Execute atomic credit operation
    const result = await walletService.creditWallet(
      session.walletId,
      session.id,
      amountBigInt,
      transactionId,
      roundId,
      relatedTransactionId
    );

    // If already processed, return the cached response directly
    if (result.alreadyProcessed && result.cachedResponse) {
      res.json(result.cachedResponse);
      return;
    }

    const response: CreditResponse = {
      success: true,
      balance: Number(result.balanceAfter),
      transactionId,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
