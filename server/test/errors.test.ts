import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';

import { Public } from '../src/auth/auth.guard';
import { ApiError } from '../src/platform/http/api-error';
import { ZodBody } from '../src/platform/http/zod-body';
import { startApp, type TestApp } from './support/app';

const echoSchema = z.strictObject({ name: z.string(), reps: z.number().optional() });

@Controller('test-errors')
@Public()
class ErrorsTestController {
  @Get('api-error')
  apiError(): never {
    throw new ApiError(409, 'session_in_progress', 'Finish or discard the Session in progress first.');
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
}

const invalidJson = {
  error: { code: 'invalid_json', message: 'Request body must be valid JSON.' },
};

let app: TestApp;
beforeAll(async () => {
  app = await startApp({ controllers: [ErrorsTestController] });
});
afterAll(() => app.close());

test('an unknown route is a plain-text 404, as Go served it', async () => {
  const res = await app.http.get('/no-such-route');

  expect(res.status).toBe(404);
  expect(res.headers['content-type']).toMatch(/^text\/plain/);
  expect(res.text).toBe('404 page not found\n');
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

test('any other error is a generic 500 that leaks nothing', async () => {
  const res = await app.http.get('/test-errors/crash');

  expect(res.status).toBe(500);
  expect(res.body).toEqual({ error: { code: 'internal', message: 'Something went wrong.' } });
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
