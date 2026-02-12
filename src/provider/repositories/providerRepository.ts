import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// =============================================================================
// Provider Repository
//
// Data access layer for the Provider domain. Only accesses PROVIDER_* tables.
// Returns Prisma model types; transformation to DTOs happens in services/controllers.
// =============================================================================

/**
 * Find a provider game by its unique game ID string (e.g., "SLOTS_001").
 */
export async function findGameByGameId(gameId: string) {
  return prisma.pROVIDER_GAMES.findUnique({
    where: { gameId },
  });
}

/**
 * Find a registered casino by its unique casino code (e.g., "JAQPOT_CASINO").
 * Includes secrets needed for HMAC verification.
 */
export async function findCasinoByCode(casinoCode: string) {
  return prisma.pROVIDER_CASINOS.findUnique({
    where: { casinoCode },
  });
}

/**
 * Find an existing casino user mapping or create a new one.
 *
 * Uses the composite unique constraint [casinoId, externalUserId] to look up
 * the mapping. If not found, creates a new record with the given playerKey.
 *
 * @param casinoId - The provider-side casino record ID
 * @param externalUserId - The user ID from the casino system
 * @param playerKey - A unique key to assign if creating a new mapping
 * @returns The found or created casino user mapping
 */
export async function findOrCreateCasinoUser(
  casinoId: number,
  externalUserId: string,
  playerKey: string
) {
  // Try to find existing mapping first
  const existing = await prisma.pROVIDER_CASINO_USERS.findUnique({
    where: {
      casinoId_externalUserId: {
        casinoId,
        externalUserId,
      },
    },
  });

  if (existing) {
    return existing;
  }

  // Create new mapping
  return prisma.pROVIDER_CASINO_USERS.create({
    data: {
      casinoId,
      externalUserId,
      playerKey,
    },
  });
}

/**
 * Create a new game round record.
 */
export async function createRound(data: {
  roundId: string;
  sessionId: string;
  casinoId: number;
  casinoUserId: number;
  gameId: number;
  currency: string;
}) {
  return prisma.pROVIDER_GAME_ROUNDS.create({
    data: {
      roundId: data.roundId,
      sessionId: data.sessionId,
      casinoId: data.casinoId,
      casinoUserId: data.casinoUserId,
      gameId: data.gameId,
      currency: data.currency,
      status: 'ACTIVE',
      totalBetAmount: BigInt(0),
      totalPayoutAmount: BigInt(0),
    },
  });
}

/**
 * Find a game round by its primary key ID, including related bets.
 */
export async function findRoundById(roundId: number) {
  return prisma.pROVIDER_GAME_ROUNDS.findUnique({
    where: { id: roundId },
    include: { bets: true },
  });
}

/**
 * Find a game round by its unique string round ID.
 */
export async function findRoundByRoundId(roundId: string) {
  return prisma.pROVIDER_GAME_ROUNDS.findUnique({
    where: { roundId },
    include: { bets: true },
  });
}

/**
 * Update the total bet and payout amounts on a round.
 *
 * @param roundId - The round's primary key
 * @param totalBetAmount - The new total bet amount in cents
 * @param totalPayoutAmount - The new total payout amount in cents
 */
export async function updateRoundAmounts(
  roundId: number,
  totalBetAmount: bigint,
  totalPayoutAmount: bigint
) {
  return prisma.pROVIDER_GAME_ROUNDS.update({
    where: { id: roundId },
    data: {
      totalBetAmount,
      totalPayoutAmount,
    },
  });
}

/**
 * Create a new bet/payout/rollback record within a round.
 */
export async function createBet(data: {
  transactionId: string;
  roundId: number;
  betType: string;
  amount: bigint;
  casinoBalanceAfter?: bigint;
  status: string;
  responseCache?: unknown;
}) {
  return prisma.pROVIDER_BETS.create({
    data: {
      transactionId: data.transactionId,
      roundId: data.roundId,
      betType: data.betType,
      amount: data.amount,
      casinoBalanceAfter: data.casinoBalanceAfter ?? null,
      status: data.status,
      responseCache: data.responseCache as any ?? null,
    },
  });
}

/** Export the Prisma client for use in transactional services (roundService). */
export { prisma };
