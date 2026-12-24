import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { ReadEmploymentMovements } from "@open-base/core/company/personnel/interface/queries/read-employment-movements"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

const schema = `CREATE TABLE company_organizations (id TEXT PRIMARY KEY, revision INTEGER NOT NULL);
CREATE TABLE company_employments (id TEXT PRIMARY KEY, employee_id TEXT);
CREATE TABLE company_workforce_resource_bindings (resource_type TEXT, resource_id TEXT, organization_id TEXT);
CREATE TABLE company_resource_revisions (organization_id TEXT, resource_type TEXT, resource_id TEXT,
revision INTEGER, organization_revision INTEGER, state TEXT, effective_from TEXT, effective_to TEXT, attributes_json TEXT, corrects_revision INTEGER);
INSERT INTO company_organizations VALUES ('01900060-0000-7000-8000-027c16aed276', 3), ('01900060-0000-7000-8000-12268fccf2cc', 1);`
const query = {
  organizationId: "01900060-0000-7000-8000-027c16aed276",
  organizationRevision: 1,
  from: "2026-06-01",
  through: "2026-06-15",
}
async function fixture() {
  const database = await createLocalD1Database({ schema })
  for (const row of [
    [
      "01900060-0000-7000-8000-027c16aed276",
      "employment:one",
      1,
      1,
      "active",
      "2026-06-01",
      "2026-06-10",
    ],
    [
      "01900060-0000-7000-8000-027c16aed276",
      "employment:one",
      2,
      2,
      "active",
      "2026-06-01",
      "2026-06-20",
    ],
    [
      "01900060-0000-7000-8000-027c16aed276",
      "employment:one",
      3,
      3,
      "void",
      "2026-06-01",
      "2026-06-20",
    ],
    [
      "01900060-0000-7000-8000-12268fccf2cc",
      "employment:other",
      1,
      1,
      "active",
      "2026-06-02",
      null,
    ],
  ]) {
    await database
      .prepare(
        `INSERT INTO company_resource_revisions VALUES (?, 'employment', ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind(
        ...row,
        JSON.stringify({
          employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
          employmentType: "FULL_TIME",
          status: "ACTIVE",
        }),
      )
      .run()
  }
  return database
}

test("後続の訂正・取消があっても指定した会社版の集計を返す", async () => {
  const database = await fixture()
  const readEmploymentMovements = new ReadEmploymentMovements(createContext(database))
  expect(await readEmploymentMovements.execute(query)).toEqual({ joinCount: 1, retireCount: 1 })
  expect(await readEmploymentMovements.execute({ ...query, organizationRevision: 2 })).toEqual({
    joinCount: 1,
    retireCount: 0,
  })
  expect(await readEmploymentMovements.execute({ ...query, organizationRevision: 3 })).toEqual({
    joinCount: 0,
    retireCount: 0,
  })
})

test("別会社の履歴を混ぜず、存在しない会社と未来の版を拒否する", async () => {
  const database = await fixture()
  const readEmploymentMovements = new ReadEmploymentMovements(createContext(database))
  expect(
    await readEmploymentMovements.execute({
      ...query,
      organizationId: "01900060-0000-7000-8000-12268fccf2cc",
    }),
  ).toEqual({
    joinCount: 1,
    retireCount: 0,
  })
  expect(
    await readEmploymentMovements.execute({
      ...query,
      organizationId: "01900060-0000-7000-8000-9f96a06e569f",
    }),
  ).toBeInstanceOf(Error)
  expect(
    await readEmploymentMovements.execute({ ...query, organizationRevision: 4 }),
  ).toBeInstanceOf(Error)
  expect(
    await readEmploymentMovements.execute({ ...query, organizationRevision: -1 }),
  ).toBeInstanceOf(Error)
})

test("壊れた保存内容や読取失敗をゼロ件に読み替えない", async () => {
  const database = await fixture()
  const readEmploymentMovements = new ReadEmploymentMovements(createContext(database))
  await database
    .prepare(
      "UPDATE company_resource_revisions SET attributes_json = 'invalid' WHERE organization_id = '01900060-0000-7000-8000-027c16aed276' AND revision = 1",
    )
    .run()
  expect(await readEmploymentMovements.execute(query)).toBeInstanceOf(Error)
  await database.prepare("DROP TABLE company_resource_revisions").run()
  expect(await readEmploymentMovements.execute(query)).toBeInstanceOf(Error)
})

test("既存契約の一部でも公開履歴へ未接続なら部分集計を返さない", async () => {
  const database = await fixture()
  const readEmploymentMovements = new ReadEmploymentMovements(createContext(database))
  await database
    .prepare(
      "INSERT INTO company_employments VALUES ('employment:unconnected', '9e174baf-3240-4253-9cba-16bc3e431cca')",
    )
    .run()
  await database
    .prepare(
      "INSERT INTO company_workforce_resource_bindings VALUES ('employment', 'employment:unconnected', '01900060-0000-7000-8000-027c16aed276')",
    )
    .run()
  expect(await readEmploymentMovements.execute(query)).toEqual(
    new Error("company employment history migration is incomplete"),
  )
})

test("後の会社版で採用・再雇用を追加しても過去版の集計を再取得できる", async () => {
  const database = await createLocalD1Database({ schema })
  const readEmploymentMovements = new ReadEmploymentMovements(createContext(database))
  const originalEmployeeId = "9e174baf-3240-4253-9cba-16bc3e431cca"
  for (const [id, employeeId, organizationRevision, from, through] of [
    ["employment:original", originalEmployeeId, 1, "2026-06-01", "2026-06-05"],
    ["employment:hire", "e8761a48-d65d-4ac1-bb73-085d6b804347", 2, "2026-06-06", null],
    ["employment:rehire", originalEmployeeId, 2, "2026-06-10", null],
  ]) {
    await database
      .prepare("UPDATE company_organizations SET revision = ? WHERE id = ?")
      .bind(organizationRevision, query.organizationId)
      .run()
    await database
      .prepare("INSERT INTO company_employments VALUES (?, ?)")
      .bind(id, employeeId)
      .run()
    await database
      .prepare("INSERT INTO company_workforce_resource_bindings VALUES ('employment', ?, ?)")
      .bind(id, query.organizationId)
      .run()
    await database
      .prepare(
        "INSERT INTO company_resource_revisions VALUES (?, 'employment', ?, 1, ?, 'active', ?, ?, ?, NULL)",
      )
      .bind(
        query.organizationId,
        id,
        organizationRevision,
        from,
        through,
        JSON.stringify({ employeeId, employmentType: "FULL_TIME", status: "ACTIVE" }),
      )
      .run()
    if (organizationRevision === 1) {
      expect(await readEmploymentMovements.execute(query)).toEqual({ joinCount: 1, retireCount: 1 })
    }
  }
  expect(await readEmploymentMovements.execute(query)).toEqual({ joinCount: 1, retireCount: 1 })
  expect(await readEmploymentMovements.execute({ ...query, organizationRevision: 2 })).toEqual({
    joinCount: 3,
    retireCount: 1,
  })
})
