# Node.js Items API

A small Express REST API. By default, items and accounts are stored in memory
and reset when the server restarts. Set `DATABASE_URL` to persist them in PostgreSQL.

## Run locally

Requires Node.js 20+ and npm.

```sh
npm install
export JWT_SECRET="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
npm start
```

The default address is `http://localhost:3000`. To use another port, run
`PORT=4000 npm start` in Bash or `$env:PORT = '4000'; npm start` in PowerShell.
In PowerShell, set the secret with
`$env:JWT_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`
before starting. The secret must be at least 32 bytes; keep it private and stable
across deploys if you want existing tokens to remain valid.
Run the test suite with `npm test`.

For PostgreSQL, create an empty database, then set `DATABASE_URL` to its connection
URL (for example, `postgresql://localhost:5432/nodejs_api`) before starting the API.
The API creates its tables on startup; the database role needs permission to create
them. With `DATABASE_URL` set, tests use a temporary schema in that database, so the
test role also needs permission to create schemas. Use a dedicated test database.

## Endpoints

Open [Swagger UI](http://localhost:3000/docs) to try these endpoints, or
download the [OpenAPI JSON](http://localhost:3000/docs/openapi.json).
In Swagger UI, use **Authorize** with a token returned by registration or login.

| Method | Path | Bearer token | Success |
| --- | --- | --- | --- |
| GET | `/health` | No | 200 with `{"status":"ok"}` |
| POST | `/auth/register` | No | 201 with a token |
| POST | `/auth/login` | No | 200 with a token |
| GET | `/items` | No | 200 with an array of items |
| GET | `/items/:id` | No | 200 with the item |
| POST | `/items` | Yes | 201 with the created item and a `Location` header |
| PUT | `/items/:id` | Yes | 200 with the updated item |
| DELETE | `/items/:id` | Yes | 204 with no body |
| GET | `/docs` | No | 200 with Swagger UI after a redirect |
| GET | `/docs/openapi.json` | No | 200 with the OpenAPI specification |

Register and log in with JSON containing an `email` and a `password`
(at least 8 characters and no more than 72 UTF-8 bytes). Passwords are stored
as bcrypt hashes. Both endpoints return `{"token":"..."}`; send it as
`Authorization: Bearer <token>` for item writes. Tokens expire after one hour.
Any authenticated user can modify the shared item list.

An item has a server-assigned numeric `id` and a `name`. For POST and PUT,
send a JSON body with a non-empty string `name`; surrounding whitespace is
trimmed. Invalid requests return 400, and unknown items or routes return 404.
Errors use the JSON shape `{"error":"message"}`.

## Example

These commands use Bash syntax:

```sh
curl http://localhost:3000/health
TOKEN=$(curl -fsS http://localhost:3000/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"reader@example.com","password":"example-password"}' \
  | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).token')
curl http://localhost:3000/items -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"name":"Notebook"}'
curl http://localhost:3000/items
curl http://localhost:3000/items/1
curl -X PUT http://localhost:3000/items/1 -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"name":"Sketchbook"}'
curl -i -X DELETE http://localhost:3000/items/1 -H "Authorization: Bearer $TOKEN"
```
