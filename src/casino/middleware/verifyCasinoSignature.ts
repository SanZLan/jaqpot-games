import { Request, Response, NextFunction } from 'express';
import { verifySignature } from '../../shared/utils/hmac';
import { config } from '../../config/env';
import { InvalidSignatureError } from '../../shared/errors/AppError';

/**
 * Express middleware that verifies the HMAC-SHA256 signature on incoming
 * requests from the Game Provider to the Casino.
 *
 * The Provider signs the request body with CASINO_SECRET and places the
 * hex-encoded signature in the `x-casino-signature` header. This middleware
 * recomputes the signature and performs a constant-time comparison.
 *
 * Throws `InvalidSignatureError` (HTTP 401) if the signature is missing or invalid.
 */
export function verifyCasinoSignature(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const signature = req.headers['x-casino-signature'] as string | undefined;

  const isValid = verifySignature(signature, req.body, config.CASINO_SECRET);

  if (!isValid) {
    throw new InvalidSignatureError();
  }

  next();
}
