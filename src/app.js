const express = require('express');

function createApp() {
  const app = express();
  const items = new Map();
  let nextId = 1;

  app.use(express.json());

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/items', (req, res) => {
    res.json([...items.values()]);
  });

  function findItem(req, res, next) {
    const id = Number(req.params.id);
    if (!/^[1-9][0-9]*$/.test(req.params.id) || !Number.isSafeInteger(id)) {
      return res.status(400).json({ error: 'Item ID must be a positive integer' });
    }
    if (!items.has(id)) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.locals.itemId = id;
    next();
  }

  function validateItem(req, res, next) {
    const name = req.body?.name;
    if (typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    res.locals.itemName = name.trim();
    next();
  }

  app.get('/items/:id', findItem, (req, res) => {
    res.json(items.get(res.locals.itemId));
  });

  app.post('/items', validateItem, (req, res) => {
    const item = { id: nextId++, name: res.locals.itemName };
    items.set(item.id, item);
    res.location(`/items/${item.id}`).status(201).json(item);
  });

  app.put('/items/:id', findItem, validateItem, (req, res) => {
    const item = { id: res.locals.itemId, name: res.locals.itemName };
    items.set(item.id, item);
    res.json(item);
  });

  app.delete('/items/:id', findItem, (req, res) => {
    items.delete(res.locals.itemId);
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
