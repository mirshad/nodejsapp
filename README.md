# Node.js Items API

A small Express REST API. By default, items are stored in memory and reset
when the server restarts. Set `DATABASE_URL` to store them in PostgreSQL.

## Run locally

Requires Node.js 20+ and npm.

```sh
npm install
npm start
```

The default address is `http://localhost:3000`. To use another port, run
`PORT=4000 npm start` in Bash or `$env:PORT = '4000'; npm start` in PowerShell.
Run the test suite with `npm test`.

For PostgreSQL, create an empty database, then set `DATABASE_URL` to its connection
URL (for example, `postgresql://localhost:5432/nodejs_api`) before starting the API.
The API creates its tables on startup; the database role needs permission to create
them. With `DATABASE_URL` set, tests use a temporary schema in that database, so the
test role also needs permission to create schemas. Use a dedicated test database.

## Endpoints

| Method | Path | Success |
| --- | --- | --- |
| GET | `/health` | 200 with `{"status":"ok"}` |
| GET | `/items` | 200 with an array of items |
| GET | `/items/:id` | 200 with the item |
| POST | `/items` | 201 with the created item and a `Location` header |
| PUT | `/items/:id` | 200 with the updated item |
| DELETE | `/items/:id` | 204 with no body |

An item has a server-assigned numeric `id` and a `name`. For POST and PUT,
send a JSON body with a non-empty string `name`; surrounding whitespace is
trimmed. Invalid requests return 400, and unknown items or routes return 404.
Errors use the JSON shape `{"error":"message"}`.

## Example

These commands use Bash syntax:

```sh
curl http://localhost:3000/health
curl -X POST http://localhost:3000/items -H 'Content-Type: application/json' -d '{"name":"Notebook"}'
curl http://localhost:3000/items
curl http://localhost:3000/items/1
curl -X PUT http://localhost:3000/items/1 -H 'Content-Type: application/json' -d '{"name":"Sketchbook"}'
curl -i -X DELETE http://localhost:3000/items/1
```
