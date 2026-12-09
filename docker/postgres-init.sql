-- Runs once, when the data volume is first created. The image creates the
-- server's database, fitness (POSTGRES_DB); this adds the e2e tests' own, so
-- they never touch dev data. The tests also create it if it's missing.
CREATE DATABASE fitness_test OWNER fitness;
