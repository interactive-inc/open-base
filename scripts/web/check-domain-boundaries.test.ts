import { inspectTableReferences } from "./check-table-ownership-isolation"
import { inspectDependencies } from "./check-domain-boundaries"
import { expect, test } from "vitest"

test("評価は台帳の公開操作を使い、従業員の実体と永続化には触れない", () => {
  const file = "talent/review/application/example.ts"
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
      "work/task/domain/example.ts",
      'import("@/contexts/work/project/domain/project")',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      "system/identity/domain/example.ts",
      'import "@/contexts/company/personnel/application/transfer"',
    ),
  ).toHaveLength(1)
  expect(inspectDependencies("company/unknown/domain/example.ts", "")).toHaveLength(1)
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
      path + "domain/example.ts",
      'import "@/contexts/system/authorization/interface/operations/read"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies(
      path + "application/example.ts",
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
  const owners = new Map([["company_employments", "company/employment"]])
  for (const sql of [
    "UPDATE company_employments SET status = ?",
    "INSERT OR IGNORE INTO company_employments VALUES (?)",
    "DELETE FROM company_employments",
    "REPLACE INTO company_employments VALUES (?)",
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
  for (const layer of ["domain", "application"]) {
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
      'import "@/database/statements/company/revision/journal-changes"',
    ),
  ).toHaveLength(1)
})

test("組織の整合性検査を経由しない台帳書き込みを禁止する", () => {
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
        'import "@/contexts/company/revision/interface/operations/open-company-resource-journal' +
          suffix +
          '"',
      ),
    ).toHaveLength(1)
  }
})

test("package名で書いた参照もcore内の別名と同じ所有境界で判定する", () => {
  const file = "talent/review/application/example.ts"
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
  for (const layer of ["domain", "application"]) {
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
      'import "@open-base/core/company/revision/interface/operations/open-company-resource-journal"',
    ),
  ).toHaveLength(1)
  expect(
    inspectDependencies("work/task/domain/example.ts", 'import "@open-base/core/lib/errors"'),
  ).toEqual([])
})
