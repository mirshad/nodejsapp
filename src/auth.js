const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body?.password;
  if (email.length > 254 || !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/.test(email)) {
    return null;
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    return null;
  }
  return { email, password };
}

function createAuth(users, secret) {
  function issueToken(user) {
    return {
      token: jwt.sign({}, secret, {
        algorithm: 'HS256',
        subject: String(user.id),
        expiresIn: '1h',
      }),
    };
  }

  function unauthorized(res) {
    return res.set('WWW-Authenticate', 'Bearer')
      .status(401).json({ error: 'A valid Bearer token is required' });
  }

  return {
    async register(req, res) {
      const credentials = readCredentials(req.body);
      if (!credentials) return res.status(400).json({ error: 'Invalid email or password format' });
      const { email, password } = credentials;
      const user = await users.create(email, await bcrypt.hash(password, 12));
      if (!user) return res.status(409).json({ error: 'Email is already registered' });
      res.status(201).json(issueToken(user));
    },
    async login(req, res) {
      const credentials = readCredentials(req.body);
      if (!credentials) return res.status(400).json({ error: 'Invalid email or password format' });
      const { email, password } = credentials;
      const user = await users.findByEmail(email);
      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }
      res.json(issueToken(user));
    },
    requireAuth(req, res, next) {
      const match = /^Bearer +([^\s]+)$/i.exec(req.get('Authorization') ?? '');
      if (!match) return unauthorized(res);
      try {
        const payload = jwt.verify(match[1], secret, { algorithms: ['HS256'] });
        if (typeof payload.sub !== 'string' || !/^[1-9][0-9]*$/.test(payload.sub)) {
          return unauthorized(res);
        }
      } catch {
        return unauthorized(res);
      }
      next();
    },
  };
}

module.exports = { createAuth };
