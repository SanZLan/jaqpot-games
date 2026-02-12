import * as casinoRepository from '../repositories/casinoRepository';
import { SessionNotFoundError } from '../../shared/errors/AppError';

// =============================================================================
// Session Service
//
// Manages casino game sessions. Sessions link a user, wallet, and game
// together with a unique token that the Provider uses for callbacks.
// =============================================================================

/**
 * Create a new game session record in the database.
 *
 * @param data - Session creation data
 * @returns The created session record
 */
export async function createGameSession(data: {
  token: string;
  userId: number;
  walletId: number;
  gameId: number;
  providerSessionId?: string;
}) {
  return casinoRepository.createSession(data);
}

/**
 * Retrieve a game session by its unique token, including all related entities.
 *
 * Returns the session with user, wallet, and game (with provider) relations
 * populated. Returns null if no session matches the token.
 *
 * @param token - The unique session token
 * @returns The session with relations, or null if not found
 */
export async function getSessionByToken(token: string) {
  return casinoRepository.findSessionByToken(token);
}

/**
 * Validate that a session exists and is currently active.
 *
 * @param token - The session token to validate
 * @returns The validated session with all relations
 * @throws SessionNotFoundError if the session does not exist or is inactive
 */
export async function validateSession(token: string) {
  const session = await casinoRepository.findSessionByToken(token);

  if (!session) {
    throw new SessionNotFoundError('Game session not found');
  }

  if (!session.isActive) {
    throw new SessionNotFoundError('Game session is no longer active');
  }

  return session;
}

/**
 * Update the provider session ID on an existing session.
 * Called after the Provider's /launch endpoint returns its session ID.
 *
 * @param sessionId - The casino session's primary key
 * @param providerSessionId - The session ID returned by the provider
 */
export async function updateProviderSessionId(
  sessionId: number,
  providerSessionId: string
) {
  return casinoRepository.updateSessionProviderSessionId(
    sessionId,
    providerSessionId
  );
}
