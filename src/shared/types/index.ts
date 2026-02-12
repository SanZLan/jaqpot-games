// =============================================================================
// Shared TypeScript interfaces for Casino & Game Provider API contracts.
//
// Convention: All monetary amounts are `number` representing the smallest
// currency unit (e.g., cents). Conversion to/from BigInt happens at the
// database (repository) layer, never in these DTOs.
// =============================================================================

// ========================= Launch Game =======================================

/** POST /casino/launchGame - Request body (from client) */
export interface LaunchGameRequest {
  userId: number;
  gameId: number;
  currency: string;
}

/** POST /casino/launchGame - Response */
export interface LaunchGameResponse {
  sessionToken: string;
  providerSessionId: string;
  gameUrl: string;
}

/** POST /provider/launch - Request body (Casino -> Provider) */
export interface ProviderLaunchRequest {
  sessionToken: string;
  playerId: number;
  gameId: string;
  currency: string;
  casinoCode: string;
}

/** POST /provider/launch - Response */
export interface ProviderLaunchResponse {
  sessionId: string;
  gameUrl: string;
}

// ========================= Get Balance =======================================

/** POST /casino/getBalance - Request body (Provider -> Casino) */
export interface GetBalanceRequest {
  sessionToken: string;
  playerId: number;
}

/** POST /casino/getBalance - Response */
export interface GetBalanceResponse {
  balance: number;
  currency: string;
}

// ========================= Debit (Bet) =======================================

/** POST /casino/debit - Request body (Provider -> Casino) */
export interface DebitRequest {
  sessionToken: string;
  playerId: number;
  transactionId: string;
  roundId: string;
  amount: number;
  currency: string;
}

/** POST /casino/debit - Response */
export interface DebitResponse {
  success: boolean;
  balance: number;
  transactionId: string;
}

// ========================= Credit (Payout) ===================================

/** POST /casino/credit - Request body (Provider -> Casino) */
export interface CreditRequest {
  sessionToken: string;
  playerId: number;
  transactionId: string;
  roundId: string;
  amount: number;
  currency: string;
  /** Optional reference to the original bet transaction */
  relatedTransactionId?: string;
}

/** POST /casino/credit - Response */
export interface CreditResponse {
  success: boolean;
  balance: number;
  transactionId: string;
}

// ========================= Rollback ==========================================

/** POST /casino/rollback - Request body (Provider -> Casino) */
export interface RollbackRequest {
  sessionToken: string;
  playerId: number;
  transactionId: string;
  roundId: string;
  originalTransactionId: string;
}

/** POST /casino/rollback - Response */
export interface RollbackResponse {
  success: boolean;
  balance: number;
  transactionId: string;
  /** True if the original transaction was not found and a tombstone was created */
  tombstone?: boolean;
}

// ========================= Simulation ========================================

/** POST /casino/simulateRound - Request body (from client) */
export interface SimulateRoundRequest {
  userId: number;
  gameId: number;
  currency: string;
}

/** POST /provider/simulate - Request body (Casino -> Provider) */
export interface ProviderSimulateRequest {
  sessionToken: string;
  playerId: number;
}

/** A single event in the simulation event log */
export interface SimulationEvent {
  /** Sequential step number */
  step: number;
  /** Human-readable description of the action (e.g., "Debit bet1") */
  action: string;
  /** The type of operation performed */
  type: 'BALANCE_CHECK' | 'DEBIT' | 'CREDIT' | 'ROLLBACK' | 'REPLAY';
  /** Balance after this event (in cents) */
  balanceAfter: number;
  /** The transaction ID used for this event (if applicable) */
  transactionId?: string;
  /** Whether this was a duplicate/idempotent replay */
  alreadyProcessed?: boolean;
  /** Whether a tombstone record was created (rollback of unknown transaction) */
  tombstone?: boolean;
}

/** POST /casino/simulateRound - Response */
export interface SimulateRoundResponse {
  success: boolean;
  events: SimulationEvent[];
  finalBalance: number;
}

// ========================= Generic API Response ==============================

/** Standard error response shape returned by the global error handler */
export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}
