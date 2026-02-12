import { Router } from 'express';
import { verifyProviderSignature } from '../middleware/verifyProviderSignature';
import { launchController } from '../controllers/launch';
import { simulateController } from '../controllers/simulate';

// =============================================================================
// Provider Router
//
// Mounts all provider endpoints. Both endpoints are protected by HMAC
// signature verification middleware since they are called by the Casino
// service using the `x-provider-signature` header signed with PROVIDER_SECRET.
// =============================================================================

const providerRouter = Router();

// --- Casino-facing endpoints (HMAC-authenticated) ---
providerRouter.post('/launch', verifyProviderSignature, launchController);
providerRouter.post('/simulate', verifyProviderSignature, simulateController);

export default providerRouter;
