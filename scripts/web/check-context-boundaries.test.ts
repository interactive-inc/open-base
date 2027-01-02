import {
  inspectContextFolder,
  inspectImports,
  inspectWebFolder,
  inspectWebSourceAlias,
} from "./check-context-boundaries"
import { checkApiCompositionRoutes } from "./check-api-composition-routes"
import { toCoreSourceSpecifier } from "./core-specifier"
import { inspectDependencies } from "./check-domain-boundaries"
import { coreRoot, domains, httpAreas, isPlatform, owners } from "./ownership"
import corePackage from "../../packages/core/package.json"
import { inspectSystemSource } from "./check-system-context-boundary"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { expect, test } from "vitest"

test("package名の参照をcoreのsrcを写した別名へそろえる", () => {
  expect(toCoreSourceSpecifier("@open-base/core/audit/audit/domain/x")).toBe(
    "@/contexts/audit/audit/domain/x",
  )
  expect(toCoreSourceSpecifier("@open-base/core/lib/d1/to-d1-statement")).toBe(
    "@/lib/d1/to-d1-statement",
  )
  expect(toCoreSourceSpecifier("@open-base/core/database/schema")).toBe("@/database/schema")
  expect(toCoreSourceSpecifier("@/lib/errors")).toBe("@/lib/errors")
  expect(toCoreSourceSpecifier("hono")).toBe("hono")
})

test("webとscriptsはwebのsrcに無い別名でcoreを参照できない", () => {
  const web = new Set(["lib/errors", "routes/system.accounts"])
  const exists = (path: string) => web.has(path)
  const source = [
    'import { a } from "@/lib/errors"',
    'import { b } from "@open-base/core/audit/audit/domain/x"',
    'import { c } from "@/contexts/audit/audit/domain/x"',
    'type D = import("@/database/schema").D',
    'await import("@/lib/d1/to-d1-statement")',
    'vi.mock("@/contexts/access/identity/application/y")',
    'vi.mock("@/routes/system.accounts")',
  ].join("\n")

  expect(
    inspectWebSourceAlias("src/example.ts", source, exists).map(({ reason }) => reason),
  ).toEqual([
    "coreはpackage名で参照してください: @/contexts/audit/audit/domain/x",
    "coreはpackage名で参照してください: @/database/schema",
    "coreはpackage名で参照してください: @/lib/d1/to-d1-statement",
    "coreはpackage名で参照してください: @/contexts/access/identity/application/y",
  ])
})

test("package名で書いた参照にもcore内の別名と同じ境界を適用する", () => {
  const journal = "company/revision/interface/operations/company-resource-journal"
  for (const specifier of ["@/contexts/" + journal, "@open-base/core/" + journal]) {
    expect(inspectImports("x.ts", `import "${specifier}"`, "company/personnel")).toContainEqual({
      file: "x.ts",
      reason: "台帳への書き込みは業務の検証を通してください: " + specifier,
    })
  }

  const internal = "company/workforce/infrastructure/repositories/employee.repository"
  for (const specifier of ["@/contexts/" + internal, "@open-base/core/" + internal]) {
    expect(
      inspectImports("x.ts", `import "${specifier}"`, "review/review").map(({ reason }) => reason),
    ).toEqual(["会社の内部実装への依存: " + specifier])
  }

  expect(inspectImports("x.ts", 'import "@open-base/core/database/schema"', "api")).toEqual([])
  for (const specifier of ["@/database/schema", "@open-base/core/database/schema"]) {
    expect(inspectImports("x.ts", `import "${specifier}"`, "work/task")).toEqual([
      { file: "x.ts", reason: "所有元の公開操作を使ってください: " + specifier },
    ])
  }
  expect(inspectImports("x.ts", 'import "@/database/schema"', "api")).toHaveLength(1)
})

test("Systemのwebはpackage名で書いても下位コンテキスト、全体schema、実行環境へ依存できない", () => {
  const reasons = (specifier: string) =>
    inspectImports("src/api/http/system/example.ts", `import "${specifier}"`, "system").map(
      ({ reason }) => reason,
    )

  expect(reasons("@open-base/core/access/identity/interface/operations/read")).toEqual([])
  expect(reasons("@open-base/core/database/schema/access/identity/user")).toEqual([])
  expect(reasons("@open-base/core/lib/errors")).toEqual([])
  for (const specifier of [
    "@open-base/core/company/workforce/interface/queries/directory",
    "@open-base/core/database/schema",
    "@open-base/core/database/schema/company/revision/today",
    "@/bindings",
    "@/api/app",
    "@/routes/company.employees",
    "./example",
  ]) {
    expect(reasons(specifier), specifier).toHaveLength(1)
  }
})

test("境界の一覧はcoreのexportsと一致する", () => {
  const areas = Object.entries(corePackage.exports)
    .filter(([, target]) => /^\.\/src\/contexts\/[a-z-]+\/\*\.ts$/.test(target))
    .map(([path]) => path.replace(/^\.\//, "").replace(/\/\*$/, ""))
  expect([...domains].toSorted()).toEqual(areas.toSorted())
})

test("境界で分ける前の経路は、今の集約を指し、今の経路を隠さない", () => {
  const previous = Object.entries(corePackage.exports).filter(
    ([path, target]) =>
      path.split("/").length > 3 && /^\.\/src\/(?:contexts|database\/\w+)\//.test(target),
  )
  expect(previous.length).toBeGreaterThan(0)
  for (const [path, target] of previous) {
    const parts = path.replace(/^\.\/(?:database\/\w+\/)?/, "").split("/")
    const moved = target.replace(/^\.\/src\/(?:contexts|database\/\w+)\//, "").split("/")
    expect(httpAreas, path).toContain(parts[0])
    expect(owners, path).not.toContain(parts.slice(0, 2).join("/"))
    expect(owners, path).toContain(moved.slice(0, 2).join("/").replace(/\.ts$/, ""))
    expect(existsSync(resolve(coreRoot, "..", target.replace(/\/\*\.ts$/, ""))), path).toBe(true)
    expect(Object.keys(corePackage.publishConfig.exports), path).toContain(path)
  }
})

test("前の経路と今の経路は同じクラスになる", async () => {
  const previous: unknown =
    await import("@open-base/core/system/identity/domain/values/account-id.value")
  const current: unknown =
    await import("@open-base/core/access/identity/domain/values/account-id.value")
  expect(previous).toEqual(current)
})

test("Systemはどの業務の分類にもpackage名で依存できない", () => {
  for (const owner of owners.filter((name) => !isPlatform(name))) {
    const source = `import "@open-base/core/${owner}/interface/queries/read"`
    expect(inspectDependencies("access/identity/application/example.ts", source)).toHaveLength(1)
    expect(inspectImports("src/api/http/system/example.ts", source, "system")).toHaveLength(1)
  }
})

test("業務の入口は他の業務の公開した照会を組み立てられるが、内部の実装と会社の入口からは使えない", () => {
  const reasons = (owner: string, module: string) =>
    inspectImports("x.ts", `import "@open-base/core/${module}"`, owner)
  const query = "delivery/project/interface/queries/is-order-allocated"
  expect(reasons("sales/order", query)).toEqual([])
  expect(reasons("company/workforce", query)).toHaveLength(1)
  expect(reasons("system", query)).toHaveLength(1)
  for (const internal of [
    "delivery/project/infrastructure/repositories/client-project.repository",
    "delivery/project/application/record-client-project",
    "delivery/project/domain/entities/client-project.entity",
  ]) {
    expect(reasons("sales/order", internal)).toHaveLength(1)
  }
})

test("API compositionはどの業務の分類も未宣言のparticipantとInfrastructure禁止で判定する", async () => {
  const projectRoot = mkdtempSync(resolve(tmpdir(), "api-composition-areas-"))
  try {
    mkdirSync(resolve(projectRoot, "src/routes"), { recursive: true })
    writeFileSync(
      resolve(projectRoot, "api-route-composition.manifest.json"),
      JSON.stringify({
        version: 2,
        groups: [
          {
            routePrefix: "inbox",
            participants: ["company", "system"],
            routes: ["inbox"],
            reason: "test",
          },
        ],
      }),
    )
    const areas = domains.filter((name) => name !== "company")
    writeFileSync(
      resolve(projectRoot, "src/routes/inbox.ts"),
      [
        ...areas.map(
          (area, index) =>
            `import { a${index} } from "@open-base/core/${area}/example/interface/queries/a"`,
        ),
        'import { b } from "@open-base/core/sales/order/infrastructure/adapters/b.adapter"',
      ].join("\n"),
    )

    expect(await checkApiCompositionRoutes(projectRoot)).toEqual([
      ...areas.map((area) => `src/routes/inbox.ts の未宣言participant importです: ${area}`),
      "src/routes/inbox.ts がContext Infrastructureを直接importしています",
    ])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test("API compositionはpackage名の参照も宣言済みparticipantとInfrastructure禁止で判定する", async () => {
  const projectRoot = mkdtempSync(resolve(tmpdir(), "api-composition-"))
  try {
    mkdirSync(resolve(projectRoot, "src/routes"), { recursive: true })
    writeFileSync(
      resolve(projectRoot, "api-route-composition.manifest.json"),
      JSON.stringify({
        version: 2,
        groups: [
          {
            routePrefix: "inbox",
            participants: ["audit", "company"],
            routes: ["inbox"],
            reason: "test",
          },
        ],
      }),
    )
    writeFileSync(
      resolve(projectRoot, "src/routes/inbox.ts"),
      [
        'import { a } from "@open-base/core/audit/audit/interface/queries/a"',
        'import { b } from "@open-base/core/knowledge/document/interface/queries/b"',
        'import { c } from "@open-base/core/company/workforce/infrastructure/adapters/c.adapter"',
        'import { d } from "@open-base/core/lib/errors"',
      ].join("\n"),
    )

    expect(await checkApiCompositionRoutes(projectRoot)).toEqual([
      "src/routes/inbox.ts の未宣言participant importです: knowledge",
      "src/routes/inbox.ts がContext Infrastructureを直接importしています",
    ])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test("Systemのpackage名による参照は製品の識別子として扱わず、ほかの文字列の識別子は検出する", () => {
  const source = 'import { a } from "@open-base/core/audit/audit/domain/x"'
  expect(
    inspectSystemSource("src/api/http/system/example.ts", source, new Set(["open-base"])),
  ).toEqual([])
  expect(
    inspectSystemSource(
      "src/api/http/system/example.ts",
      'const name = "open-base"',
      new Set(["open-base"]),
    ),
  ).toHaveLength(1)
})

test("Companyの公開済みの語彙だけをHTTP合成に許可する", () => {
  const shared = 'import "@open-base/core/company/kernel/domain/values/workforce-id.value"'
  const internal = 'import "@open-base/core/company/kernel/lib/workforce-id-private"'
  expect(inspectImports("x.ts", shared, "api")).toEqual([])
  expect(inspectImports("x.ts", internal, "api")).toHaveLength(1)
})

test("業務のフォルダは決めた階層までで、話題ごとのフォルダを作らない", () => {
  for (const path of [
    "permissions.ts",
    "domain/errors.ts",
    "domain/values/order.value.ts",
    "application/record-order.ts",
    "interface/queries/read-order.ts",
    "test/order.test-support.ts",
  ]) {
    expect(inspectContextFolder("x.ts", path)).toEqual([])
  }
  for (const path of [
    "domain/order.ts",
    "domain/values/orders/order.value.ts",
    "application/orders/record-order.ts",
    "infrastructure/lib/order-sql.ts",
    "interface/order-input.ts",
    "lib/order-rules.ts",
    "helpers/order.ts",
  ]) {
    expect(inspectContextFolder("x.ts", path)).toHaveLength(1)
  }
})

test("webの入口の部品は登録した話題の一段だけに置き、libには直下だけに置く", () => {
  for (const path of [
    "lib/errors.ts",
    "api/app.ts",
    "api/scheduled/run.ts",
    "api/http/factory.ts",
    "api/http/commerce/order-input.ts",
    "api/http/auth/verify-bearer.ts",
  ]) {
    expect(inspectWebFolder("x.ts", path)).toEqual([])
  }
  for (const path of [
    "lib/company/read.ts",
    "api/read.ts",
    "api/company/read.ts",
    "api/http/orders/read.ts",
    "api/http/commerce/orders/read.ts",
  ]) {
    expect(inspectWebFolder("x.ts", path)).toHaveLength(1)
  }
})
