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
import { ZodValidationPipe } from '../src/common/pipes/zod-validation.pipe';
import { startApp, type TestApp } from './support/app';

const echoSchema = z.strictObject({ name: z.string(), reps: z.number().optional() });
const optionalSchema = z.strictObject({ name: z.string().optional() }).default({});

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
  echo(@Body(new ZodValidationPipe(echoSchema)) body: z.infer<typeof echoSchema>): unknown {
    return body;
  }

  @Post('optional')
  @HttpCode(200)
  optional(@Body(new ZodValidationPipe(optionalSchema)) body: z.infer<typeof optionalSchema>): unknown {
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

test('malformed JSON is invalid_json', async () => {
  const res = await app.http.post('/test-errors/echo').set('Content-Type', 'application/json').send('{"name": ');

  expect(res.status).toBe(400);
  expect(res.body).toEqual(invalidJson);
});

describe('a well-formed body the schema refuses is validation_failed, saying what is wrong', () => {
  test.each([
    ['a field of the wrong type', { name: 5 }, /name/],
    ['a missing required field', { reps: 5 }, /name/],
    ['an unknown field', { name: 'Squat', weight: 100 }, /weight/],
  ])('%s', async (_, body, names) => {
    const res = await app.http.post('/test-errors/echo').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect(res.body.error.message).toMatch(names);
  });

  test('a JSON value other than an object', async () => {
    const res = await app.http.post('/test-errors/echo').send([{ name: 'Squat' }]);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
  });

  test('no body at all', async () => {
    const res = await app.http.post('/test-errors/echo');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
  });
});

test('a route whose schema makes the body optional takes a request without one', async () => {
  const res = await app.http.post('/test-errors/optional');

  expect(res.status).toBe(200);
  expect(res.body).toEqual({});
});

test("a body under 1 MB, over the parser's default 100 kB, is read", async () => {
  const name = 'x'.repeat(512 * 1024);

  const res = await app.http.post('/test-errors/echo').send({ name });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ name });
});

test('a body over 1 MB is refused as 413 payload_too_large', async () => {
  const res = await app.http.post('/test-errors/echo').send({ name: 'x'.repeat(1024 * 1024) });

  expect(res.status).toBe(413);
  expect(res.body.error.code).toBe('payload_too_large');
});
