import { casinoClient } from '../../shared/utils/httpClient';
import {
  GetBalanceResponse,
  DebitRequest,
  DebitResponse,
  CreditRequest,
  CreditResponse,
  RollbackRequest,
  RollbackResponse,
} from '../../shared/types';

// =============================================================================
// Casino API Client
//
// Wrapper functions for calling Casino APIs from the Provider service.
// Uses the pre-configured `casinoClient` from shared/utils/httpClient which
// automatically signs requests with CASINO_SECRET in the x-casino-signature
// header.
//
// Errors from axios are allowed to propagate and will be handled by the
// global Express error handler.
// =============================================================================

/**
 * Retrieve the player's current balance from the Casino.
 *
 * @param sessionToken - The game session token
 * @param playerId - The casino player ID
 * @returns The balance and currency from the Casino
 */
export async function getBalance(
  sessionToken: string,
  playerId: number
): Promise<GetBalanceResponse> {
  const response = await casinoClient.post<GetBalanceResponse>(
    '/getBalance',
    { sessionToken, playerId }
  );
  return response.data;
}

/**
 * Request a debit (bet) from the player's wallet via the Casino.
 *
 * @param request - The full debit request payload
 * @returns The debit result including new balance
 */
export async function debit(request: DebitRequest): Promise<DebitResponse> {
  const response = await casinoClient.post<DebitResponse>('/debit', request);
  return response.data;
}

/**
 * Request a credit (payout) to the player's wallet via the Casino.
 *
 * @param request - The full credit request payload
 * @returns The credit result including new balance
 */
export async function credit(request: CreditRequest): Promise<CreditResponse> {
  const response = await casinoClient.post<CreditResponse>('/credit', request);
  return response.data;
}

/**
 * Request a rollback of a previous debit transaction via the Casino.
 *
 * @param request - The full rollback request payload
 * @returns The rollback result including new balance and tombstone flag
 */
export async function rollback(
  request: RollbackRequest
): Promise<RollbackResponse> {
  const response = await casinoClient.post<RollbackResponse>(
    '/rollback',
    request
  );
  return response.data;
}
