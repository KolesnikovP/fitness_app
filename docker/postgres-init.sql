-- Runs once, when the data volume is first created.
-- The integration tests use their own database so they never touch dev data.
CREATE DATABASE fitness_test OWNER fitness;
-- The Nest server's databases, kept apart from the Go API's while both exist
-- (docs/adr/0009-backend-is-nestjs.md). On an older volume, `npm run
-- db:create` in server/ and the server's tests create them instead.
CREATE DATABASE fitness_nest OWNER fitness;
CREATE DATABASE fitness_nest_test OWNER fitness;
