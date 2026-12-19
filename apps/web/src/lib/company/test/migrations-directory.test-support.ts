import { resolve } from "node:path"

export const COMPANY_TEST_MIGRATIONS_DIR = resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/released-migrations",
)
