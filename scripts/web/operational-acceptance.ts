import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const root = resolve(import.meta.dirname, "../..")

/** 業務を増やすときに受入条件を置き忘れず、文書で案内した試験をそのまま実行する。 */
export function operationalTests() {
  const operations = readFileSync(resolve(root, ".docs/company-operations.md"), "utf8")
  const criteria = readFileSync(resolve(root, ".docs/operational-acceptance.md"), "utf8")
  const headings = Array.from(operations.matchAll(/^### (.+)$/gm), (match) => match[1])
  const sections = criteria.split(/^### /m).slice(1)
  if (!headings.length || sections.length !== headings.length) {
    throw new Error("業務体系と受入条件の項目数が一致しません")
  }
  const files = new Set<string>()
  for (const [index, section] of sections.entries()) {
    const heading = section.split("\n", 1)[0]
    if (heading !== headings[index]) {
      throw new Error("業務体系と受入条件の見出しが一致しません " + heading)
    }
    const links = Array.from(section.matchAll(/\]\(([^)]+\.test\.ts)\)/g), (match) => match[1]!)
    if (!links.length) {
      throw new Error("受入試験がありません " + heading)
    }
    for (const link of links) {
      if (
        !/^\.\.\/(?:apps\/web\/(?:src|tests)|scripts\/web)\/[\w./$-]+\.test\.ts$/.test(link) ||
        link.slice(3).includes("..")
      ) {
        throw new Error("試験の参照先を確認してください " + link)
      }
      const file = resolve(root, ".docs", link)
      const source = readFileSync(file, "utf8")
      if (!/\b(?:test|it)(?:\.each)?\(/.test(source)) {
        throw new Error("実行対象の試験がありません " + link)
      }
      files.add(file)
    }
  }
  return { operations: headings.length, files: [...files] }
}

if (import.meta.main) {
  const { operations, files } = operationalTests()
  console.log("業務 %d 項目、試験 %d ファイルを確認します", operations, files.length)
  execFileSync("pnpm", ["exec", "vitest", "run", ...files], {
    cwd: resolve(root, "apps/web"),
    stdio: "inherit",
  })
}
