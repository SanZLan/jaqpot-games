/**
 * Unit Tests: Session Service
 *
 * Tests createGameSession, getSessionByToken, validateSession, and
 * updateProviderSessionId from casino/services/sessionService.ts.
 *
 * The sessionService delegates to casinoRepository functions. We mock
 * the entire casinoRepository module so we can control return values.
 */

// ---------------------------------------------------------------------------
// Mock casinoRepository before importing module under test
// ---------------------------------------------------------------------------

const mockCreateSession = jest.fn();
const mockFindSessionByToken = jest.fn();
const mockUpdateSessionProviderSessionId = jest.fn();

jest.mock('../../src/casino/repositories/casinoRepository', () => ({
  createSession: mockCreateSession,
  findSessionByToken: mockFindSessionByToken,
  updateSessionProviderSessionId: mockUpdateSessionProviderSessionId,
}));

import {
  createGameSession,
  getSessionByToken,
  validateSession,
  updateProviderSessionId,
} from '../../src/casino/services/sessionService';
import { SessionNotFoundError } from '../../src/shared/errors/AppError';

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------

describe('SessionService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // createGameSession
  // =========================================================================
  describe('createGameSession', () => {
    it('should delegate to casinoRepository.createSession with correct data', async () => {
      const sessionData = {
        token: 'session-token-abc',
        userId: 1,
        walletId: 1,
        gameId: 1,
      };

      const mockCreated = {
        id: 10,
        ...sessionData,
        providerSessionId: null,
        isActive: true,
        createdAt: new Date(),
      };
      mockCreateSession.mockResolvedValue(mockCreated);

      const result = await createGameSession(sessionData);

      expect(mockCreateSession).toHaveBeenCalledWith(sessionData);
      expect(result).toEqual(mockCreated);
    });

    it('should include providerSessionId when provided', async () => {
      const sessionData = {
        token: 'session-token-def',
        userId: 1,
        walletId: 1,
        gameId: 1,
        providerSessionId: 'PROV_123',
      };

      mockCreateSession.mockResolvedValue({ id: 11, ...sessionData });

      const result = await createGameSession(sessionData);

      expect(mockCreateSession).toHaveBeenCalledWith(sessionData);
      expect(result.providerSessionId).toBe('PROV_123');
    });
  });

  // =========================================================================
  // getSessionByToken
  // =========================================================================
  describe('getSessionByToken', () => {
    it('should return the session when found', async () => {
      const mockSession = {
        id: 10,
        token: 'valid-token',
        userId: 1,
        walletId: 1,
        gameId: 1,
        isActive: true,
        user: { id: 1, username: 'testplayer' },
        wallet: { id: 1, currencyCode: 'USD', playableBalance: BigInt(100000) },
        game: { id: 1, name: 'Lucky Slots', provider: { code: 'JAQPOT' } },
      };
      mockFindSessionByToken.mockResolvedValue(mockSession);

      const result = await getSessionByToken('valid-token');

      expect(mockFindSessionByToken).toHaveBeenCalledWith('valid-token');
      expect(result).toEqual(mockSession);
    });

    it('should return null when session is not found', async () => {
      mockFindSessionByToken.mockResolvedValue(null);

      const result = await getSessionByToken('nonexistent-token');

      expect(result).toBeNull();
    });
  });

  // =========================================================================
  // validateSession
  // =========================================================================
  describe('validateSession', () => {
    it('should return the session when it exists and is active', async () => {
      const mockSession = {
        id: 10,
        token: 'active-token',
        isActive: true,
        walletId: 1,
        wallet: { id: 1, currencyCode: 'USD' },
      };
      mockFindSessionByToken.mockResolvedValue(mockSession);

      const result = await validateSession('active-token');

      expect(result).toEqual(mockSession);
    });

    it('should throw SessionNotFoundError when session does not exist', async () => {
      mockFindSessionByToken.mockResolvedValue(null);

      await expect(validateSession('missing-token')).rejects.toThrow(
        SessionNotFoundError
      );
      await expect(validateSession('missing-token')).rejects.toThrow(
        'Game session not found'
      );
    });

    it('should throw SessionNotFoundError when session is inactive', async () => {
      const mockSession = {
        id: 10,
        token: 'inactive-token',
        isActive: false,
      };
      mockFindSessionByToken.mockResolvedValue(mockSession);

      await expect(validateSession('inactive-token')).rejects.toThrow(
        SessionNotFoundError
      );
      await expect(validateSession('inactive-token')).rejects.toThrow(
        'Game session is no longer active'
      );
    });
  });

  // =========================================================================
  // updateProviderSessionId
  // =========================================================================
  describe('updateProviderSessionId', () => {
    it('should delegate to casinoRepository.updateSessionProviderSessionId', async () => {
      const mockUpdated = {
        id: 10,
        providerSessionId: 'PROV_456',
      };
      mockUpdateSessionProviderSessionId.mockResolvedValue(mockUpdated);

      const result = await updateProviderSessionId(10, 'PROV_456');

      expect(mockUpdateSessionProviderSessionId).toHaveBeenCalledWith(
        10,
        'PROV_456'
      );
      expect(result).toEqual(mockUpdated);
    });
  });
});
