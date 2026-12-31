import { inspectTableReferences } from "./check-table-ownership-isolation"
import {
  inspectDependencies,
  inspectDependencyCoverage,
  inspectDomainPlacement,
  inspectOwnerIndex,
} from "./check-domain-boundaries"
import { expect, test } from "vitest"

test("評価は台帳の公開操作を使い、従業員の実体と永続化には触れない", () => {
  const file = "talent/review/infrastructure/adapters/example.adapter.ts"
  expect(
    inspectDependencies(
      file,
      'import type { Directory } from "@/contexts/company/workforce/interface/queries/directory"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(
      file,
      'import type { Employee } from "../../workforce/domain/entities/employee"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      file,
      'export * from "@open-base/core/company/workforce/infrastructure/schema"',
    ),
  ).toHaveLength(1)
})

test("同じ分類の別業務と基盤からの逆依存を検出する", () => {
  expect(
    inspectDependencies(
      "work/task/domain/values/example.value.ts",
      'import("@/contexts/work/project/domain/project")',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      "system/identity/domain/values/example.value.ts",
      'import "@/contexts/company/personnel/application/transfer"',
    ),
  ).toHaveLength(1)
  expect(inspectDependencies("company/unknown/domain/values/example.value.ts", "")).toHaveLength(1)
})

test("共有の定義、版、雇用から上位業務への逆参照を拒否する", () => {
  for (const [from, to] of [
    ["kernel", "revision"],
    ["revision", "employment"],
    ["employment", "workforce"],
    ["workforce", "organization"],
    ["organization", "personnel"],
  ]) {
    expect(
      inspectDependencies(
        "company/" + from + "/application/example.ts",
        'import("@/contexts/company/' + to + '/interface/operations/read")',
      ),
    ).toHaveLength(1)
  }
})
test("公開操作を呼べるのはドメインの外側で、永続化実装は公開しない", () => {
  const path = "system/workflow/"
  expect(
    inspectDependencies(
      path + "domain/values/example.value.ts",
      'import "@/contexts/system/authorization/interface/operations/read"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      path + "infrastructure/adapters/example.adapter.ts",
      'import type {Port} from "@/contexts/system/authorization/interface/ports/read"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(
      path + "application/example.ts",
      'import "@/contexts/system/identity/interface/../infrastructure/schema/user"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      "database/schema/system/workflow/example.ts",
      'import "@/database/schema/system/identity/user"',
    ),
  ).toEqual([])
})

test("会社基盤内でも別の所有者のテーブルを直接変更できない", () => {
  const owners = new Map([["company_employees", "company/employment"]])
  for (const sql of [
    "UPDATE company_employees SET status = ?",
    "INSERT OR IGNORE INTO company_employees VALUES (?)",
    "DELETE FROM company_employees",
    "REPLACE INTO company_employees VALUES (?)",
  ]) {
    const source = "db.prepare(" + JSON.stringify(sql) + ")"
    expect(inspectTableReferences("example.ts", "company/personnel", source, owners)).toHaveLength(
      1,
    )
    expect(inspectTableReferences("example.ts", "company/employment", source, owners)).toEqual([])
  }
})
test("他業務に公開する文の準備処理は実行と逆依存を持たない", () => {
  const file = "database/statements/company/personnel/example.ts"
  expect(inspectDependencies(file, "db.batch([])")).toHaveLength(1)
  expect(
    inspectDependencies(file, 'import "@/contexts/company/personnel/domain/entities/action"'),
  ).toHaveLength(1)
})

test("物理スキーマへの依存は永続化の境界に限る", () => {
  for (const layer of ["domain/values", "application"]) {
    expect(
      inspectDependencies(
        "company/employment/" + layer + "/test.ts",
        'import "@/database/schema/company/employment/employment"',
      ),
    ).toHaveLength(1)
  }
  expect(
    inspectDependencies(
      "company/employment/infrastructure/adapters/test.ts",
      'import "@/database/schema/company/employment/employment"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(
      "company/employment/infrastructure/adapters/test.ts",
      'import "@/database/statements/company/revision"',
    ),
  ).toHaveLength(1)
})

test("組織の整合性検査を経由しない台帳書き込みを禁止する", () => {
  const consumer = "company/change/application/create-employments.ts"
  const repository =
    "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
  expect(
    inspectDependencies(
      consumer,
      `import type { OpenCompanyRevisionRepository } from "${repository}"`,
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(consumer, `import { OpenCompanyRevisionRepository } from "${repository}"`),
  ).toHaveLength(1)
  const source =
    'import "@/contexts/company/revision/interface/operations/open-company-revision-repository"'
  expect(
    inspectDependencies(
      "company/organization/interface/operations/open-company-revisions.ts",
      source,
    ),
  ).toEqual([])
  expect(
    inspectDependencies("company/organization/infrastructure/adapters/example.ts", source),
  ).toHaveLength(1)
})

test("新しいアダプタから直接台帳の更新文を準備できない", () => {
  for (const suffix of ["", ".ts", ".js"]) {
    expect(
      inspectDependencies(
        "company/organization/infrastructure/adapters/example.ts",
        'import "@/contexts/company/revision/interface/operations/company-resource-journal' +
          suffix +
          '"',
      ),
    ).toHaveLength(1)
  }
})

test("package名で書いた参照もcore内の別名と同じ所有境界で判定する", () => {
  const file = "talent/review/infrastructure/adapters/example.adapter.ts"
  expect(
    inspectDependencies(
      file,
      'import type { Directory } from "@open-base/core/company/workforce/interface/queries/directory"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(
      file,
      'import type { Employee } from "@open-base/core/company/workforce/domain/entities/employee"',
    ),
  ).toHaveLength(1)
  for (const layer of ["domain/values", "application"]) {
    expect(
      inspectDependencies(
        "company/employment/" + layer + "/test.ts",
        'import "@open-base/core/database/schema/company/employment/employment"',
      ),
    ).toHaveLength(1)
  }
  expect(
    inspectDependencies(
      "company/employment/infrastructure/adapters/test.ts",
      'import "@open-base/core/database/schema/company/employment/employment"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(
      "company/organization/infrastructure/adapters/example.ts",
      'import "@open-base/core/company/revision/interface/operations/company-resource-journal"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      "work/task/domain/values/example.value.ts",
      'import "@open-base/core/lib/errors"',
    ),
  ).toEqual([])
})

test("業務の値と入力を検証ライブラリ別のディレクトリに集めない", () => {
  for (const folder of ["schemas", "catalogs", "definitions", "policies"]) {
    expect(
      inspectDomainPlacement("accounting/budget/domain/" + folder + "/example.ts"),
    ).toHaveLength(1)
  }
  expect(
    inspectDomainPlacement("accounting/budget/domain/values/example.definition.ts"),
  ).toHaveLength(1)
  expect(inspectDomainPlacement("accounting/budget/domain/values/example.value.ts")).toEqual([])
  expect(inspectDomainPlacement("accounting/budget/application/commands/example.ts")).toEqual([])
})

test("lib の計算は同じ業務の保存処理にもユースケースにも依存しない", () => {
  const file = "accounting/tax/lib/example.ts"
  expect(
    inspectDependencies(file, 'import "@open-base/core/accounting/tax/lib/tax-rate.rule"'),
  ).toEqual([])
  expect(
    inspectDependencies(
      file,
      'import "@open-base/core/accounting/tax/infrastructure/repositories/example.repository"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(file, 'import "@open-base/core/accounting/tax/application/example"'),
  ).toHaveLength(1)
})

test("公開ライブラリでも所有者間の依存方向を守り、内部の補助処理は公開しない", () => {
  const company = "company/workforce/domain/values/example.value.ts"
  const shared = 'import "@open-base/core/company/kernel/domain/values/workforce-id.value"'
  expect(inspectDependencies(company, shared)).toEqual([])
  expect(inspectDependencies("system/identity/application/example.ts", shared)).toHaveLength(1)
  expect(
    inspectDependencies(company, 'import "@open-base/core/company/kernel/lib/internal"'),
  ).toHaveLength(1)
})

test("相対importと、行き先を確かめられない動的importを拒否する", () => {
  const file = "work/task/application/example.ts"
  expect(inspectDependencies(file, 'import "./other"')).toHaveLength(1)
  expect(inspectDependencies(file, "await import(path)")).toHaveLength(1)
})

test("業務のlibに置いた部品は保存処理と公開操作の実体に依存せず、公開境界の型だけを使える", () => {
  const file = "company/workforce/lib/example.ts"
  for (const source of [
    'import "@open-base/core/company/workforce/infrastructure/adapters/example.adapter"',
    'import "@open-base/core/company/workforce/interface/queries/read"',
    'import { read } from "@open-base/core/company/workforce/interface/ports/read"',
    'import "drizzle-orm"',
    'import "hono"',
  ]) {
    expect(inspectDependencies(file, source), source).toHaveLength(1)
  }
  expect(
    inspectDependencies(
      file,
      'import type { Read } from "@open-base/core/company/workforce/interface/ports/read"',
    ),
  ).toEqual([])
})

test("他の業務は、公開したCompanyの語彙だけを使える", () => {
  const file = "talent/review/application/example.ts"
  expect(
    inspectDependencies(
      file,
      'import "@open-base/core/company/kernel/domain/values/workforce-id.value"',
    ),
  ).toEqual([])
  expect(
    inspectDependencies(file, 'import "@open-base/core/company/kernel/lib/employee-text"'),
  ).toHaveLength(1)
})

test("ユースケースは、どの所有者の interface も読めない", () => {
  const file = "accounting/budget/application/example.ts"
  const read = (path: string) => `import type { Read } from "@open-base/core/${path}"`
  expect(
    inspectDependencies(file, read("accounting/journal/interface/queries/read-journal-accounts")),
  ).toHaveLength(1)
  expect(
    inspectDependencies(file, read("accounting/budget/interface/queries/read-budget-variance")),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      file,
      read("system/workflow/interface/operations/read-system-approval-evidence"),
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      "accounting/budget/infrastructure/adapters/example.adapter.ts",
      read("accounting/journal/interface/queries/read-journal-accounts"),
    ),
  ).toEqual([])
})

test("所有者一覧の廃止、重複、記載漏れを検出する", () => {
  const owners = ["example/order", "example/file"]
  expect(inspectOwnerIndex("- example。file、order。説明", owners)).toEqual([])
  expect(inspectOwnerIndex("- example。order、old、order。説明", owners)).toHaveLength(3)
})

test("型参照と他の所有者が用意した文も依存に数え、重複と未使用の許可を検出する", () => {
  const used = new Set<string>()
  const file = "company/organization/infrastructure/adapters/example.adapter.ts"
  const source = `import type { Employee } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
  import "@open-base/core/database/statements/company/profile"
  import "@open-base/core/database/statements/company/organization"`
  expect(inspectDependencies(file, source, used)).toEqual([])
  const actual = ["company/kernel", "database/statements/company/profile"]
  expect(inspectDependencyCoverage({ "company/organization": actual }, used)).toEqual([])
  expect(
    inspectDependencyCoverage(
      { "company/organization": [...actual, "company/kernel", "system/audit"] },
      used,
    ),
  ).toEqual([
    "重複した依存 company/organization → company/kernel",
    "未使用の依存 company/organization → system/audit",
  ])
})
