const { createApp } = require('./app');
const { createRepository } = require('./repository');

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret?.trim() || Buffer.byteLength(jwtSecret) < 32) {
  throw new Error('JWT_SECRET must be at least 32 bytes of secret material');
}

async function start() {
  const repository = createRepository(process.env.DATABASE_URL);
  try {
    await repository.initialize();
    createApp({ repository, jwtSecret }).listen(port, () => {
      console.log(`API listening on http://localhost:${port}`);
    });
  } catch (error) {
    await repository.close();
    throw error;
  }
}

start().catch(() => {
  console.error('Could not initialize the API. Check the database configuration.');
  process.exitCode = 1;
});
