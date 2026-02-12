/**
 * Base application error class.
 *
 * All custom errors extend this class so the global Express error handler can
 * distinguish expected operational errors from unexpected programmer errors.
 *
 * Each subclass provides a meaningful HTTP `statusCode`, a machine-readable
 * `code` string, and a human-readable `message`.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;

    // Maintains proper prototype chain for instanceof checks
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = this.constructor.name;
  }
}

// =============================================================================
// Domain-specific error subclasses
// =============================================================================

/** Thrown when a wallet does not have enough playable balance for a debit. */
export class InsufficientBalanceError extends AppError {
  constructor(message = 'Insufficient balance for this operation') {
    super(400, 'INSUFFICIENT_BALANCE', message);
  }
}

/** Thrown when HMAC signature verification fails. */
export class InvalidSignatureError extends AppError {
  constructor(message = 'Invalid or missing HMAC signature') {
    super(401, 'INVALID_SIGNATURE', message);
  }
}

/** Thrown when a session token cannot be found or is inactive. */
export class SessionNotFoundError extends AppError {
  constructor(message = 'Game session not found or inactive') {
    super(404, 'SESSION_NOT_FOUND', message);
  }
}

/**
 * Thrown when a rollback is not allowed.
 *
 * Common reasons:
 * - The original transaction is a CREDIT (payouts cannot be rolled back).
 * - A CREDIT (payout) already exists for the round.
 */
export class RollbackNotAllowedError extends AppError {
  constructor(message = 'Rollback is not allowed for this transaction') {
    super(400, 'ROLLBACK_NOT_ALLOWED', message);
  }
}

/** Thrown when a referenced user ID does not exist in the database. */
export class UserNotFoundError extends AppError {
  constructor(message = 'User not found') {
    super(404, 'USER_NOT_FOUND', message);
  }
}

/** Thrown when a referenced wallet does not exist for the given user/currency. */
export class WalletNotFoundError extends AppError {
  constructor(message = 'Wallet not found') {
    super(404, 'WALLET_NOT_FOUND', message);
  }
}

/** Thrown when a referenced game ID does not exist or is inactive. */
export class GameNotFoundError extends AppError {
  constructor(message = 'Game not found or inactive') {
    super(404, 'GAME_NOT_FOUND', message);
  }
}
