const { Pool } = require('pg');

function createMemoryRepository() {
  const items = new Map();
  const users = new Map();
  let nextItemId = 1;
  let nextUserId = 1;

  return {
    async initialize() {},
    async close() {},
    items: {
      async list() {
        return [...items.values()];
      },
      async find(id) {
        return items.get(id) ?? null;
      },
      async create(name) {
        const item = { id: nextItemId++, name };
        items.set(item.id, item);
        return item;
      },
      async update(id, name) {
        if (!items.has(id)) return null;
        const item = { id, name };
        items.set(id, item);
        return item;
      },
      async delete(id) {
        return items.delete(id);
      },
    },
    users: {
      async findByEmail(email) {
        return users.get(email) ?? null;
      },
      async create(email, passwordHash) {
        if (users.has(email)) return null;
        const user = { id: nextUserId++, email, passwordHash };
        users.set(email, user);
        return user;
      },
    },
  };
}

function createPostgresRepository(connectionString) {
  const pool = new Pool({ connectionString });
  pool.on('error', () => console.error('An idle PostgreSQL connection failed'));

  async function firstRow(sql, parameters) {
    const { rows } = await pool.query(sql, parameters);
    return rows[0] ?? null;
  }

  return {
    async initialize() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS items (
          id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          name TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL
        );
      `);
    },
    close: () => pool.end(),
    items: {
      async list() {
        const { rows } = await pool.query('SELECT id, name FROM items ORDER BY id');
        return rows;
      },
      find: (id) => firstRow('SELECT id, name FROM items WHERE id = $1::bigint', [id]),
      create: (name) => firstRow('INSERT INTO items (name) VALUES ($1) RETURNING id, name', [name]),
      update: (id, name) => firstRow(
        'UPDATE items SET name = $2 WHERE id = $1::bigint RETURNING id, name', [id, name],
      ),
      async delete(id) {
        const { rowCount } = await pool.query('DELETE FROM items WHERE id = $1::bigint', [id]);
        return rowCount > 0;
      },
    },
    users: {
      findByEmail: (email) => firstRow(
        'SELECT id, email, password_hash AS "passwordHash" FROM users WHERE email = $1', [email],
      ),
      create: (email, passwordHash) => firstRow(
        `INSERT INTO users (email, password_hash) VALUES ($1, $2)
         ON CONFLICT (email) DO NOTHING RETURNING id, email, password_hash AS "passwordHash"`,
        [email, passwordHash],
      ),
    },
  };
}

function createRepository(databaseUrl) {
  return databaseUrl ? createPostgresRepository(databaseUrl) : createMemoryRepository();
}

module.exports = { createRepository };
