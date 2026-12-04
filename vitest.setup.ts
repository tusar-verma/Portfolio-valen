// Integration tests run against the test database (docker: pg-test on :5433).
// test.env overrides anything in .env so tests never touch the dev database.
import dotenv from 'dotenv'
import os from 'os'
import path from 'path'

dotenv.config({ path: 'test.env', override: true })

// Las subidas de los tests van a una carpeta temporal, no a ./media del repo.
process.env.MEDIA_DIR = path.join(os.tmpdir(), 'museo-test-media')
