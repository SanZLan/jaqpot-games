import * as providerRepository from '../repositories/providerRepository';

// =============================================================================
// Round Service
//
// Manages game round lifecycle on the Provider side. Rounds track the
// cumulative bet and payout amounts for a single game round, along with
// individual bet records.
// =============================================================================

/**
 * Create a new game round record.
 *
 * @param data - Round creation parameters
 * @returns The created round record
 */
export async function createRound(data: {
  roundId: string;
  sessionId: string;
  casinoId: number;
  casinoUserId: number;
  gameId: number;
  currency: string;
}) {
  return providerRepository.createRound(data);
}

/**
 * Record a bet, payout, or rollback entry within a round.
 *
 * @param data - Bet record data
 * @returns The created bet record
 */
export async function recordBet(data: {
  roundId: number;
  transactionId: string;
  betType: string;
  amount: bigint;
  casinoBalanceAfter?: bigint;
  status: string;
  responseCache?: unknown;
}) {
  return providerRepository.createBet({
    transactionId: data.transactionId,
    roundId: data.roundId,
    betType: data.betType,
    amount: data.amount,
    casinoBalanceAfter: data.casinoBalanceAfter,
    status: data.status,
    responseCache: data.responseCache,
  });
}

/**
 * Recalculate and update the total bet and payout amounts for a round.
 *
 * Sums all BET-type and PAYOUT-type bet records for the round and
 * updates the round's totalBetAmount and totalPayoutAmount fields.
 *
 * @param roundId - The round's primary key
 * @returns The updated round record
 */
export async function updateRoundTotals(roundId: number) {
  const round = await providerRepository.findRoundById(roundId);

  if (!round) {
    throw new Error(`Round with ID ${roundId} not found`);
  }

  let totalBetAmount = BigInt(0);
  let totalPayoutAmount = BigInt(0);

  for (const bet of round.bets) {
    if (bet.betType === 'BET') {
      totalBetAmount += bet.amount;
    } else if (bet.betType === 'PAYOUT') {
      totalPayoutAmount += bet.amount;
    }
    // ROLLBACK bets are not counted in totals
  }

  return providerRepository.updateRoundAmounts(
    roundId,
    totalBetAmount,
    totalPayoutAmount
  );
}
