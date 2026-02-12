import express, { Request, Response, NextFunction } from 'express';
import casinoRouter from './casino/routes';
import providerRouter from './provider/routes';
import { AppError } from './shared/errors/AppError';

// =============================================================================
// Express Application Setup
//
// Single Express app with two logically separated routers:
//   - /casino/*  : Casino Platform endpoints (wallet, sessions, simulation)
//   - /provider/* : Game Provider endpoints (launch, simulate)
//
// Each router has its own middleware chain (e.g., HMAC verification).
// A global error handler catches all AppError instances and returns
// structured JSON responses.
// =============================================================================

const app = express();

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

// Parse JSON request bodies (required for all endpoints)
app.use(express.json());

// ---------------------------------------------------------------------------
// Route Mounting
// ---------------------------------------------------------------------------

// Mount Casino routes at /casino namespace
app.use('/casino', casinoRouter);

// Mount Provider routes at /provider namespace
app.use('/provider', providerRouter);

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// ---------------------------------------------------------------------------
// Global Error Handler
// ---------------------------------------------------------------------------

// Express requires all 4 parameters to identify this as an error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  // Operational errors thrown by our application code
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  // Unexpected / programmer errors - log and return generic 500
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  });
});

export default app;
