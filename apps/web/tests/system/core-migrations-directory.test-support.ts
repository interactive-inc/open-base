import { createRequire } from "node:module"
import { dirname, join } from "node:path"

/**
 * migrationの正本はcoreのpackageが持つ。workspaceでもnpmから入れた製品でも、
 * package名から解決した同じ場所を読む。
 */
export const CORE_MIGRATIONS_DIRECTORY = join(
  dirname(createRequire(import.meta.url).resolve("@open-base/core/package.json")),
  "migrations",
)
