import { globSync } from "node:fs"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { domains, isPlatform } from "../../../scripts/web/ownership"

const root = resolve(import.meta.dirname, "../../..")

export function sourceFiles(pattern: string) {
  return [...globSync(pattern, { cwd: root })].sort()
}

export function sourceText(file: string) {
  return readFileSync(resolve(root, file), "utf8")
}

/** 会社か、基盤（System）の五つの境界の中のファイル。`path` は集約のフォルダからの経路。 */
export function contextSources(category: "company" | "system", path: string) {
  const names = category === "company" ? ["company"] : domains.filter((name) => isPlatform(name))
  return names.flatMap((name) => sourceFiles(`packages/core/src/contexts/${name}/*/${path}`)).sort()
}

export function productionSources(category: "company" | "system") {
  const names = category === "company" ? ["company"] : domains.filter((name) => isPlatform(name))
  return [
    ...names.flatMap((name) =>
      sourceFiles(`packages/core/src/database/statements/${name}/**/*.ts`),
    ),
    ...contextSources(category, "**/*.ts"),
    ...sourceFiles("apps/web/src/api/http/" + category + "/*.ts"),
    ...sourceFiles("apps/web/src/routes/" + category + ".*.ts"),
  ].filter((file) => !file.includes("/test/") && !/\.test(-support)?\.ts$/.test(file))
}
