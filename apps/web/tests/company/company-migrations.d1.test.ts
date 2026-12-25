import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

const identifiers = "0082_company_open_identifiers.sql"
const input = "0083_personnel_action_input.sql"
const today = "0088_company_today.sql"
const oneTime = "0090_company_one_time_records.sql"
const ledgerOnly = "0091_company_ledger_only.sql"
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

/** 指定した移行より前の全部の移行。 */
const priorTo = (target: string) =>
  readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith(".sql") && name < target)
    .sort()
    .map(read)
    .join("\n")

const organization = "ad4f6cb1-774b-43ae-950f-80e9bc67c66d"
const id = (suffix: string) => `0f0e0d0c-0b0a-4908-8706-${suffix.padStart(12, "0")}`
const account = id("a1")
const person = id("b1")
const employment = id("c1")
const ended = id("c2")
const unit = id("d1")
const employee = id("e1")
const manager = id("e2")
const operation = id("f1")
const action = id("f2")
const period = id("91")

type Row = Record<string, string | number | null>

function insert(database: D1Database, table: string, row: Row): D1PreparedStatement {
  const columns = Object.keys(row)

  return database
    .prepare(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    )
    .bind(...Object.values(row))
}

function insertHead(
  database: D1Database,
  type: string,
  resourceId: string,
  attributes: object,
  state = "active",
): D1PreparedStatement {
  return insert(database, "company_resource_heads", {
    organization_id: organization,
    resource_type: type,
    resource_id: resourceId,
    revision: 1,
    organization_revision: 1,
    state,
    effective_from: "2025-01-01",
    effective_to: null,
    attributes_json: JSON.stringify(attributes),
    updated_at: 0,
  })
}

/** 今日の会社の表へ替える前の従業員の行。 */
const employeeRow = (employeeId: string, code: string | null = null) => ({
  id: employeeId,
  official_name: "Example",
  employee_code: code,
  email: "you@example.com",
  phone: null,
  created_at: 1,
  updated_at: 2,
})

const employmentRow = (employmentId: string, employeeId: string, type: string, until: string) => ({
  id: employmentId,
  employee_id: employeeId,
  contract_name: "Example",
  employment_type: type,
  hire_date: "2024-01-01",
  status: "TERMINATED",
  termination_date: until,
  created_at: 1,
  updated_at: 2,
})

/** 作り直す表の全部と、それを指す表に入れる行。 */
function rows(database: D1Database): D1PreparedStatement[] {
  return [
    insert(database, "system_accounts", {
      id: account,
      status: "active",
      created_at: 0,
      updated_at: 0,
    }),
    insert(database, "company_employees", {
      ...employeeRow(employee, "E-1"),
      legacy_id: "employee:1",
    }),
    insert(database, "company_employees", employeeRow(manager, "E-2")),
    insert(database, "company_employee_lifecycle_revisions", {
      employee_id: employee,
      revision: 3,
      updated_at: 2,
    }),
    insert(database, "company_employments", {
      ...employmentRow(employment, employee, "FULL_TIME", "2024-12-31"),
      legacy_id: "employment:1",
      status: "ACTIVE",
      termination_date: null,
    }),
    insert(
      database,
      "company_employments",
      employmentRow(ended, employee, "PART_TIME", "2024-12-31"),
    ),
    insert(database, "company_employment_attributes", {
      id: id("c9"),
      employment_id: employment,
      key: "note",
      value: "Example",
      position: 0,
      created_at: 1,
      updated_at: 2,
    }),
    insert(database, "company_organization_units", {
      id: unit,
      legacy_id: "unit:1",
      created_at: 1,
    }),
    insert(database, "company_organization_resource_bindings", {
      organization_unit_id: unit,
      organization_id: organization,
      recorded_at: 1,
    }),
    insertHead(database, "person", person, {}),
    insertHead(database, "employee", employee, { personId: person }),
    insertHead(database, "employment", employment, { employeeId: employee }),
    insertHead(database, "account-employee-link", id("71"), { employeeId: employee }),
    insertHead(database, "reporting-relation", id("72"), { employeeId: employee }),
    insert(database, "company_workforce_resource_bindings", {
      resource_type: "employee",
      resource_id: employee,
      organization_id: organization,
      employee_id: employee,
      resource_revision: 1,
      lifecycle_revision: 3,
    }),
    insert(database, "company_account_employee_resource_bindings", {
      resource_id: id("71"),
      account_id: account,
      employee_id: employee,
      recorded_at: 1,
    }),
    insert(database, "company_assignment_resource_bindings", {
      resource_id: id("73"),
      organization_id: organization,
      employee_id: employee,
      resource_revision: 1,
      recorded_at: 1,
    }),
    insert(database, "company_responsibility_resource_bindings", {
      resource_id: id("74"),
      organization_id: organization,
      employee_id: employee,
      employment_id: employment,
      organization_unit_id: unit,
      responsibility_type: "LEAD",
      responsibility_id: "lead",
      authority_scope_id: "scope",
      resource_revision: 1,
      recorded_at: 1,
    }),
    insert(database, "company_personnel_actions", {
      id: action,
      employee_id: employee,
      kind: "initial_state",
      event_on: "2025-01-01",
      recorded_at: 1,
      source_type: "system",
      operation_id: operation,
      payload_fingerprint: "0".repeat(64),
      summary_json: "{}",
    }),
    insert(database, "company_personnel_reporting_bindings", {
      resource_id: id("72"),
      employee_id: employee,
      employment_id: employment,
      organization_unit_id: unit,
      assignment_type: "PRIMARY",
      recorded_by_action_id: action,
    }),
    insert(database, "company_organization_change_operations", {
      id: operation,
      expected_revision: 0,
      change_count: 1,
      applied_count: 1,
      resulting_revision: 1,
      status: "COMPLETED",
      recorded_at: 1,
    }),
    insert(database, "company_organization_unit_period_versions", {
      period_id: period,
      revision: 1,
      organization_unit_id: unit,
      code: "EXAMPLE",
      official_name: "Example",
      kind: "DEPARTMENT",
      starts_on: "2024-01-01",
      recorded_by_action_id: operation,
      recorded_at: 1,
    }),
    insert(database, "company_organization_assignment_period_versions", {
      period_id: period,
      revision: 1,
      employment_id: employment,
      employee_id: employee,
      organization_unit_id: unit,
      assignment_type: "PRIMARY",
      manager_employee_id: manager,
      starts_on: "2024-01-01",
      recorded_by_action_id: operation,
      recorded_at: 1,
    }),
    insert(database, "company_assignment_period_bindings", {
      period_id: period,
      resource_id: id("73"),
      period_revision: 1,
      source_revision: 1,
    }),
  ]
}

async function schemaOf(database: D1Database) {
  const read = await database
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name`,
    )
    .all<{ type: string; name: string; sql: string }>()

  return new Map(read.results.map((object) => [`${object.type} ${object.name}`, object.sql]))
}

async function rowsOf(database: D1Database) {
  const tables = [...(await schemaOf(database)).keys()].filter((key) => key.startsWith("table "))
  const contents = await database.batch(
    tables.map((key) => database.prepare(`SELECT * FROM "${key.slice("table ".length)}"`)),
  )

  return new Map(
    tables.map((key, index) => [
      key.slice("table ".length),
      (contents[index]?.results ?? []).map((row) => JSON.stringify(row)).toSorted(),
    ]),
  )
}

/** 追記専用のtriggerを、行を入れる間だけ外す。 */
async function fill(database: D1Database, statements: D1PreparedStatement[]) {
  const triggers = [...(await schemaOf(database))].filter(([key]) => key.startsWith("trigger "))
  await database.batch([
    database.prepare("PRAGMA defer_foreign_keys = ON"),
    ...triggers.map(([key]) => database.prepare(`DROP TRIGGER "${key.slice("trigger ".length)}"`)),
    ...statements,
    ...triggers.map(([, sql]) => database.prepare(sql)),
  ])
}

/** 指定した移行を当てる前の表に行を入れたDB。 */
async function filled(target: string) {
  const database = await createLocalD1Database({ schema: priorTo(target) })
  await fill(database, rows(database))

  return database
}

/** 行を入れた後に、指定した移行の手前までを当てたDB。 */
async function filledUntil(target: string) {
  const database = await filled(today)
  for (const name of readdirSync(CORE_MIGRATIONS_DIRECTORY).sort()) {
    if (name.endsWith(".sql") && name >= today && name < target) {
      await execSql(database, read(name))
    }
  }

  return database
}

const rebuilt = [
  "company_account_employee_resource_bindings",
  "company_assignment_resource_bindings",
  "company_employee_lifecycle_revisions",
  "company_employees",
  "company_employment_attributes",
  "company_employments",
  "company_organization_resource_bindings",
  "company_organization_units",
  "company_personnel_reporting_bindings",
  "company_responsibility_resource_bindings",
]

test("行のある会社の台帳へ当てても、行、索引、trigger、viewを失わない", async () => {
  const database = await filled(identifiers)
  const schema = await schemaOf(database)
  const before = await rowsOf(database)
  for (const table of rebuilt) {
    expect([table, before.get(table)?.length ?? 0]).not.toEqual([table, 0])
  }

  await execSql(database, read(identifiers))

  const after = await rowsOf(database)
  const permissions = "system_iam_role_permissions"
  expect(
    after.get(permissions)?.filter((row) => !row.includes("employee:attributes:read")),
  ).toEqual(before.get(permissions))
  expect(new Map([...after].filter(([table]) => table !== permissions))).toEqual(
    new Map([...before].filter(([table]) => table !== permissions)),
  )
  expect((await database.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])

  const migrated = await schemaOf(database)
  const added = "index company_active_person_external_account_uniq"
  const changed = [
    ...rebuilt
      .filter((table) => table !== "company_employment_attributes")
      .map((table) => `table ${table}`),
    "trigger company_workforce_resource_reference_guard",
    "trigger company_workforce_resource_void_guard",
  ]
  expect([...migrated.keys()].toSorted()).toEqual([...schema.keys(), added].toSorted())
  for (const [key, sql] of schema) {
    expect([key, migrated.get(key) !== sql]).toEqual([key, changed.includes(key)])
  }

  await expect(database.prepare("DELETE FROM company_organization_units").run()).rejects.toThrow(
    /append only/,
  )
  await expect(database.prepare("DELETE FROM company_employees").run()).rejects.toThrow(
    /FOREIGN KEY/,
  )
})

test("写せない行があれば、移行の全体を止めて元のまま残す", async () => {
  const database = await filled(identifiers)
  await database.batch([
    database.prepare("PRAGMA ignore_check_constraints = ON"),
    insert(database, "company_employees", employeeRow("has space")),
    database.prepare("PRAGMA ignore_check_constraints = OFF"),
  ])
  const schema = await schemaOf(database)
  const before = await rowsOf(database)

  await expect(execSql(database, read(identifiers))).rejects.toThrow(/CHECK constraint failed/)
  expect(await schemaOf(database)).toEqual(schema)
  expect(await rowsOf(database)).toEqual(before)
})

test("発令の内容の列を足しても、行、索引、trigger、viewを失わず、過去の発令は空のままにする", async () => {
  const database = await filled(input)
  const schema = await schemaOf(database)
  const before = await rowsOf(database)
  const actions = "company_personnel_actions"
  expect(before.get(actions)).toHaveLength(1)

  await execSql(database, read(input))

  const after = await rowsOf(database)
  const parse = (row: string): object => JSON.parse(row)
  expect(after.get(actions)?.map(parse)).toEqual(
    before.get(actions)?.map((row) => ({ ...parse(row), input: null })),
  )
  expect(new Map([...after].filter(([table]) => table !== actions))).toEqual(
    new Map([...before].filter(([table]) => table !== actions)),
  )
  expect((await database.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])

  const migrated = await schemaOf(database)
  expect([...migrated.keys()]).toEqual([...schema.keys()])
  for (const [key, sql] of schema) {
    expect([key, migrated.get(key) !== sql]).toEqual([key, key === `table ${actions}`])
  }

  const add = (actionId: string, content: string | null) =>
    insert(database, actions, {
      id: id(actionId),
      employee_id: employee,
      kind: "initial_state",
      event_on: "2025-01-01",
      recorded_at: 1,
      source_type: "system",
      operation_id: id(actionId),
      payload_fingerprint: "0".repeat(64),
      input: content,
      summary_json: "{}",
    }).run()
  await add("f3", '{"kind":"initial_state"}')
  await expect(add("f4", "not json")).rejects.toThrow(/CHECK constraint failed/)
})

test("今日の会社の表へ替えても、従業員の行、索引、trigger、viewを失わず、写した日を空にして始める", async () => {
  const database = await filled(today)
  const schema = await schemaOf(database)
  const before = await rowsOf(database)
  const employees = "company_employees"
  const organizations = "company_organizations"
  expect(before.get(employees)).toHaveLength(2)

  await execSql(database, read(today))

  const after = await rowsOf(database)
  const parse = (row: string): Row => JSON.parse(row)
  expect(after.get(employees)?.map(parse)).toEqual(
    before.get(employees)?.map((row) => {
      const { official_name: name, employee_code: code, ...kept } = parse(row)
      return {
        ...kept,
        name,
        code,
        account_id: null,
        status: "inactive",
        employment_id: null,
        removed_at: null,
      }
    }),
  )
  expect(after.get(organizations)?.map(parse)).toEqual(
    before.get(organizations)?.map((row) => ({ ...parse(row), projected_on: null })),
  )
  for (const [table, contents] of before) {
    if (table !== employees && table !== organizations) {
      expect([table, after.get(table)]).toEqual([table, contents])
    }
  }
  expect((await database.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])

  const migrated = await schemaOf(database)
  expect([...schema.keys()].filter((key) => !migrated.has(key))).toEqual([
    "index company_employees_employee_code_uniq",
  ])
})

test("一度きりの移行の記録は、台帳に同じ理由の版があり、ほかに元の記録が残っていなければ消す", async () => {
  const database = await filledUntil(oneTime)
  await insert(database, "company_employee_resource_adoptions", {
    command_id: "adoption",
    employee_id: employee,
    fingerprint: "0".repeat(64),
    actor_account_id: account,
    reason: "Connect the employee",
    expected_revision: 0,
    organization_revision: 1,
    observed_on: "2025-01-01",
    snapshot_digest: "0".repeat(64),
    source_json: "{}",
    recorded_at: 1,
  }).run()
  await expect(execSql(database, read(oneTime))).rejects.toThrow(/CHECK constraint failed/)

  await fill(database, [
    insert(database, "company_resource_revisions", {
      organization_id: organization,
      resource_type: "employee",
      resource_id: employee,
      revision: 1,
      organization_revision: 1,
      state: "active",
      effective_from: "2025-01-01",
      attributes_json: JSON.stringify({ personId: person }),
      command_id: "adoption",
      actor_account_id: account,
      reason: "Connect the employee",
      recorded_at: 1,
    }),
  ])
  await execSql(database, read(oneTime))
  expect(
    [...(await schemaOf(database)).keys()].filter((key) => /^table .*adoption/.test(key)),
  ).toEqual(["table company_assignment_resource_adoptions"])

  const missing = await filledUntil(oneTime)
  const schema = await schemaOf(missing)
  await insert(missing, "company_calendar_days", {
    id: id("ca"),
    calendar_date: "2025-01-01",
    kind: "holiday",
    created_at: "2025-01-01T00:00:00Z",
  }).run()
  await expect(execSql(missing, read(oneTime))).rejects.toThrow(/CHECK constraint failed/)
  expect(await schemaOf(missing)).toEqual(schema)
})

test("期間と結び付けの表は、同じ事実が台帳にそろっているときだけ消し、部署の操作の受付を残す", async () => {
  const database = await filledUntil(ledgerOnly)
  const schema = await schemaOf(database)
  await expect(execSql(database, read(ledgerOnly))).rejects.toThrow(/CHECK constraint failed/)
  expect(await schemaOf(database)).toEqual(schema)

  const version = (type: string, resourceId: string, commandId: string, attributes: object) =>
    insert(database, "company_resource_revisions", {
      organization_id: organization,
      resource_type: type,
      resource_id: resourceId,
      revision: 1,
      organization_revision: 1,
      state: "active",
      effective_from: "2024-01-01",
      attributes_json: JSON.stringify(attributes),
      command_id: commandId,
      actor_account_id: account,
      reason: "Example",
      recorded_at: 1,
    })
  await fill(database, [
    database.prepare("DELETE FROM company_employment_attributes"),
    database.prepare("DELETE FROM company_resource_heads WHERE resource_type = 'employment'"),
    insertHead(database, "employee", manager, { personId: person }),
    insertHead(database, "employment", employment, {
      employeeId: employee,
      employmentType: "FULL_TIME",
    }),
    insertHead(database, "employment", ended, {
      employeeId: employee,
      employmentType: "PART_TIME",
    }),
    version("organization-unit", period, `legacy-org:${operation}`, {
      organizationUnitId: unit,
      code: "EXAMPLE",
      officialName: "Example",
      kind: "DEPARTMENT",
      parentOrganizationUnitId: null,
    }),
    version("assignment", id("73"), `lifecycle:${action}:0`, {
      employeeId: employee,
      employmentId: employment,
      organizationUnitId: unit,
      assignmentType: "PRIMARY",
      positionTitle: null,
    }),
  ])
  // 上長の関係だけが足りない。
  await expect(execSql(database, read(ledgerOnly))).rejects.toThrow(/CHECK constraint failed/)

  await fill(database, [
    version("reporting-relation", id("72"), `lifecycle:${action}:0`, {
      employeeId: employee,
      organizationUnitId: unit,
      managerEmployeeId: manager,
    }),
  ])

  // 部署の操作が一つ、台帳に版を残していない。
  const requested = id("f9")
  await fill(database, [
    insert(database, "company_organization_change_operations", {
      id: requested,
      request_fingerprint: "a".repeat(64),
      expected_revision: 1,
      change_count: 1,
      resulting_revision: 2,
      recorded_at: 1,
    }),
  ])
  await expect(execSql(database, read(ledgerOnly))).rejects.toThrow(/CHECK constraint failed/)

  await fill(database, [
    version("organization-unit", id("74"), `legacy-org:${requested}`, {
      organizationUnitId: unit,
      code: "EXAMPLE",
      officialName: "Example",
      kind: "DEPARTMENT",
      parentOrganizationUnitId: null,
    }),
  ])
  await execSql(database, read(ledgerOnly))

  const after = await rowsOf(database)
  expect([...after.keys()].filter((name) => /_period_versions$|_bindings$/.test(name))).toEqual([
    "system_identity_bindings",
    "system_role_bindings",
  ])
  expect(after.get("company_organization_change_receipts")).toEqual([
    JSON.stringify({
      id: operation,
      request_fingerprint: "0".repeat(64),
      organization_unit_id: unit,
      recorded_at: 1,
    }),
    JSON.stringify({
      id: requested,
      request_fingerprint: "a".repeat(64),
      organization_unit_id: unit,
      recorded_at: 1,
    }),
  ])
  expect((await database.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
})

test("空白を含まない1から128文字のIDを受け付ける", async () => {
  const database = await createLocalD1Database()
  const employ = (employeeId: string) =>
    insert(database, "company_employees", {
      id: employeeId,
      name: "Example",
      created_at: 1,
      updated_at: 2,
    }).run()
  for (const accepted of ["e", "employee:one", "従業員-1", "x".repeat(128)]) {
    await employ(accepted)
  }
  for (const refused of ["", " ", "a b", "a\tb", "a\u3000b", "a\u00a0b", "x".repeat(129)]) {
    await expect(employ(refused)).rejects.toThrow(/CHECK constraint failed/)
  }
})

test("人物の外部アカウントは、有効なものの中で提供元、場所、識別子の組を一つに限る", async () => {
  const database = await createLocalD1Database()
  const external = { personId: person, provider: "chat", subject: "U1" }
  const add = (accountId: string, attributes: object, state?: string) =>
    insertHead(database, "person-external-account", accountId, attributes, state).run()

  await add("first", external)
  await expect(add("same", external)).rejects.toThrow(/UNIQUE/)
  await add("workspace", { ...external, workspace: "T1" })
  await expect(add("same-workspace", { ...external, workspace: "T1" })).rejects.toThrow(/UNIQUE/)
  await add("provider", { ...external, provider: "forum" })
  await add("void", external, "void")
})
