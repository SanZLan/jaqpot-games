import { config } from './config/env';
import app from './app';

// =============================================================================
// Application Entry Point
//
// Starts the Express server on the configured port.
// Environment variables are validated by config/env.ts on import.
// =============================================================================

const PORT = config.PORT;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Casino API:   http://localhost:${PORT}/casino`);
  console.log(`Provider API: http://localhost:${PORT}/provider`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
