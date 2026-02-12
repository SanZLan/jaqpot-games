import { Router } from 'express';
import { verifyCasinoSignature } from '../middleware/verifyCasinoSignature';
import { launchGameController } from '../controllers/launchGame';
import { simulateRoundController } from '../controllers/simulateRound';
import { getBalanceController } from '../controllers/getBalance';
import { debitController } from '../controllers/debit';
import { creditController } from '../controllers/credit';
import { rollbackController } from '../controllers/rollback';

// =============================================================================
// Casino Router
//
// Mounts all casino endpoints. Provider-facing endpoints (getBalance, debit,
// credit, rollback) are protected by HMAC signature verification middleware.
// Public endpoints (launchGame, simulateRound) have no authentication since
// they are initiated by the game client.
// =============================================================================

const casinoRouter = Router();

// --- Public endpoints (no HMAC middleware) ---
casinoRouter.post('/launchGame', launchGameController);
casinoRouter.post('/simulateRound', simulateRoundController);

// --- Provider-facing endpoints (HMAC-authenticated) ---
casinoRouter.post('/getBalance', verifyCasinoSignature, getBalanceController);
casinoRouter.post('/debit', verifyCasinoSignature, debitController);
casinoRouter.post('/credit', verifyCasinoSignature, creditController);
casinoRouter.post('/rollback', verifyCasinoSignature, rollbackController);

export default casinoRouter;
