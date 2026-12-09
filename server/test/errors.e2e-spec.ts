import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';

import { Public } from '../src/common/decorators/public.decorator';
import { ApiError } from '../src/common/exceptions/api-error';
import { ZodBody } from '../src/common/pipes/zod-body.pipe';
import { startApp, type TestApp } from './support/app';

const echoSchema = z.strictObject({ name: z.string(), reps: z.number().optional() });
const optionalSchema = z.strictObject({ name: z.string().optional() });

@Controller('test-errors')
@Public()
class ErrorsTestController {
  @Get('api-error')
  apiError(): never {
    throw new ApiError(409, 'session_in_progress', 'Finish or discard the Session in progress first.');
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictException('That name is taken.');
  }

  @Get('not-found')
  notFound(): never {
    throw new NotFoundException();
  }

  @Get('unavailable')
  unavailable(): never {
    throw new ServiceUnavailableException('pool exhausted at db-1:5432');
  }

  @Get('crash')
  crash(): never {
    throw new Error('database exploded: password=hunter2');
  }

  @Post('echo')
  @HttpCode(200)
  echo(@Body(ZodBody(echoSchema)) body: z.infer<typeof echoSchema>): unknown {
    return body;
  }

  @Post('optional')
  @HttpCode(200)
  optional(@Body(ZodBody(optionalSchema)) body: z.infer<typeof optionalSchema>): unknown {
    return body;
  }
}

const invalidJson = {
  error: { code: 'invalid_json', message: 'Request body must be valid JSON.' },
};

let app: TestApp;
beforeAll(async () => {
  app = await startApp({ controllers: [ErrorsTestController] });
});
afterAll(() => app.close());

const notFound = expect.objectContaining({ error: expect.objectContaining({ code: 'not_found' }) });

test('an unknown route is a JSON 404 not_found', async () => {
  const res = await app.http.get('/no-such-route');

  expect(res.status).toBe(404);
  expect(res.headers['content-type']).toMatch(/^application\/json/);
  expect(res.body).toEqual(notFound);
  expect(typeof res.body.error.message).toBe('string');
});

describe('a known path asked with another method is a JSON 404 not_found', () => {
  test.each([
    ['PUT', '/healthz'],
    ['POST', '/routines/00000000-0000-0000-0000-000000000000'],
    ['PATCH', '/routines'],
    ['PUT', '/exercises/x/image'],
  ])('%s %s', async (method, path) => {
    // No token: no route matched, so no guard ran.
    const res = await app.http[method.toLowerCase() as 'put'](path);

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.body).toEqual(notFound);
  });
});

test('a Nest exception becomes its status, a code named after it, and its message', async () => {
  const conflict = await app.http.get('/test-errors/conflict');
  const missing = await app.http.get('/test-errors/not-found');

  expect(conflict.status).toBe(409);
  expect(conflict.body).toEqual({ error: { code: 'conflict', message: 'That name is taken.' } });
  expect(missing.status).toBe(404);
  expect(missing.body).toEqual({ error: { code: 'not_found', message: 'Not Found' } });
});

test('an ApiError becomes its status and the error body', async () => {
  const res = await app.http.get('/test-errors/api-error');

  expect(res.status).toBe(409);
  expect(res.headers['content-type']).toMatch(/^application\/json/);
  expect(res.body).toEqual({
    error: {
      code: 'session_in_progress',
      message: 'Finish or discard the Session in progress first.',
    },
  });
});

test('any other error is logged and answered with a generic 500 that leaks nothing', async () => {
  const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  try {
    const res = await app.http.get('/test-errors/crash');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'internal', message: 'Something went wrong.' } });
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('GET /test-errors/crash'),
      expect.stringContaining('database exploded'),
    );
  } finally {
    logged.mockRestore();
  }
});

test('a Nest exception of 500 or more is logged and answered with a generic 500, not its message', async () => {
  const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  try {
    const res = await app.http.get('/test-errors/unavailable');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'internal', message: 'Something went wrong.' } });
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('GET /test-errors/unavailable'),
      expect.stringContaining('pool exhausted'),
    );
  } finally {
    logged.mockRestore();
  }
});

test('a body matching the schema reaches the handler', async () => {
  const res = await app.http.post('/test-errors/echo').send({ name: 'Squat', reps: 5 });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ name: 'Squat', reps: 5 });
});

test('a JSON body is read whatever its Content-Type, as Go read it', async () => {
  const res = await app.http.post('/test-errors/echo').set('Content-Type', 'text/plain').send('{"name": "Squat"}');

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ name: 'Squat' });
});

test('malformed JSON is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo').set('Content-Type', 'application/json').send('{"name": ');

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

test('an unknown field is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo').send({ name: 'Squat', weight: 100 });

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

test('a field of the wrong type is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo').send({ name: 5 });

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

test('a missing body is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo');

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

test('a body over 1 MB is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo').send({ name: 'x'.repeat(1024 * 1024) });

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

// Go decoded the first JSON value, then refused any more data with its own
// message, unless what followed began with } or ] (json.Decoder.More). Each
// answer is what the Go API gave, found by running it.
describe('data after the JSON value, as Go read it', () => {
  const singleObject = {
    error: { code: 'invalid_json', message: 'Request body must contain a single JSON object.' },
  };

  test.each(['{"name": "Squat"} {', '{"name": "Squat"}x', '{"name": "}"} 1'])(
    '%s is not a single JSON object',
    async (body) => {
      const res = await app.http.post('/test-errors/echo').send(body);

      expect(res.status).toBe(400);
      expect(res.body).toEqual(singleObject);
    },
  );

  test('a value the schema refuses is invalid_json first', async () => {
    const res = await app.http.post('/test-errors/echo').send('{"weight": 100} x');

    expect(res.status).toBe(400);
    expect(res.body).toEqual(invalidJson);
  });

  test.each(['{"name": "Squat"}}', '{"name": "Squat"} ]'])('%s is read, as Go read it', async (body) => {
    const res = await app.http.post('/test-errors/echo').send(body);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'Squat' });
  });

  // Go's scanner ends a null at the first byte after it, space or not.
  test.each(['null x', 'nullx', 'null5'])('%s is not a single JSON object', async (body) => {
    const res = await app.http.post('/test-errors/optional').send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual(singleObject);
  });
});
