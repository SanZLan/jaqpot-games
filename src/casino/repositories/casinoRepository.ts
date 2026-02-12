import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// =============================================================================
// Casino Repository
//
// Data access layer for the Casino domain. Only accesses CASINO_* tables.
// Returns Prisma model types; transformation to DTOs happens in services/controllers.
// =============================================================================

/**
 * Find a casino user by their ID.
 */
export async function findUserById(userId: number) {
  return prisma.cASINO_USERS.findUnique({
    where: { id: userId },
  });
}

/**
 * Find a wallet for a given user and currency combination.
 * Uses the composite unique constraint [userId, currencyCode].
 */
export async function findWalletByUserAndCurrency(
  userId: number,
  currency: string
) {
  return prisma.cASINO_WALLETS.findUnique({
    where: {
      userId_currencyCode: {
        userId,
        currencyCode: currency,
      },
    },
  });
}

/**
 * Find a wallet by its primary key ID.
 */
export async function findWalletById(walletId: number) {
  return prisma.cASINO_WALLETS.findUnique({
    where: { id: walletId },
  });
}

/**
 * Find a game by its ID, including the associated game provider relation.
 * This is needed so the casino can look up the provider's API endpoint and secret.
 */
export async function findGameById(gameId: number) {
  return prisma.cASINO_GAMES.findUnique({
    where: { id: gameId },
    include: { provider: true },
  });
}

/**
 * Find a game session by its unique token, including related user, wallet, and game.
 * Used to resolve session context for Provider callbacks (debit, credit, etc.).
 */
export async function findSessionByToken(token: string) {
  return prisma.cASINO_GAME_SESSIONS.findUnique({
    where: { token },
    include: {
      user: true,
      wallet: true,
      game: {
        include: { provider: true },
      },
    },
  });
}

/**
 * Create a new game session record.
 */
export async function createSession(data: {
  token: string;
  userId: number;
  walletId: number;
  gameId: number;
  providerSessionId?: string;
}) {
  return prisma.cASINO_GAME_SESSIONS.create({
    data: {
      token: data.token,
      userId: data.userId,
      walletId: data.walletId,
      gameId: data.gameId,
      providerSessionId: data.providerSessionId ?? null,
      isActive: true,
    },
  });
}

/**
 * Update a session's providerSessionId after the provider returns one.
 */
export async function updateSessionProviderSessionId(
  sessionId: number,
  providerSessionId: string
) {
  return prisma.cASINO_GAME_SESSIONS.update({
    where: { id: sessionId },
    data: { providerSessionId },
  });
}

/**
 * Find a transaction by its external transaction ID (for idempotency checks
 * outside of a Prisma interactive transaction context).
 */
export async function findTransactionByExternalId(
  externalTransactionId: string
) {
  return prisma.cASINO_TRANSACTIONS.findUnique({
    where: { externalTransactionId },
  });
}

/** Export the Prisma client for use in transactional services (walletService). */
export { prisma };
