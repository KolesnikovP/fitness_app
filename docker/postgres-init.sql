-- Runs once, when the data volume is first created: the server's database,
-- and the integration tests' own, so they never touch dev data. On an older
-- volume, `npm run db:create` in server/ and the server's tests create them
-- instead. (The fitness database is the image's
-- default, which only the old Go API used.)
CREATE DATABASE fitness_nest OWNER fitness;
CREATE DATABASE fitness_nest_test OWNER fitness;
