import { Request, Response, NextFunction } from 'express';
import { GetBalanceRequest, GetBalanceResponse } from '../../shared/types';
import * as sessionService from '../services/sessionService';
import * as walletService from '../services/walletService';

/**
 * POST /casino/getBalance
 *
 * Called by the Provider to check the player's current balance.
 * Requires HMAC authentication via x-casino-signature.
 *
 * Request body: { sessionToken, playerId }
 * Response: { balance, currency }
 */
export async function getBalanceController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { sessionToken } = req.body as GetBalanceRequest;

    // Validate session exists and is active
    const session = await sessionService.validateSession(sessionToken);

    // Get current balance from wallet
    const balance = await walletService.getBalance(session.walletId);

    const response: GetBalanceResponse = {
      balance: Number(balance),
      currency: session.wallet.currencyCode,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
