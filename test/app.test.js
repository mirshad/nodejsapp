const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createRepository } = require('../src/repository');

const jwtSecret = 'test-only JWT secret, never use for a real deployment';
const credentials = { email: 'reader@example.com', password: 'example-password' };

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
  api = request(createApp({ repository, jwtSecret }));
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

async function register() {
  const { body } = await api.post('/auth/register').send(credentials).expect(201);
  return body.token;
}

test('registers once, stores a hash, and returns a usable token on login', async () => {
  expect(await register()).toEqual(expect.any(String));
  const user = await repository.users.findByEmail(credentials.email);
  expect(user.passwordHash).not.toBe(credentials.password);
  await api.post('/auth/register').send({ ...credentials, email: ' Reader@Example.com ' })
    .expect(409, { error: 'Email is already registered' });
  const secondApi = request(createApp({ repository, jwtSecret }));
  const { body } = await secondApi.post('/auth/login').send(credentials).expect(200);
  await secondApi.post('/items').auth(body.token, { type: 'bearer' })
    .send({ name: 'Notebook' }).expect(201);
});

test('rejects invalid credentials without revealing whether the user exists', async () => {
  await api.post('/auth/register').send({ ...credentials, email: 'invalid' }).expect(400);
  await api.post('/auth/register').send({ ...credentials, password: 'é'.repeat(37) }).expect(400);
  await api.post('/auth/login').send({ ...credentials, password: 'short' }).expect(400);
  await api.post('/auth/login').send(credentials).expect(401, { error: 'Invalid email or password' });
  await register();
  await api.post('/auth/login').send({ ...credentials, password: 'wrong-password' })
    .expect(401, { error: 'Invalid email or password' });
});

test('rejects item writes without a valid Bearer token', async () => {
  const error = { error: 'A valid Bearer token is required' };
  const expired = jwt.sign({}, jwtSecret, { subject: '1', expiresIn: -1 });
  await api.post('/items').send({ name: 'Notebook' })
    .expect('WWW-Authenticate', 'Bearer').expect(401, error);
  await api.put('/items/1').auth('not-a-token', { type: 'bearer' })
    .send({ name: 'Notebook' }).expect(401, error);
  await api.delete('/items/1').auth(expired, { type: 'bearer' }).expect(401, error);
  await api.get('/items').expect(200, []);
});

test('reports health', async () => {
  await api.get('/health').expect(200, { status: 'ok' });
});

test('serves Swagger UI and documents public routes and protected item writes', async () => {
  await api.get('/docs').expect(301).expect('Location', '/docs/');
  await api.get('/docs/').expect(200).expect('Content-Type', /html/).expect(/Swagger UI/);
  await api.get('/docs/swagger-ui-init.js').expect(200).expect(/openapi\.json/);
  await api.get('/docs/not-an-endpoint').expect(404, { error: 'Route not found' });
  const { body: spec } = await api.get('/docs/openapi.json').expect(200);
  expect(spec.openapi).toBe('3.0.3');
  expect(spec.components.securitySchemes.bearerAuth).toEqual({
    type: 'http', scheme: 'bearer', bearerFormat: 'JWT',
  });
  for (const [path, method] of [
    ['/items', 'post'], ['/items/{id}', 'put'], ['/items/{id}', 'delete'],
  ]) {
    expect(spec.paths[path][method].security).toEqual([{ bearerAuth: [] }]);
  }
  for (const [path, method] of [
    ['/health', 'get'], ['/items', 'get'], ['/items/{id}', 'get'],
    ['/auth/register', 'post'], ['/auth/login', 'post'],
  ]) {
    expect(spec.paths[path][method]).toBeDefined();
    expect(spec.paths[path][method].security).toBeUndefined();
  }
});

test('creates, lists, reads, updates, and deletes an item', async () => {
  const token = await register();
  await api.get('/items').expect(200, []);
  const created = await api.post('/items').auth(token, { type: 'bearer' }).send({ name: '  Notebook  ' })
    .expect(201, { id: 1, name: 'Notebook' });
  expect(created.headers.location).toBe('/items/1');
  await api.get('/items').expect(200, [{ id: 1, name: 'Notebook' }]);
  await api.get(created.headers.location).expect(200, { id: 1, name: 'Notebook' });
  await api.put('/items/1').auth(token, { type: 'bearer' }).send({ name: 'Sketchbook' })
    .expect(200, { id: 1, name: 'Sketchbook' });
  await api.get('/items/1').expect(200, { id: 1, name: 'Sketchbook' });
  await api.delete('/items/1').auth(token, { type: 'bearer' }).expect(204, '');
  await api.get('/items/1').expect(404, { error: 'Item not found' });
  await api.get('/items').expect(200, []);
});

test('returns not found for a valid ID above the database integer range', async () => {
  await api.get('/items/2147483648').expect(404, { error: 'Item not found' });
});

test.each([{}, { name: 123 }, { name: '  ' }, { name: 'a\0b' }])('rejects invalid item %j', async (body) => {
  const token = await register();
  await api.post('/items').auth(token, { type: 'bearer' }).send(body)
    .expect(400, { error: 'name must be a non-empty string' });
  await api.get('/items').expect(200, []);
});

test('rejects invalid updates without changing items', async () => {
  const token = await register();
  await api.post('/items').auth(token, { type: 'bearer' }).send({ name: 'Notebook' }).expect(201);
  await api.put('/items/1').auth(token, { type: 'bearer' }).send({ name: null })
    .expect(400, { error: 'name must be a non-empty string' });
  await api.get('/items/1').expect(200, { id: 1, name: 'Notebook' });
});

test.each(['abc', '0', '1.5', '9007199254740992'])('rejects invalid ID %s', async (id) => {
  await api.get(`/items/${id}`).expect(400, { error: 'Item ID must be a positive integer' });
});

test('returns JSON for unknown routes and malformed or oversized bodies', async () => {
  const token = await register();
  await api.get('/unknown').expect(404, { error: 'Route not found' });
  await api.post('/items').auth(token, { type: 'bearer' }).type('json').send('{"name":')
    .expect(400, { error: 'Invalid JSON' });
  await api.post('/items').auth(token, { type: 'bearer' }).send({ name: 'x'.repeat(102401) })
    .expect(413, { error: 'Request body is too large' });
});
