import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"
import { IsCounterpartyReferencedByProjects } from "@open-base/core/delivery/project/interface/queries/is-counterparty-referenced-by-projects"
import { IsOpportunityReferencedByProjects } from "@open-base/core/delivery/project/interface/queries/is-opportunity-referenced-by-projects"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

const accountId = crypto.randomUUID()
const [member, colleague] = [crypto.randomUUID(), crypto.randomUUID()]
const page = { history: false, offset: 0, limit: 50 }

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()

const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

/** 作業の区切りを持つ前に保存した版の形。 */
const projectOf = () => ({
  id: crypto.randomUUID(),
  kind: "project",
  name: "Website renewal",
  customer_id: crypto.randomUUID(),
  owner_employee_id: member,
  description: "",
  status: "active",
  starts_on: null,
  due_on: null,
  planned_minutes: 600,
  remaining_minutes: 60,
})

const effortOf = (projectId: string, workedOn = "2027-04-01") => ({
  id: crypto.randomUUID(),
  kind: "effort",
  project_id: projectId,
  worked_on: workedOn,
  minutes: 60,
  status: "recorded",
})

/** 従業員の二人を置いたDB。`issued` には準備した文、`rowsRead` には一覧が読んだ行の数が順に並ぶ。 */
async function setup(schema?: string) {
  const db = await createLocalD1Database({ schema })
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${accountId}','active',0,0,0);
    INSERT INTO company_employees(id,name,created_at,updated_at) VALUES ('${member}','Member',0,0), ('${colleague}','Member',0,0);`,
  )
  const issued: string[] = []
  const rowsRead: number[] = []
  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: async <T>(statements: D1PreparedStatement[]) => {
        const results = await db.batch<T>(statements)
        rowsRead.push(results[0]!.meta.rows_read)
        return results
      },
    }),
    {
      guards: [],
      accountId,
      employeeId: member,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )
  /** 記録の一つの版を、保存した形のまま入れる文。 */
  const insert = (
    record: ReturnType<typeof projectOf | typeof effortOf> &
      Readonly<{ opportunity_id?: string | null }>,
    revision = 1,
    employee = member,
  ) => {
    const append = db
      .prepare(
        "INSERT INTO project_revisions(record_id,revision,actor_account_id,idempotency_key,recorded_at,request_id,snapshot_json) VALUES (?,?,?,?,'2027-01-01T00:00:00.000Z','request',?)",
      )
      .bind(
        record.id,
        revision,
        accountId,
        crypto.randomUUID(),
        JSON.stringify({ ...record, expected_revision: revision - 1 }),
      )
    const create = db
      .prepare("INSERT INTO project_records(id,kind,employee_id) VALUES (?,?,?)")
      .bind(record.id, record.kind, employee)
    return revision === 1 ? [create, append] : [append]
  }
  /** 最後に準備した文の、実行計画の段。 */
  const lastPlan = async () => {
    const query = issued.at(-1)!
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    return plan.results.map((step) => step.detail)
  }
  return { db, rowsRead, context, insert, lastPlan }
}

test("検索の索引は案件と工数の入ったDBに当たり、前の版を残し、絞る一覧は全ての版を読まずに引く", async () => {
  const migration = names.find((name) => name.endsWith("_project_search_indexes.sql"))!
  const { db, context, insert, lastPlan } = await setup(
    names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  )
  const project = projectOf()
  const moved = projectOf()
  const mine = effortOf(project.id, "2027-03-31")
  const theirs = effortOf(project.id)
  await db.batch([
    ...insert(project),
    ...insert(moved),
    ...insert({ ...moved, customer_id: project.customer_id }, 2),
    ...insert(mine),
    ...insert(theirs, 1, colleague),
    ...insert({ ...theirs, worked_on: "2027-04-02" }, 2),
  ])
  await execSql(db, sqlOf(migration))

  const repository = new ClientProjectRepository(context)
  const found = async (query: Partial<Parameters<typeof repository.list>[0]>) =>
    new Set((await repository.list({ kind: "effort", ...page, ...query })).map(({ id }) => id))

  expect(await found({ kind: "project", customer_id: project.customer_id })).toEqual(
    new Set([project.id, moved.id]),
  )
  const byCustomer = "INDEX project_revisions_by_customer (customer_id=?)"
  expect(await lastPlan()).toContain(`SEARCH v USING ${byCustomer}`)
  expect(await found({ kind: "project", customer_id: moved.customer_id })).toEqual(new Set())
  // 前の版だけが指す取引先も、案件が残る間は消せない。
  const isReferenced = new IsCounterpartyReferencedByProjects(context)
  expect(await isReferenced.execute({ counterpartyId: moved.customer_id })).toBe(true)
  expect(await isReferenced.execute({ counterpartyId: crypto.randomUUID() })).toBe(false)
  expect(await lastPlan()).toContain(`SEARCH project_revisions USING ${byCustomer}`)

  expect(await found({ project_id: project.id })).toEqual(new Set([mine.id, theirs.id]))
  expect(await lastPlan()).toContain(
    "SEARCH v USING INDEX project_revisions_by_project (project_id=?)",
  )
  const byEmployee =
    "SEARCH r USING COVERING INDEX project_records_by_employee (employee_id=? AND kind=?)"
  expect(await found({ employee_id: colleague })).toEqual(new Set([theirs.id]))
  expect(await lastPlan()).toContain(byEmployee)
  expect(await found({ employee_id: member, from: "2027-04-01" })).toEqual(new Set())
  expect(await lastPlan()).toContain(byEmployee)

  // 日を直した工数は、直した後の日だけで見つかる。
  expect(await found({ from: "2027-04-01", to: "2027-04-01" })).toEqual(new Set())
  expect(await found({ from: "2027-03-31", to: "2027-04-02" })).toEqual(
    new Set([mine.id, theirs.id]),
  )
  expect(await lastPlan()).toContain(
    "SEARCH v USING INDEX project_effort_day (<expr>>? AND <expr><?)",
  )

  const history = await repository.list({ kind: "project", ...page, id: moved.id, history: true })
  expect(history).toMatchObject([
    { revision: 2, customer_id: project.customer_id, actual_minutes: null, work_items: [] },
    { revision: 1, customer_id: moved.customer_id, actual_minutes: null, work_items: [] },
  ])
  expect(await repository.list({ kind: "effort", ...page, id: mine.id })).toMatchObject([
    { revision: 1, worked_on: "2027-03-31", work_item_id: null },
  ])
  expect(await repository.hasEffortOn(project.id, [crypto.randomUUID()])).toBe(false)
  expect(await lastPlan()).toContain(
    "SEARCH history USING INDEX project_revisions_by_project (project_id=?)",
  )
})

test("商談の索引は案件の入ったDBに当たり、前の版を商談と終えた日の無い案件として読み、商談から案件を索引で引く", async () => {
  const migration = names.find((name) => name.endsWith("_project_opportunity.sql"))!
  const { db, context, insert, lastPlan } = await setup(
    names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  )
  const former = { ...projectOf(), status: "completed" }
  await db.batch([...insert(former), ...insert(effortOf(former.id))])
  const rows = async () =>
    (await db.prepare("SELECT * FROM project_revisions ORDER BY rowid").all()).results
  const before = await rows()
  await execSql(db, sqlOf(migration))
  expect(before).toHaveLength(2)
  expect(await rows()).toEqual(before)

  const opportunityId = crypto.randomUUID()
  const [linked, cleared] = [projectOf(), projectOf()]
  await db.batch([
    ...insert({ ...linked, opportunity_id: opportunityId }),
    ...insert({ ...cleared, opportunity_id: opportunityId }),
    ...insert({ ...cleared, opportunity_id: null }, 2),
  ])
  const repository = new ClientProjectRepository(context)
  expect(await repository.list({ kind: "project", ...page, id: former.id })).toMatchObject([
    { status: "completed", opportunity_id: null, completed_on: null },
  ])
  expect(
    await repository.list({ kind: "project", ...page, opportunity_id: opportunityId }),
  ).toMatchObject([{ id: linked.id, revision: 1, opportunity_id: opportunityId }])
  expect(await lastPlan()).toContain("SEARCH v USING INDEX project_opportunity (<expr>=?)")
  const isReferenced = new IsOpportunityReferencedByProjects(context)
  expect(await isReferenced.execute({ opportunityId })).toBe(true)
  expect(await lastPlan()).toContain(
    "SEARCH project_revisions USING INDEX project_opportunity (<expr>=?)",
  )
  expect(await isReferenced.execute({ opportunityId: crypto.randomUUID() })).toBe(false)
})

test("状態の索引は案件の入ったDBに当たり、案件を状態の索引で引き、前から案件を読めたロールは全員の工数も読める", async () => {
  const migration = names.find((name) => name.endsWith("_project_status_and_effort_readers.sql"))!
  const { db, context, insert, lastPlan } = await setup(
    names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  )
  const [active, closed] = [projectOf(), projectOf()]
  await db.batch([
    ...insert(active),
    ...insert(closed),
    ...insert({ ...closed, status: "completed" }, 2),
    ...insert(effortOf(active.id)),
  ])
  const role = async (key: string, permission: string) => {
    const id = crypto.randomUUID()
    await db.batch([
      db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,?,'custom','Role',0,0)",
        )
        .bind(id, key),
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(id, permission),
    ])
    return id
  }
  const reader = await role("custom:reader", "project:read")
  const recorder = await role("custom:recorder", "project:record")
  await execSql(db, sqlOf(migration))

  const repository = new ClientProjectRepository(context)
  const found = await repository.list({ kind: "project", ...page, statuses: ["active", "planned"] })
  expect(found.map(({ id }) => id)).toEqual([active.id])
  expect(await lastPlan()).toContain("SEARCH v USING INDEX project_status (<expr>=?)")

  const permissionsOf = async (id: string) =>
    (
      await db
        .prepare(
          "SELECT permission_key FROM system_iam_role_permissions WHERE role_id=? ORDER BY permission_key",
        )
        .bind(id)
        .all<{ permission_key: string }>()
    ).results.map((row) => row.permission_key)
  expect(await permissionsOf(reader)).toEqual(["project:read", "project:read:all"])
  expect(await permissionsOf(recorder)).toEqual(["project:record"])
})

test("受注を取り消した後は割当のある案件を再開も完了もできず、取消の版は残せる", async () => {
  const migration = "0142_order_references.sql"
  const { db, insert } = await setup(
    names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  )
  const orderId = crypto.randomUUID()
  const order = (revision: number, status: string) =>
    db
      .prepare(
        "INSERT INTO order_catalog_revisions(record_id,revision,actor_account_id,idempotency_key,recorded_at,request_id,snapshot_json) VALUES (?,?,?,?,'2027-01-01T00:00:00.000Z','request',?)",
      )
      .bind(
        orderId,
        revision,
        accountId,
        crypto.randomUUID(),
        JSON.stringify({ id: orderId, expected_revision: revision - 1, status }),
      )
  const project = {
    ...projectOf(),
    allocation: { order_id: orderId, line_number: 1, quantity: 1 },
  }
  // 以前の競合で、取り消した受注に割当が残った状態から移行する。
  await db.batch([order(1, "confirmed"), ...insert(project), order(2, "cancelled")])
  await execSql(db, sqlOf(migration))

  const version = (revision: number, status: string) =>
    db.batch(insert({ ...project, status }, revision))
  await expect(version(2, "active")).rejects.toThrow("order_reference_invalid")
  await version(2, "cancelled")
  for (const status of ["planned", "active", "completed"]) {
    await expect(version(3, status)).rejects.toThrow("order_reference_invalid")
  }
  await version(3, "cancelled")
  const saved = await db
    .prepare("SELECT revision FROM project_current WHERE id = ?")
    .bind(project.id)
    .first("revision")
  expect(saved).toBe(3)
})

test("どの索引で引いても、一覧は識別子の順にページを進む", async () => {
  const { db, context, insert } = await setup()
  const project = projectOf()
  const efforts = Array.from({ length: 20 }, () => effortOf(project.id))
  await db.batch([project, ...efforts].flatMap((record) => insert(record)))

  const repository = new ClientProjectRepository(context)
  const ids = efforts.map(({ id }) => id).sort()
  for (const query of [
    {},
    { project_id: project.id },
    { employee_id: member },
    { from: "2027-04-01" },
  ]) {
    const pages = [0, 10].map((offset) =>
      repository.list({ kind: "effort", ...page, ...query, limit: 10, offset }),
    )
    expect((await Promise.all(pages)).flat().map(({ id }) => id)).toEqual(ids)
  }
})

test("後ろのページを読んでも、飛ばした案件の工数は読まない", async () => {
  const { db, rowsRead, context, insert } = await setup()
  const projects = Array.from({ length: 10 }, () => projectOf())
  const efforts = projects.flatMap((project) =>
    Array.from({ length: 50 }, () => effortOf(project.id)),
  )
  await db.batch([...projects, ...efforts].flatMap((record) => insert(record)))

  const repository = new ClientProjectRepository(context)
  const read = async (offset: number) => {
    const listed = await repository.list({ kind: "project", ...page, limit: 1, offset })
    expect(listed).toMatchObject([{ actual_minutes: 3000, forecast_minutes: 3060 }])
    return rowsRead.at(-1)!
  }
  expect((await read(9)) - (await read(0))).toBeLessThan(50)
})

test("従業員の付いていない利用者の処理は、公開の案件を読み、担当を限った案件を無いものとして扱う", async () => {
  const { db, context, insert } = await setup()
  const open = projectOf()
  const limited = { ...projectOf(), member_employee_ids: [colleague] }
  await db.batch([...insert(open), ...insert(limited)])
  const system = withRevisionAccess(context, {
    ...context.var.revisions.access,
    employeeId: undefined,
  })
  const repository = new ClientProjectRepository(system)

  expect(await repository.latest(open.id)).toMatchObject({ id: open.id })
  expect(await repository.latest(limited.id)).toBeNull()
})
