const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { createApp } = require('../src/app');
const { createRepository } = require('../src/repository');

let api;
let repository;
let adminPool;
let schema;
let scopedPool;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  schema = `test_${randomUUID().replaceAll('-', '')}`;
  adminPool = new Pool({ connectionString: process.env.DATABASE_URL });
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  scopedPool = new Pool({ connectionString: url.toString() });
  repository = createRepository(url.toString());
  await repository.initialize();
});

beforeEach(async () => {
  if (scopedPool) {
    await scopedPool.query('TRUNCATE items, users RESTART IDENTITY');
  } else {
    repository = createRepository();
  }
  api = request(createApp({ repository }));
});

afterAll(async () => {
  await repository?.close();
  await scopedPool?.end();
  if (adminPool) {
    try {
      await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await adminPool.end();
    }
  }
});

test('reports health', async () => {
  await api.get('/health').expect(200, { status: 'ok' });
});

test('creates, lists, reads, updates, and deletes an item', async () => {
  await api.get('/items').expect(200, []);
  const created = await api.post('/items').send({ name: '  Notebook  ' })
    .expect(201, { id: 1, name: 'Notebook' });
  expect(created.headers.location).toBe('/items/1');
  await api.get('/items').expect(200, [{ id: 1, name: 'Notebook' }]);
  await api.get(created.headers.location).expect(200, { id: 1, name: 'Notebook' });
  await api.put('/items/1').send({ name: 'Sketchbook' })
    .expect(200, { id: 1, name: 'Sketchbook' });
  await api.get('/items/1').expect(200, { id: 1, name: 'Sketchbook' });
  await api.delete('/items/1').expect(204, '');
  await api.get('/items/1').expect(404, { error: 'Item not found' });
  await api.get('/items').expect(200, []);
});

test('returns not found for a valid ID above the database integer range', async () => {
  await api.get('/items/2147483648').expect(404, { error: 'Item not found' });
});

test.each([{}, { name: 123 }, { name: '  ' }, { name: 'a\0b' }])('rejects invalid item %j', async (body) => {
  await api.post('/items').send(body)
    .expect(400, { error: 'name must be a non-empty string' });
  await api.get('/items').expect(200, []);
});

test('rejects invalid updates without changing items', async () => {
  await api.post('/items').send({ name: 'Notebook' }).expect(201);
  await api.put('/items/1').send({ name: null })
    .expect(400, { error: 'name must be a non-empty string' });
  await api.get('/items/1').expect(200, { id: 1, name: 'Notebook' });
});

test.each(['abc', '0', '1.5', '9007199254740992'])('rejects invalid ID %s', async (id) => {
  await api.get(`/items/${id}`).expect(400, { error: 'Item ID must be a positive integer' });
});

test('returns JSON for unknown routes and malformed or oversized bodies', async () => {
  await api.get('/unknown').expect(404, { error: 'Route not found' });
  await api.post('/items').type('json').send('{"name":')
    .expect(400, { error: 'Invalid JSON' });
  await api.post('/items').send({ name: 'x'.repeat(102401) })
    .expect(413, { error: 'Request body is too large' });
});
