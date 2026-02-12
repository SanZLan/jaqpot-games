import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  SimulateRoundRequest,
  SimulateRoundResponse,
  ProviderLaunchRequest,
  ProviderLaunchResponse,
  ProviderSimulateRequest,
  SimulationEvent,
} from '../../shared/types';
import {
  UserNotFoundError,
  WalletNotFoundError,
  GameNotFoundError,
} from '../../shared/errors/AppError';
import * as casinoRepository from '../repositories/casinoRepository';
import * as sessionService from '../services/sessionService';
import * as walletService from '../services/walletService';
import { providerClient } from '../../shared/utils/httpClient';

/**
 * POST /casino/simulateRound
 *
 * Public endpoint that orchestrates a full end-to-end game round simulation.
 * This endpoint:
 * 1. Launches a game session (same logic as /launchGame)
 * 2. Calls the Provider's /simulate endpoint to run a scripted game round
 * 3. Collects simulation events from the Provider
 * 4. Returns the event log and final balance
 *
 * Request body: { userId, gameId, currency }
 * Response: { success, events[], finalBalance }
 */
export async function simulateRoundController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId, gameId, currency } = req.body as SimulateRoundRequest;

    // 1. Validate user exists
    const user = await casinoRepository.findUserById(userId);
    if (!user) {
      throw new UserNotFoundError(`User with ID ${userId} not found`);
    }

    // 2. Find and validate wallet
    const wallet = await casinoRepository.findWalletByUserAndCurrency(
      userId,
      currency
    );
    if (!wallet) {
      throw new WalletNotFoundError(
        `No ${currency} wallet found for user ${userId}`
      );
    }

    // 3. Validate game and provider
    const game = await casinoRepository.findGameById(gameId);
    if (!game) {
      throw new GameNotFoundError(`Game with ID ${gameId} not found`);
    }
    if (!game.isActive) {
      throw new GameNotFoundError(`Game with ID ${gameId} is inactive`);
    }

    // 4. Generate session token and create casino session
    const sessionToken = uuidv4();
    const session = await sessionService.createGameSession({
      token: sessionToken,
      userId: user.id,
      walletId: wallet.id,
      gameId: game.id,
    });

    // 5. Call Provider /launch
    const providerLaunchRequest: ProviderLaunchRequest = {
      sessionToken,
      playerId: user.id,
      gameId: game.providerGameId,
      currency,
      casinoCode: game.provider.code,
    };

    const launchResponse = await providerClient.post<ProviderLaunchResponse>(
      '/launch',
      providerLaunchRequest
    );

    const { sessionId: providerSessionId } = launchResponse.data;

    // Update casino session with provider session ID
    await sessionService.updateProviderSessionId(session.id, providerSessionId);

    // 6. Call Provider /simulate to run the scripted game round
    const simulateRequest: ProviderSimulateRequest = {
      sessionToken,
      playerId: user.id,
    };

    const simulateResponse = await providerClient.post<{
      success: boolean;
      events: SimulationEvent[];
    }>('/simulate', simulateRequest);

    const events: SimulationEvent[] = simulateResponse.data.events;

    // 7. Get final balance
    const finalBalance = await walletService.getBalance(wallet.id);

    const response: SimulateRoundResponse = {
      success: true,
      events,
      finalBalance: Number(finalBalance),
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
