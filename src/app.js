const express = require('express');
const swaggerUi = require('swagger-ui-express');
const { createAuth } = require('./auth');
const openapi = require('./openapi');
const { createRepository } = require('./repository');

const docsOptions = { swaggerOptions: { url: './openapi.json' } };

function createApp({ repository = createRepository(), jwtSecret } = {}) {
  const app = express();
  const { items, users } = repository;
  const auth = createAuth(users, jwtSecret);

  app.use(express.json());

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/auth/register', auth.register);
  app.post('/auth/login', auth.login);

  app.get('/docs/openapi.json', (req, res) => {
    res.json(openapi);
  });
  app.use('/docs', swaggerUi.serveFiles(null, docsOptions));
  app.get('/docs/', swaggerUi.setup(null, docsOptions));

  app.get('/items', async (req, res) => {
    res.json(await items.list());
  });

  function validateItemId(req, res, next) {
    const id = Number(req.params.id);
    if (!/^[1-9][0-9]*$/.test(req.params.id) || !Number.isSafeInteger(id)) {
      return res.status(400).json({ error: 'Item ID must be a positive integer' });
    }
    res.locals.itemId = id;
    next();
  }

  function validateItem(req, res, next) {
    const name = req.body?.name;
    if (typeof name !== 'string' || name.trim() === '' || name.includes('\0')) {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    res.locals.itemName = name.trim();
    next();
  }

  app.get('/items/:id', validateItemId, async (req, res) => {
    const item = await items.find(res.locals.itemId);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    res.json(item);
  });

  app.post('/items', auth.requireAuth, validateItem, async (req, res) => {
    const item = await items.create(res.locals.itemName);
    res.location(`/items/${item.id}`).status(201).json(item);
  });

  app.put('/items/:id', auth.requireAuth, validateItemId, validateItem, async (req, res) => {
    const item = await items.update(res.locals.itemId, res.locals.itemName);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    res.json(item);
  });

  app.delete('/items/:id', auth.requireAuth, validateItemId, async (req, res) => {
    if (!await items.delete(res.locals.itemId)) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.status(204).end();
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large' });
    }
    if (err.status === 415) {
      return res.status(415).json({ error: 'Unsupported request encoding or charset' });
    }
    if (err.status === 400) {
      return res.status(400).json({ error: 'Bad request' });
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
