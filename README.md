# Casino & Game Provider Integration

A bidirectional integration between a Casino Platform and a Game Provider, demonstrating secure transaction handling, HMAC authentication, and atomic balance operations.

## Tech Stack

- **Node.js 18+** with TypeScript
- **Express.js** for REST APIs
- **Prisma ORM** with PostgreSQL 15
- **HMAC-SHA256** authentication
- **Docker** for database containerization

## Quick Start

### Prerequisites

- Node.js 18 or higher
- Docker and Docker Compose
- npm

### Installation & Setup

```bash
# 1. Install dependencies
npm install

# 2. Start PostgreSQL (port 5433)
docker compose up -d

# 3. Initialize database and seed test data
npm run db:setup

# 4. Start the server
npm run dev
```

The server will be available at `http://localhost:3000`

### Database Configuration

The project uses PostgreSQL on **port 5433** (mapped from container port 5432) to avoid conflicts with local installations. Connection details:

- Database: `jaqpot_games`
- User: `postgres`
- Password: `postgres`
- URL: `postgresql://postgres:postgres@127.0.0.1:5433/jaqpot_games`

### Seed Data

After running `npm run db:setup`, the database contains:

- Test user: `testplayer` (ID: 1)
- Initial balance: $1,000.00 USD
- Test game: Lucky Slots (ID: 1)

## Running the Simulation

To test the complete integration flow:

```bash
curl -X POST http://localhost:3000/casino/simulateRound \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "gameId": 1, "currency": "USD"}'
```

### Simulation Flow

The simulation demonstrates all key features in 8 steps:

1. **Initial Balance**: $1,000.00
2. **Bet #1** (-$10.00): $990.00
3. **Bet #2** (-$5.00): $985.00
4. **Win Payout** (+$25.00): $1,010.00
5. **Bet #3** (-$2.00): $1,008.00
6. **Rollback Bet #3** (+$2.00): $1,010.00
7. **Replay Bet #1** (idempotent, no change): $1,010.00
8. **Final Balance**: $1,010.00

## API Endpoints

### Casino Platform (`/casino/*`)

| Endpoint                     | Auth Required | Description                  |
| ---------------------------- | ------------- | ---------------------------- |
| `POST /casino/launchGame`    | No            | Initialize a game session    |
| `POST /casino/simulateRound` | No            | Run complete simulation flow |
| `POST /casino/getBalance`    | HMAC          | Retrieve player balance      |
| `POST /casino/debit`         | HMAC          | Process bet transaction      |
| `POST /casino/credit`        | HMAC          | Process win payout           |
| `POST /casino/rollback`      | HMAC          | Reverse a bet transaction    |

### Game Provider (`/provider/*`)

| Endpoint                  | Auth Required | Description                 |
| ------------------------- | ------------- | --------------------------- |
| `POST /provider/launch`   | HMAC          | Initialize provider session |
| `POST /provider/simulate` | HMAC          | Execute scripted game round |

## Project Structure

```
src/
├── casino/
│   ├── controllers/      # API route handlers
│   ├── services/         # Business logic (wallet, session)
│   ├── repositories/     # Database access layer
│   ├── middleware/       # HMAC verification
│   └── routes/           # Express router
├── provider/
│   ├── controllers/      # API route handlers
│   ├── services/         # Casino API client, round logic
│   ├── repositories/     # Database access layer
│   ├── middleware/       # HMAC verification
│   └── routes/           # Express router
└── shared/
    ├── utils/            # HMAC, HTTP client
    ├── types/            # TypeScript interfaces
    └── errors/           # Custom error classes
```

## Development Commands

```bash
# Development
npm run dev                   # Start development server
npm run build                 # Build for production
npm start                     # Run production build

# Database
npm run db:setup              # Initialize and seed database
npm run db:reset              # Reset and reseed (deletes all data)
npm run prisma:studio         # Open database GUI
npm run prisma:generate       # Regenerate Prisma client

# Testing
npm test                      # Run all tests (75 tests)
npm run test:watch            # Run tests in watch mode
npm run test:coverage         # Generate coverage report
```

## Testing

The project includes 75 automated tests:

```bash
npm test
```

- **Unit Tests** (40): Business logic with mocked dependencies
- **Integration Tests** (31): API endpoints with HMAC verification
- **E2E Tests** (4): Complete simulation flow with database

Tests automatically reset the database for consistent results.

## Database Schema

### Casino Domain

- `casino_users`, `casino_wallets`, `casino_game_providers`
- `casino_games`, `casino_game_sessions`, `casino_transactions`

### Provider Domain

- `provider_games`, `provider_casinos`, `provider_casino_users`
- `provider_game_rounds`, `provider_bets`

View the complete schema in `prisma/schema.prisma` or use `npm run prisma:studio` to explore the database.

## Troubleshooting

**Port 5432 already in use?**
The project uses port 5433 to avoid conflicts. Verify the `DATABASE_URL` in `.env` uses `127.0.0.1:5433`.

**Connection timeout?**
Wait 5-10 seconds after `docker compose up -d` for PostgreSQL to initialize, then retry.

**Database out of sync?**
Run `npm run db:reset` to reset the database and reseed test data.

## License

ISC
