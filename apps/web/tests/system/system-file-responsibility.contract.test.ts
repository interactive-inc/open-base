import { contextSources, productionSources, sourceText } from "@tests/sources"
import { expect, test } from "vitest"

test("Systemの検査は五つの境界の全てを読む", () => {
  const files = productionSources("system")
  for (const name of ["access", "approval", "attachment", "audit", "messaging"]) {
    expect(files.some((file) => file.startsWith(`packages/core/src/contexts/${name}/`))).toBe(true)
  }
})

test("Systemのroute以外のproduction fileは公開実行操作を一つだけ持つ", () => {
  const violations = productionSources("system").flatMap((file) => {
    if (
      file.endsWith(".test.ts") ||
      file.startsWith("test/") ||
      file.startsWith("apps/web/src/routes/")
    ) {
      return []
    }

    const source = sourceText(file)
    const operations =
      source.match(
        /^export (?:async )?function \w+|^export class (?!\w*Error\b)\w+|^export const \w+\s*=\s*(?:async\s*)?\(/gm,
      ) ?? []

    return operations.length > 1 ? [`${file}: ${operations.join(", ")}`] : []
  })

  expect(violations).toEqual([])
})

test("System Applicationに共有の永続化契約を置かない", () => {
  const violations = contextSources("system", "application/**/*.ts")
    .filter((file) => !file.endsWith(".test.ts"))
    .flatMap((file) => {
      const source = sourceText(file)
      const isErrorDefinition = file === "errors.ts" || file.endsWith("/errors.ts")
      return [
        ...(!isErrorDefinition &&
        /(?:^|\/)[^/]*(?:^|[.-])(?:repository|persistence|gateway|port)(?:[.-]|$)/i.test(file)
          ? [`${file}: persistence contract file in Application`]
          : []),
        ...(/export (?:type|interface|class) \w*(?:Repository|Persistence|Gateway|Port|Reader|Writer)\b/.test(
          source,
        )
          ? [`${file}: persistence contract in Application`]
          : []),
      ]
    })

  expect(violations).toEqual([])
})
