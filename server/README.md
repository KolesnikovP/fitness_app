# Server

The NestJS API backed by Postgres, which the client talks to. It replaced a Go
API (docs/adr/0009-backend-is-nestjs.md) and keeps its HTTP behaviour: see
[Behaviour kept from Go](#behaviour-kept-from-go).

## Run it

From the repo root, `npm install` once. Then, in `server/`:

```sh
npm run db:up       # start Postgres in Docker
npm run db:create   # create and migrate fitness
npm run db:reset    # delete the Docker volume and recreate both databases
npm run start:dev   # start the API on :8080, restarting on every change
npm start           # start the API once, without watching
npm run start:prod  # run the built API (npm run build first); needs JWT_SECRET
npm test            # unit specs, *.spec.ts beside their source
npm run test:e2e    # e2e tests, test/*.e2e-spec.ts, against fitness_test
npm run typecheck
npm run lint
```

## Environment

The server checks these against `src/config/env.ts` when it starts, and refuses to start if one is wrong.

| Variable            | Default                                                                  | Notes                                    |
| ------------------- | ------------------------------------------------------------------------ | ---------------------------------------- |
| `JWT_SECRET`        | none (`npm run start:dev` sets a dev value)                              | Required, at least 32 characters         |
| `DATABASE_URL`      | `postgres://fitness:fitness@localhost:5432/fitness?sslmode=disable`      |                                          |
| `PORT`              | `8080`                                                                   |                                          |
| `TOKEN_TTL_SECONDS` | `2592000` (30 days)                                                      | How long a login token lasts, in seconds |
| `TEST_DATABASE_URL` | `postgres://fitness:fitness@localhost:5432/fitness_test?sslmode=disable` | Tests only                               |

## Layout

- `src/main.ts`: entry point. `src/app.module.ts` imports every module; `src/health.controller.ts` serves `GET /healthz`.
- `src/<module>`: one Nest module per domain area (`auth`, `user`, ...). A module:
  - owns its tables (docs/adr/0001-modules-own-their-tables.md): no query reads another module's tables. ESLint enforces it through `eslint-rules/own-tables.js`, whose `OWNERS` names each table's module;
  - imports `DatabaseModule` to inject the Database: it isn't global;
  - reaches another module only through a provider that module exports, behind an injection token;
  - runs a write that spans modules in the caller's Kysely transaction, passed in;
  - imports a module that needs it back (as auth and user need each other) with `forwardRef`, and keeps the providers out of a cycle: at least one of the two exports a provider that injects nothing from the other, as user's `profile-creator.service.ts` does for auth. If each side's exported provider injected from the other, Nest would refuse to start.
- `src/config`: settings. `env.ts` is the zod schema of the environment; `config.module.ts` loads it through `@nestjs/config`. Read a setting through an injected `ConfigService<Env, true>`: `config.get('PORT', { infer: true })`.
- `src/database`: `database.module.ts`, the `DatabaseModule` and the Kysely `Database` (inject with `@InjectDatabase()`); `database.ts` to connect and migrate; `migrations/`; and `schema.ts`, the table types generated from the database.
- `src/common`: shared plumbing.
  - `clock.ts`: the `Clock`, which `common.module.ts` provides to every module. `configure-app.ts`: settings the API and the tests' app share.
  - `decorators/`: `@Public()`, `@AccountId()`, `@IdParam()`, the upload decorators `@AcceptsUpload()`, `@UploadedImage()` and `@UploadedMedia()`, and `@Immutable()`. `exceptions/`: `ApiError`, a Nest `HttpException` with a `code`. `filters/`: the filter that sends every error in the API's shape. `interceptors/`: `UploadInterceptor`, Nest's `FileInterceptor` with its errors in the API's codes, and `ImmutableInterceptor`, behind `@Immutable()`. `pipes/`: `ZodValidationPipe`, which validates a body or a query against a contracts schema.
  - `utils/`: `text.ts`, which counts characters as Postgres does and compares names as people read them (`Intl.Collator`), `stored-file.ts`, which returns a stored file as a `StreamableFile`, `uuid.ts`, which reads an id sent in a body, and `time-zone.ts`, which reads wall clocks in an IANA time zone, through Intl (UTC when the User's isn't known).
- `test/`: e2e tests (`*.e2e-spec.ts`), which run the whole app through supertest against the test database, and `test/support` for their harness. Unit specs (`*.spec.ts`) sit beside their source in `src/`.
- Request and response schemas live in `packages/contracts`, shared with the client.

## Writing a handler

- Every route needs a bearer token unless its controller or handler is `@Public()` (`src/common/decorators/public.decorator.ts`; `src/auth/auth.guard.ts` checks it). Read the caller's account ID with `@AccountId()`. The guard checks only the token: a handler that loads the account answers a missing one with `unauthorized()`.
- Take an upload with `@AcceptsUpload()` on the handler and `@UploadedImage() image: Upload<ImageType>` (a PNG, JPEG or WebP) or `@UploadedMedia() media: Upload<MediaType>` (a GIF too) on its parameter (`src/common/decorators/upload.decorator.ts`). The file is the "file" field of a multipart form, read into memory by `FileInterceptor` and checked by `ParseFilePipe`s before the handler runs, so before any lookup. No file, or a form `FileInterceptor` refuses (a malformed one, a file in another field), is `400 missing_file`; a file over 10 MB is `413 media_too_large`; a file whose bytes (`FileTypeValidator` reads its magic bytes, not its name or declared type) aren't of an allowed type, an empty one included, is `415 unsupported_media_type`. The `Upload`'s `contentType` is the type its bytes show.
- Read the query with a contracts schema: `@Query(new ZodValidationPipe(schema)) query`. Query schemas are `z.object`, so a parameter the route doesn't read is ignored; one sent twice arrives as an array, which the schema refuses as `400 validation_failed`.
- Trim text with `trim()`. Count its length for a limit with `charCount(s)`, in code points as Postgres's `length()` counts. Sort names with `compareText(a, b)`, which orders them alphabetically, accented and capital letters beside their plain ones, the same on any server locale. Sign-up checks an email with the contracts' `emailSchema` (`z.email()`), which the client checks too before sending.
- Return a stored file as `storedFile(file)` (`src/common/utils/stored-file.ts`), a `StreamableFile` with its content type and length. Mark a route whose URL changes with its file (an avatar, an Exercise's media, a Progress photo) `@Immutable()`, for `Cache-Control: private, max-age=31536000, immutable`; an error from it isn't cached.
- Read an id from the path with `@IdParam(name)`: `ParseUUIDPipe`, then lower case. Only the canonical form `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` of a version 1 to 8 UUID with the RFC variant (or the nil or max UUID), in either case, is an id; anything else is `404 not_found`, as an id that doesn't exist is, so ids stay opaque. On an upload route, a request with no file may answer `missing_file` first: Nest resolves a handler's parameters together. An id sent in a body goes through `canonicalUuid(id)`, and the service answers `undefined` with its own error.
- Validate a body with a contracts schema: `@Body(new ZodValidationPipe(schema)) body`. Nest's JSON body parser reads a body sent as `application/json`, up to 1 MB (`src/common/configure-app.ts`), before the guard and the handler run. An empty body, or one sent as anything else, is no body. Malformed JSON is `400 invalid_json`; a body over 1 MB is `413 payload_too_large`. A well-formed body the schema refuses (`null`, a string, a wrong field) or a missing one is `400 validation_failed`, with a message built from zod's issues (`name: Invalid input: expected string, received number`). Request schemas are `z.strictObject`, so an unknown field is refused. A route whose body may be left out says so in its schema with `.default({})`, as `startSessionSchema` does. Rules about values, with their own error codes, belong to the handler.
- Every error reaches the client as `{"error": {"code", "message"}}` (`src/common/filters/api-error.filter.ts`). Throw `ApiError(status, code, message)`, a Nest `HttpException` carrying its own `code`, for an error the client tells apart by its code, such as `session_in_progress`. A Nest built-in exception under 500 is sent with a code named after its status and its own message: `new NotFoundException('Routine not found.')` is `404 not_found`, `ConflictException` is `409 conflict`. A request no route takes, an unknown path or a known one asked with another method, is `404 not_found`. Anything else, a 5xx `HttpException` included, is logged and answered `500 internal` with a generic message.
- Status codes are Nest's defaults: a POST answers 201, everything else 200. A delete with nothing to send back answers `@HttpCode(HttpStatus.NO_CONTENT)`; a POST that creates nothing, such as logging in or finishing a Session, answers `@HttpCode(HttpStatus.OK)`. Say why beside each `@HttpCode`. `test/status-codes.e2e-spec.ts` pins the status of every POST and DELETE route.
- Read a time column as the `Date` the driver gives, and send it as `toISOString()`: ISO 8601 in UTC, to the millisecond. Postgres keeps microseconds; the `Date` cuts them. The contracts check every time with `z.iso.datetime()`.
- Read the time from the injected `Clock` (`src/common/clock.ts`), never `new Date()` or `Date.now()`. ESLint enforces it. Three exceptions keep Go's behaviour: login tokens use the real time (a test that pins the Clock still gets valid tokens), `updated_at` columns use the database's `now()`, and so do a Session's start and finish, and the name it is given from its start.

## Behaviour kept from Go

The API was ported from Go and answers as Go did, down to status codes, error bodies, `null`s and missing keys: the client was built against it. Errors Go didn't send as JSON are the exception: an unknown route, or a known path asked with another method, is a JSON `404 not_found` (see [Writing a handler](#writing-a-handler)). Beyond the known differences listed below, a parity check replaying every route against both found none (#123). Its code is gone from the tree, but running it still settles what Go did. `npm run go-api` builds it from the last commit that has it (a58adc6) and serves it on :8070 against a fresh `fitness_go` database; send it the same request with `curl`. When you report a difference from Go, say whether you ran Go or inferred it from the code.

### Known differences from Go

The server still differs from Go in these ways. A port doesn't fix them, and a review doesn't report them again. Tracked by #128:

- JSON responses carry `; charset=utf-8`, no trailing newline and no `\u003c`-style escaping; stored files carry `Content-Length`.
- A whole number written with a fraction or an exponent (`3.0`, `1e2`) reads as an integer; Go refused it as `invalid_json`. JSON.parse leaves no way to tell.
- A trailing slash still matches the route (`GET /exercises/` lists); Go answered a plain-text 404.

Accepted, as Go's answer was a database error:

- A query value whose %-escapes decode to invalid UTF-8 reads with U+FFFD in their place: `?q=%FF` finds nothing, where Postgres refused Go's raw bytes with a 500.

## Changing the schema

1. Add a migration, `src/database/migrations/000NN_name.ts`, and list it in `migrations/index.ts`. Migrations apply on startup.
2. Run `npm run db:create` (or start the server) to apply it, then `npm run db:codegen` to regenerate `schema.ts`, and commit both.

`00001_baseline` builds the whole schema as it stood when the earlier migrations were squashed into it (#138). A database those earlier migrations built, such as an old `fitness_nest`, `fitness` or `fitness_test`, can't be upgraded: Kysely refuses to migrate it, or the baseline fails on tables that already exist. Recreate the local databases once with `npm run db:reset`. It deletes the Docker volume, and every local database and its data with it, then starts Postgres, which creates `fitness` and `fitness_test`, and migrates `fitness`. The e2e tests migrate `fitness_test` themselves.

## Tests

Tests run the full app against the real `fitness_test` database through supertest: `startApp()` in `test/support/app.ts`, or `startApp({ now })` to pin the Clock. Nothing is mocked. They never truncate tables: each test creates its own accounts with `uniqueEmail()`, so test files run in parallel. Jest's global setup creates and migrates the test database first, and `test/support/env.ts` sets the environment the app reads (a token TTL of an hour, the test secret and database). `app.get(TOKEN)` returns a provider a module exports, to test it as its users inject it; `execSql()` (`test/support/database.ts`) sets up a state the API can't reach, such as an account deleted under a valid token.

Send a raw JSON string with `.set('Content-Type', 'application/json')`: supertest sends a bare string such as `.send('null')` as a form, and the server reads only `application/json` bodies as JSON.
