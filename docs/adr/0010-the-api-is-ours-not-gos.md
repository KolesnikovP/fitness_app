# The API is our own design, not a copy of Go's

ADR 0009 kept the HTTP API byte-compatible with the Go backend while it was being replaced. Now that Go is gone, the server is a canonical Nest project: a Nest developer reading `server/` should not be able to tell it was ported, and no code exists only because Go behaved that way. A Go behaviour that is good API design anyway, such as refusing unknown fields, stays, but it is written the Nest way and doesn't mention Go. We can do this cheaply because nothing is deployed: the client in this repo is the API's only consumer, so the API changes with no versioning or compatibility window, and the server, the client and `packages/contracts` change together in the same PR.

This supersedes ADR 0009's promises of a byte-compatible API, migrations that run Go's SQL unchanged, and a token TTL kept from Go. 0009's other decisions (NestJS, Kysely over an ORM, the workspaces monorepo, shared zod contracts) stand.

## Consequences

- The migrations are squashed into one baseline, and the databases are renamed from `fitness_nest` and `fitness_nest_test` to `fitness` and `fitness_test`. Local databases are recreated once.
- `TOKEN_TTL` (a Go duration such as `720h`) becomes `TOKEN_TTL_SECONDS`, validated with the other environment variables.
- Every error, Nest's own included, is sent as `{"error": {"code", "message"}}`, the one shape the client reads; an unknown route is a JSON `404 not_found`.
- Times on the wire are ISO 8601 UTC with milliseconds, not Go's microsecond, server-zone RFC 3339.
- Bodies are parsed by Nest's standard parser and validated against the shared zod contracts by a pipe: malformed JSON is `invalid_json`, a body the schema refuses is `validation_failed`. Unknown fields are still refused.
- Ids, uploads, query parameters and status codes use Nest's standard tools and defaults (`ParseUUIDPipe`, `FileInterceptor`, `@Query()`, `201` for a create, `204` for an empty delete). A malformed id is `404`, like an unknown one.
- A Profile's time zone must be an IANA name; with none known the server uses UTC, never its own zone. Emails are checked by the shared contract's `z.email()`, and names sort as people read them (`Intl.Collator`), not by their UTF-8 bytes.
- Tests stay integration tests against real Postgres, named and organised as a Nest project's are; tests that only pinned Go's quirks are deleted with them.
