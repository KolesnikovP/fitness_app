---
status: partly superseded by ADR-0010 (the byte-compatible API, migrations and token TTL kept from Go)
---

# The backend is a NestJS app in TypeScript, replacing Go

We are rewriting the backend from Go to NestJS so the client and server share one language, and request and response schemas live once, as zod schemas in a shared `packages/contracts` workspace. The rewrite changes the runtime only: the HTTP API stays byte-compatible, the Postgres schema stays as the existing migrations define it, and the domain model in `CONTEXT.md` and ADRs 0002–0008 is unchanged.

We chose Kysely, a SQL-shaped query builder with types generated from the live schema, over an ORM such as Prisma or Drizzle, because those want to own the schema definition, while here the migrations do. It is the closest match to the sqlc setup it replaces.

## Consequences

- The repo becomes an npm-workspaces monorepo: `client`, `server`, `packages/contracts`.
- ADR 0001 still holds, enforced through Nest instead of Go interfaces: each Nest module owns its tables, and another module reaches that data only through an exported provider behind an injection token. A write that spans modules runs in the caller's Kysely transaction.
- The goose migrations become Kysely migrations running the same SQL, applied on startup. Databases migrated by goose are not upgraded in place; they are recreated.
- Login tokens keep the same claims, TTL, secret and bcrypt hashing, so tokens and accounts survive the switch (ADR 0002 is unchanged).
- Server code still reads time only through an injectable clock; an ESLint rule replaces `check-clock.sh`.
- The integration tests are ported, not rewritten: Jest and supertest against a real Postgres test database, nothing mocked.
- While the port is underway, `server/` merges to main a module at a time next to `backend/`, and the client keeps talking to Go. Nest uses its own `fitness_nest` and `fitness_nest_test` databases meanwhile, since goose's tables fill Go's. One final change points the client at Nest and deletes `backend/`.
