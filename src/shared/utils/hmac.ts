import crypto from 'crypto';

/**
 * Creates an HMAC-SHA256 signature for a JSON request body.
 *
 * @param body - The request body object to sign
 * @param secret - The shared secret key for HMAC computation
 * @returns Hex-encoded HMAC-SHA256 signature string
 */
export function signBody(body: object, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(body))
    .digest('hex');
}

/**
 * Verifies an HMAC-SHA256 signature against a request body using
 * constant-time comparison to prevent timing attacks.
 *
 * @param providedSig - The signature string from the request header (may be undefined)
 * @param body - The request body object that was supposedly signed
 * @param secret - The shared secret key for HMAC computation
 * @returns true if the signature is valid, false otherwise
 */
export function verifySignature(
  providedSig: string | undefined,
  body: object,
  secret: string
): boolean {
  if (!providedSig) {
    return false;
  }

  const expectedSig = signBody(body, secret);

  // Convert to buffers for constant-time comparison
  const providedBuffer = Buffer.from(providedSig, 'hex');
  const expectedBuffer = Buffer.from(expectedSig, 'hex');

  // Guard against length mismatch (timingSafeEqual requires equal-length buffers)
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}
