import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  ProviderLaunchRequest,
  ProviderLaunchResponse,
} from '../../shared/types';
import { GameNotFoundError, AppError } from '../../shared/errors/AppError';
import * as providerRepository from '../repositories/providerRepository';

/**
 * POST /provider/launch
 *
 * Called by the Casino to initialize a provider-side game session.
 * Validates the casino, game, and player, then generates a provider session ID.
 *
 * Request body: { sessionToken, playerId, gameId, currency, casinoCode }
 * Response: { sessionId, gameUrl }
 */
export async function launchController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      playerId,
      gameId,
      casinoCode,
    } = req.body as ProviderLaunchRequest;

    // 1. Find casino by code
    const casino = await providerRepository.findCasinoByCode(casinoCode);
    if (!casino) {
      throw new AppError(404, 'CASINO_NOT_FOUND', `Casino with code ${casinoCode} not found`);
    }
    if (!casino.isActive) {
      throw new AppError(400, 'CASINO_INACTIVE', `Casino ${casinoCode} is inactive`);
    }

    // 2. Find game by provider game ID
    const game = await providerRepository.findGameByGameId(gameId);
    if (!game) {
      throw new GameNotFoundError(`Game with ID ${gameId} not found`);
    }
    if (!game.isActive) {
      throw new GameNotFoundError(`Game with ID ${gameId} is inactive`);
    }

    // 3. Find or create casino user mapping (side effect: ensures user record exists)
    const playerKey = uuidv4();
    await providerRepository.findOrCreateCasinoUser(
      casino.id,
      String(playerId),
      playerKey
    );

    // 4. Generate provider session ID
    const providerSessionId = `PROV_${uuidv4()}`;

    // 5. Build game URL
    const gameUrl = `https://games.jaqpot.io/play/${gameId}?session=${providerSessionId}`;

    // 6. Return response
    const response: ProviderLaunchResponse = {
      sessionId: providerSessionId,
      gameUrl,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}
