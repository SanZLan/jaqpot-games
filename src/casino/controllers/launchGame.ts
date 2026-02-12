import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  LaunchGameRequest,
  LaunchGameResponse,
  ProviderLaunchRequest,
  ProviderLaunchResponse,
} from '../../shared/types';
import {
  UserNotFoundError,
  WalletNotFoundError,
  GameNotFoundError,
} from '../../shared/errors/AppError';
import * as casinoRepository from '../repositories/casinoRepository';
import * as sessionService from '../services/sessionService';
import { providerClient } from '../../shared/utils/httpClient';

/**
 * POST /casino/launchGame
 *
 * Public endpoint called by the game client to start a new game session.
 * Validates the user, wallet, and game, then calls the Provider's /launch
 * endpoint to initialize the provider-side session.
 *
 * Request body: { userId, gameId, currency }
 * Response: { sessionToken, providerSessionId, gameUrl }
 */
export async function launchGameController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId, gameId, currency } = req.body as LaunchGameRequest;

    // 1. Validate user exists
    const user = await casinoRepository.findUserById(userId);
    if (!user) {
      throw new UserNotFoundError(`User with ID ${userId} not found`);
    }

    // 2. Find and validate wallet for user + currency
    const wallet = await casinoRepository.findWalletByUserAndCurrency(
      userId,
      currency
    );
    if (!wallet) {
      throw new WalletNotFoundError(
        `No ${currency} wallet found for user ${userId}`
      );
    }

    // 3. Validate game exists, is active, and load provider info
    const game = await casinoRepository.findGameById(gameId);
    if (!game) {
      throw new GameNotFoundError(`Game with ID ${gameId} not found`);
    }
    if (!game.isActive) {
      throw new GameNotFoundError(`Game with ID ${gameId} is inactive`);
    }
    if (game.provider.isDisabled) {
      throw new GameNotFoundError(
        `Game provider ${game.provider.code} is disabled`
      );
    }

    // 4. Generate a unique session token
    const sessionToken = uuidv4();

    // 5. Create casino session (without providerSessionId yet)
    const session = await sessionService.createGameSession({
      token: sessionToken,
      userId: user.id,
      walletId: wallet.id,
      gameId: game.id,
    });

    // 6. Call Provider /launch to initialize the provider-side session
    const providerRequest: ProviderLaunchRequest = {
      sessionToken,
      playerId: user.id,
      gameId: game.providerGameId,
      currency,
      casinoCode: game.provider.code,
    };

    const providerResponse = await providerClient.post<ProviderLaunchResponse>(
      '/launch',
      providerRequest
    );

    const { sessionId: providerSessionId, gameUrl } = providerResponse.data;

    // 7. Update casino session with the provider session ID
    await sessionService.updateProviderSessionId(session.id, providerSessionId);

    // 8. Return the combined response
    const response: LaunchGameResponse = {
      sessionToken,
      providerSessionId,
      gameUrl,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
