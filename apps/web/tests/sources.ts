import { globSync } from "node:fs"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const root = resolve(import.meta.dirname, "../../..")

export function sourceFiles(pattern: string) {
  return [...globSync(pattern, { cwd: root })].sort()
}

export function sourceText(file: string) {
  return readFileSync(resolve(root, file), "utf8")
}

export function productionSources(category: "company" | "system") {
  return [
    ...sourceFiles("packages/core/src/database/statements/" + category + "/**/*.ts"),
    ...sourceFiles("packages/core/src/contexts/" + category + "/*/**/*.ts"),
    ...sourceFiles("apps/web/src/api/http/" + category + "/*.ts"),
    ...sourceFiles("apps/web/src/routes/" + category + ".*.ts"),
  ].filter((file) => !file.includes("/test/") && !/\.test(-support)?\.ts$/.test(file))
}
