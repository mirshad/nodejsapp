const request = require('supertest');
const { createApp } = require('../src/app');

let api;

beforeEach(() => {
  api = request(createApp());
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

test.each([{}, { name: 123 }, { name: '  ' }])('rejects invalid item %j', async (body) => {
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
