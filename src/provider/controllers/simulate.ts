import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  ProviderSimulateRequest,
  SimulationEvent,
} from '../../shared/types';
import * as casinoApiClient from '../services/casinoApiClient';
import * as roundService from '../services/roundService';
import * as providerRepository from '../repositories/providerRepository';

/**
 * POST /provider/simulate
 *
 * Called by the Casino to execute a scripted game round simulation.
 * This endpoint demonstrates the full integration flow:
 *
 * 1. Balance check
 * 2. First bet (debit)
 * 3. Second bet (debit)
 * 4. Win payout (credit)
 * 5. New round bet (for rollback demo)
 * 6. Rollback of that bet
 * 7. Idempotency test (replay first bet)
 * 8. Final balance check
 *
 * Request body: { sessionToken, playerId }
 * Response: { success, events[] }
 */
export async function simulateController(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  const events: SimulationEvent[] = [];

  try {
    const { sessionToken, playerId } = req.body as ProviderSimulateRequest;

    // We need a casino and game to create rounds. Look up a default casino.
    // In a real system, the casino code would come from the session context.
    const casino = await providerRepository.findCasinoByCode('JAQPOT');
    const game = await providerRepository.findGameByGameId('SLOTS_001');

    if (!casino || !game) {
      throw new Error('Default casino or game not found in provider database');
    }

    // Find or create the casino user mapping
    const casinoUser = await providerRepository.findOrCreateCasinoUser(
      casino.id,
      String(playerId),
      uuidv4()
    );

    // =========================================================================
    // Step 1: Balance Check
    // =========================================================================
    const balanceResult = await casinoApiClient.getBalance(sessionToken, playerId);
    events.push({
      step: 1,
      action: 'GET_BALANCE',
      type: 'BALANCE_CHECK',
      balanceAfter: balanceResult.balance,
    });

    // =========================================================================
    // Step 2: First Bet (Debit) - 1000 cents ($10.00)
    // =========================================================================
    const bet1TxId = `BET_${uuidv4()}`;
    const round1Id = `ROUND_${uuidv4()}`;

    const bet1Result = await casinoApiClient.debit({
      sessionToken,
      playerId,
      transactionId: bet1TxId,
      roundId: round1Id,
      amount: 1000,
      currency: 'USD',
    });

    // Create round record on provider side
    const round1 = await roundService.createRound({
      roundId: round1Id,
      sessionId: sessionToken,
      casinoId: casino.id,
      casinoUserId: casinoUser.id,
      gameId: game.id,
      currency: 'USD',
    });

    // Record bet in provider's ledger
    await roundService.recordBet({
      roundId: round1.id,
      transactionId: bet1TxId,
      betType: 'BET',
      amount: BigInt(1000),
      casinoBalanceAfter: BigInt(bet1Result.balance),
      status: 'CONFIRMED',
      responseCache: bet1Result,
    });

    events.push({
      step: 2,
      action: 'DEBIT_BET1',
      type: 'DEBIT',
      transactionId: bet1TxId,
      balanceAfter: bet1Result.balance,
    });

    // =========================================================================
    // Step 3: Second Bet (Debit) - 500 cents ($5.00)
    // =========================================================================
    const bet2TxId = `BET_${uuidv4()}`;

    const bet2Result = await casinoApiClient.debit({
      sessionToken,
      playerId,
      transactionId: bet2TxId,
      roundId: round1Id,
      amount: 500,
      currency: 'USD',
    });

    await roundService.recordBet({
      roundId: round1.id,
      transactionId: bet2TxId,
      betType: 'BET',
      amount: BigInt(500),
      casinoBalanceAfter: BigInt(bet2Result.balance),
      status: 'CONFIRMED',
      responseCache: bet2Result,
    });

    events.push({
      step: 3,
      action: 'DEBIT_BET2',
      type: 'DEBIT',
      transactionId: bet2TxId,
      balanceAfter: bet2Result.balance,
    });

    // =========================================================================
    // Step 4: Win Payout (Credit) - 2500 cents ($25.00)
    // =========================================================================
    const winTxId = `WIN_${uuidv4()}`;

    const winResult = await casinoApiClient.credit({
      sessionToken,
      playerId,
      transactionId: winTxId,
      roundId: round1Id,
      amount: 2500,
      currency: 'USD',
      relatedTransactionId: bet1TxId,
    });

    await roundService.recordBet({
      roundId: round1.id,
      transactionId: winTxId,
      betType: 'PAYOUT',
      amount: BigInt(2500),
      casinoBalanceAfter: BigInt(winResult.balance),
      status: 'CONFIRMED',
      responseCache: winResult,
    });

    // Update round totals after payout
    await roundService.updateRoundTotals(round1.id);

    events.push({
      step: 4,
      action: 'CREDIT_WIN',
      type: 'CREDIT',
      transactionId: winTxId,
      balanceAfter: winResult.balance,
    });

    // =========================================================================
    // Step 5: New Round Bet (for rollback demo) - 200 cents ($2.00)
    // =========================================================================
    const bet3TxId = `BET_${uuidv4()}`;
    const round2Id = `ROUND_${uuidv4()}`;

    const bet3Result = await casinoApiClient.debit({
      sessionToken,
      playerId,
      transactionId: bet3TxId,
      roundId: round2Id,
      amount: 200,
      currency: 'USD',
    });

    // Create second round record
    const round2 = await roundService.createRound({
      roundId: round2Id,
      sessionId: sessionToken,
      casinoId: casino.id,
      casinoUserId: casinoUser.id,
      gameId: game.id,
      currency: 'USD',
    });

    await roundService.recordBet({
      roundId: round2.id,
      transactionId: bet3TxId,
      betType: 'BET',
      amount: BigInt(200),
      casinoBalanceAfter: BigInt(bet3Result.balance),
      status: 'CONFIRMED',
      responseCache: bet3Result,
    });

    events.push({
      step: 5,
      action: 'DEBIT_BET3',
      type: 'DEBIT',
      transactionId: bet3TxId,
      balanceAfter: bet3Result.balance,
    });

    // =========================================================================
    // Step 6: Rollback Bet3
    // =========================================================================
    const rollbackTxId = `ROLLBACK_${uuidv4()}`;

    const rollbackResult = await casinoApiClient.rollback({
      sessionToken,
      playerId,
      transactionId: rollbackTxId,
      roundId: round2Id,
      originalTransactionId: bet3TxId,
    });

    await roundService.recordBet({
      roundId: round2.id,
      transactionId: rollbackTxId,
      betType: 'ROLLBACK',
      amount: BigInt(200),
      casinoBalanceAfter: BigInt(rollbackResult.balance),
      status: 'CONFIRMED',
      responseCache: rollbackResult,
    });

    events.push({
      step: 6,
      action: 'ROLLBACK_BET3',
      type: 'ROLLBACK',
      transactionId: rollbackTxId,
      balanceAfter: rollbackResult.balance,
      tombstone: rollbackResult.tombstone || false,
    });

    // =========================================================================
    // Step 7: Idempotency Test - Replay Bet1 (same transaction ID)
    // =========================================================================
    const replayResult = await casinoApiClient.debit({
      sessionToken,
      playerId,
      transactionId: bet1TxId,
      roundId: round1Id,
      amount: 1000,
      currency: 'USD',
    });

    events.push({
      step: 7,
      action: 'DEBIT_BET1_REPLAY',
      type: 'REPLAY',
      transactionId: bet1TxId,
      balanceAfter: replayResult.balance,
      alreadyProcessed: true,
    });

    // =========================================================================
    // Step 8: Final Balance Check
    // =========================================================================
    const finalBalanceResult = await casinoApiClient.getBalance(
      sessionToken,
      playerId
    );

    events.push({
      step: 8,
      action: 'FINAL_BALANCE',
      type: 'BALANCE_CHECK',
      balanceAfter: finalBalanceResult.balance,
    });

    // Return all events
    res.json({
      success: true,
      events,
    });
  } catch (error) {
    // If any step fails, return events collected so far with success: false
    // and add an error event
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';

    events.push({
      step: events.length + 1,
      action: 'ERROR',
      type: 'BALANCE_CHECK', // Use a valid type; the action field clarifies this is an error
      balanceAfter: 0,
    });

    res.status(500).json({
      success: false,
      events,
      error: errorMessage,
    });
  }
}
