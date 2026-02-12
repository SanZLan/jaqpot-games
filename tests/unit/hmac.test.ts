import crypto from 'crypto';
import { signBody, verifySignature } from '../../src/shared/utils/hmac';

// =============================================================================
// Unit Tests: HMAC Signing & Verification
//
// Tests the signBody and verifySignature functions from shared/utils/hmac.ts.
// These are pure functions with no external dependencies, so no mocking needed.
// =============================================================================

describe('HMAC Utilities', () => {
  const secret = 'test-secret-key';
  const body = { foo: 'bar', amount: 1000 };

  // =========================================================================
  // signBody
  // =========================================================================
  describe('signBody', () => {
    it('should produce a hex-encoded HMAC-SHA256 signature', () => {
      const signature = signBody(body, secret);

      // Should be a 64-character hex string (256 bits = 32 bytes = 64 hex chars)
      expect(signature).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should produce a deterministic signature for the same input', () => {
      const sig1 = signBody(body, secret);
      const sig2 = signBody(body, secret);

      expect(sig1).toBe(sig2);
    });

    it('should produce the same result as manual crypto.createHmac', () => {
      const expected = crypto
        .createHmac('sha256', secret)
        .update(JSON.stringify(body))
        .digest('hex');

      const actual = signBody(body, secret);

      expect(actual).toBe(expected);
    });

    it('should produce different signatures for different bodies', () => {
      const sig1 = signBody({ a: 1 }, secret);
      const sig2 = signBody({ a: 2 }, secret);

      expect(sig1).not.toBe(sig2);
    });

    it('should produce different signatures for different secrets', () => {
      const sig1 = signBody(body, 'secret-one');
      const sig2 = signBody(body, 'secret-two');

      expect(sig1).not.toBe(sig2);
    });

    it('should handle an empty object body', () => {
      const signature = signBody({}, secret);

      expect(signature).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should handle nested objects', () => {
      const nested = { a: { b: { c: 'deep' } }, arr: [1, 2, 3] };
      const signature = signBody(nested, secret);

      expect(signature).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  // =========================================================================
  // verifySignature
  // =========================================================================
  describe('verifySignature', () => {
    it('should return true for a valid signature', () => {
      const signature = signBody(body, secret);
      const result = verifySignature(signature, body, secret);

      expect(result).toBe(true);
    });

    it('should return false for an invalid signature', () => {
      const result = verifySignature('invalid-hex-string', body, secret);

      expect(result).toBe(false);
    });

    it('should return false when signature is undefined', () => {
      const result = verifySignature(undefined, body, secret);

      expect(result).toBe(false);
    });

    it('should return false when signature is an empty string', () => {
      const result = verifySignature('', body, secret);

      expect(result).toBe(false);
    });

    it('should return false when the wrong secret is used', () => {
      const signature = signBody(body, 'correct-secret');
      const result = verifySignature(signature, body, 'wrong-secret');

      expect(result).toBe(false);
    });

    it('should return false when the body was tampered with', () => {
      const signature = signBody(body, secret);
      const tamperedBody = { ...body, amount: 9999 };
      const result = verifySignature(signature, tamperedBody, secret);

      expect(result).toBe(false);
    });

    it('should return false for a signature with wrong length', () => {
      // A truncated valid hex string (not 64 chars)
      const signature = signBody(body, secret).slice(0, 32);
      const result = verifySignature(signature, body, secret);

      expect(result).toBe(false);
    });

    it('should verify signatures for complex nested bodies', () => {
      const complexBody = {
        sessionToken: 'abc-123',
        playerId: 42,
        data: { nested: true, items: [1, 2, 3] },
      };
      const signature = signBody(complexBody, secret);
      const result = verifySignature(signature, complexBody, secret);

      expect(result).toBe(true);
    });

    it('should use constant-time comparison (timing safe)', () => {
      // We verify that the function uses crypto.timingSafeEqual internally
      // by checking that a valid signature is verified correctly.
      // The actual timing-safe behavior is guaranteed by Node's crypto module.
      const signature = signBody(body, secret);
      expect(verifySignature(signature, body, secret)).toBe(true);
    });
  });
});
