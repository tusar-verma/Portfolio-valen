// Integration tests run against the test database (docker: pg-test on :5433).
// test.env overrides anything in .env so tests never touch the dev database.
import dotenv from 'dotenv'

dotenv.config({ path: 'test.env', override: true })
