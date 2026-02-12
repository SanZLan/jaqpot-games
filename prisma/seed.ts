import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting database seed...');

  // Create test user
  const user = await prisma.cASINO_USERS.create({
    data: {
      username: 'testplayer',
      email: 'testplayer@example.com',
    },
  });
  console.log(`✓ Created user: ${user.username} (ID: ${user.id})`);

  // Create wallet with initial balance (1000.00 USD = 100000 cents)
  const wallet = await prisma.cASINO_WALLETS.create({
    data: {
      userId: user.id,
      currencyCode: 'USD',
      playableBalance: BigInt(100000),
      redeemableBalance: BigInt(0),
    },
  });
  console.log(`✓ Created wallet for user ${user.id} with balance: 1000.00 USD`);

  // Create game provider
  const provider = await prisma.cASINO_GAME_PROVIDERS.create({
    data: {
      code: 'JAQPOT',
      name: 'Jaqpot Games',
      apiEndpoint: process.env.PROVIDER_API_ENDPOINT || 'http://localhost:3000/provider',
      secretKey: process.env.PROVIDER_SECRET || 'provider-secret-key',
    },
  });
  console.log(`✓ Created game provider: ${provider.name} (Code: ${provider.code})`);

  // Create casino game
  const casinoGame = await prisma.cASINO_GAMES.create({
    data: {
      providerId: provider.id,
      providerGameId: 'SLOTS_001',
      name: 'Lucky Slots',
      minBet: BigInt(100), // 1.00
      maxBet: BigInt(10000), // 100.00
    },
  });
  console.log(`✓ Created casino game: ${casinoGame.name} (ID: ${casinoGame.id})`);

  // Provider side - Create game
  const providerGame = await prisma.pROVIDER_GAMES.create({
    data: {
      gameId: 'SLOTS_001',
      name: 'Lucky Slots',
      minBet: BigInt(100), // 1.00
      maxBet: BigInt(10000), // 100.00
    },
  });
  console.log(`✓ Created provider game: ${providerGame.name} (Game ID: ${providerGame.gameId})`);

  // Provider side - Create casino record
  // NOTE: casinoCode must match the provider.code from the casino side
  const providerCasino = await prisma.pROVIDER_CASINOS.create({
    data: {
      casinoCode: 'JAQPOT',  // Must match provider.code ('JAQPOT')
      name: 'Jaqpot Casino',
      casinoApiEndpoint: process.env.CASINO_API_ENDPOINT || 'http://localhost:3000/casino',
      casinoSecret: process.env.CASINO_SECRET || 'casino-secret-key',
    },
  });
  console.log(`✓ Created provider casino record: ${providerCasino.name} (Code: ${providerCasino.casinoCode})`);

  console.log('\n=== Seed Data Summary ===');
  console.log(`User ID: ${user.id}`);
  console.log(`Wallet ID: ${wallet.id}`);
  console.log(`Casino Game ID: ${casinoGame.id}`);
  console.log(`Initial Balance: 1000.00 USD`);
  console.log('\nSeed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
