const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const response = (description, schema) => ({ description, content: json(schema) });
const requestBody = (name) => ({ required: true, content: json(ref(name)) });
const error = (description) => response(description, ref('Error'));
const bearer = [{ bearerAuth: [] }];
const id = [{ $ref: '#/components/parameters/ItemId' }];
const bodyErrors = {
  400: error('Invalid input or malformed JSON'),
  413: error('Request body is too large'),
  415: error('Unsupported request encoding or charset'),
};
const unauthorized = {
  ...error('A valid Bearer token is required'),
  headers: { 'WWW-Authenticate': { schema: { type: 'string', example: 'Bearer' } } },
};
const serverError = error('Internal server error');

module.exports = {
  openapi: '3.0.3',
  info: { title: 'Node.js Items API', version: '1.0.0' },
  paths: {
    '/health': {
      get: {
        summary: 'Check API health',
        responses: {
          200: response('API is running', {
            type: 'object',
            required: ['status'],
            properties: { status: { type: 'string', enum: ['ok'] } },
          }),
        },
      },
    },
    '/auth/register': {
      post: {
        summary: 'Register and receive a JWT',
        requestBody: requestBody('Credentials'),
        responses: {
          201: response('Account created', ref('Token')),
          ...bodyErrors,
          409: error('Email is already registered'),
          500: serverError,
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Log in and receive a JWT',
        requestBody: requestBody('Credentials'),
        responses: {
          200: response('Login successful', ref('Token')),
          ...bodyErrors,
          401: error('Invalid email or password'),
          500: serverError,
        },
      },
    },
    '/items': {
      get: {
        summary: 'List items',
        responses: {
          200: response('Items', { type: 'array', items: ref('Item') }),
          500: serverError,
        },
      },
      post: {
        summary: 'Create an item',
        security: bearer,
        requestBody: requestBody('ItemInput'),
        responses: {
          201: {
            ...response('Item created', ref('Item')),
            headers: { Location: { schema: { type: 'string', example: '/items/1' } } },
          },
          ...bodyErrors,
          401: unauthorized,
          500: serverError,
        },
      },
    },
    '/items/{id}': {
      parameters: id,
      get: {
        summary: 'Get an item',
        responses: {
          200: response('Item found', ref('Item')),
          400: error('Invalid item ID'),
          404: error('Item not found'),
          500: serverError,
        },
      },
      put: {
        summary: 'Update an item',
        security: bearer,
        requestBody: requestBody('ItemInput'),
        responses: {
          200: response('Item updated', ref('Item')),
          ...bodyErrors,
          401: unauthorized,
          404: error('Item not found'),
          500: serverError,
        },
      },
      delete: {
        summary: 'Delete an item',
        security: bearer,
        responses: {
          204: { description: 'Item deleted' },
          400: error('Invalid item ID'),
          401: unauthorized,
          404: error('Item not found'),
          500: serverError,
        },
      },
    },
    '/docs/': {
      get: {
        summary: 'Open Swagger UI',
        responses: {
          200: { description: 'Swagger UI', content: { 'text/html': { schema: { type: 'string' } } } },
        },
      },
    },
    '/docs/openapi.json': {
      get: {
        summary: 'Download the OpenAPI document',
        responses: { 200: response('OpenAPI document', { type: 'object' }) },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    parameters: {
      ItemId: {
        name: 'id',
        in: 'path',
        required: true,
        schema: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
      },
    },
    schemas: {
      Credentials: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', maxLength: 254, example: 'reader@example.com' },
          password: {
            type: 'string',
            format: 'password',
            minLength: 8,
            description: 'Must be no more than 72 UTF-8 bytes.',
          },
        },
      },
      Token: {
        type: 'object',
        required: ['token'],
        properties: { token: { type: 'string', description: 'Bearer JWT valid for one hour.' } },
      },
      ItemInput: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', minLength: 1, description: 'Non-empty after trimming.', example: 'Notebook' },
        },
      },
      Item: {
        type: 'object',
        required: ['id', 'name'],
        properties: { id: { type: 'integer', minimum: 1, example: 1 }, name: { type: 'string', example: 'Notebook' } },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'string' } },
      },
    },
  },
};
