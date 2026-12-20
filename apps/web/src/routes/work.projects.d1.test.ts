import { test, expect } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

test("外部台帳は登録済みの接続先で確認し、停止時に新しい参照を拒否する", async () => {
  const connector = crypto.randomUUID()
  const requests: Record<string, unknown>[] = []
  let override: Record<string, unknown> = {}
  let beforeReply: () => Promise<void> = async () => {}
  const directory = {
    fetch: async (request: Request) => {
      const input: Record<string, unknown> = await request.json()
      requests.push(input)
      await beforeReply()
      return Response.json({
        ...input,
        active: true,
        allowed: true,
        record_revision: 7,
        ...override,
      })
    },
  }
  const { db, call, person } = await employedApiFixture(
    "/",
    "project,counterparty",
    ["project:read", "project:write", "counterparty:read"],
    0,
    { PROJECT_CUSTOMER_CONNECTOR: connector, PROJECT_REFERENCE_DIRECTORY: directory },
  )
  const path = "work/projects"
  const project = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Service",
    kind: "project",
    customer_id: crypto.randomUUID(),
    offering_id: null,
    owner_employee_id: person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    reason: "Start",
  }
  expect(
    (await call(path, { ...project, reference_sources: { customer: { kind: "local" } } })).status,
  ).toBe(400)
  expect((await call(path, project)).status).toBe(503)
  expect(requests).toHaveLength(0)
  await db
    .prepare(
      "INSERT INTO system_connectors(id,key,name,direction,transport,status,revision,created_at,updated_at) VALUES(?,'directory','Directory','outbound','api','active',1,0,0)",
    )
    .bind(connector)
    .run()
  expect((await call(path, project, undefined, "project")).status).toBe(403)
  expect(requests).toHaveLength(0)
  override = { allowed: false }
  expect((await call(path, project)).status).toBe(409)
  override = { account_id: crypto.randomUUID() }
  expect((await call(path, project)).status).toBe(503)
  override = {}
  const key = crypto.randomUUID()
  expect((await call(path, project, key)).status).toBe(200)
  expect(requests.at(-1)).toEqual({
    id: project.customer_id,
    kind: "customer",
    account_id: person.accountId,
    connector_id: connector,
    request_id: expect.any(String),
  })
  const change = { ...project, expected_revision: 1, customer_id: crypto.randomUUID() }
  beforeReply = async () => {
    await db
      .prepare("UPDATE system_connectors SET status='disabled',revision=2 WHERE id=?")
      .bind(connector)
      .run()
  }
  expect((await call(path, change)).status).toBe(409)
  expect((await call(path, change)).status).toBe(503)
  expect((await call(path, project, key)).status).toBe(200)
  expect((await call(path, { ...project, expected_revision: 1, status: "completed" })).status).toBe(
    200,
  )
  expect(requests).toHaveLength(4)
  const source = {
    kind: "external",
    connector_id: connector,
    connector_revision: 1,
    record_revision: 7,
  }
  const read = () => call(path + "?kind=project&id=" + project.id + "&history=true")
  expect(await (await read()).json()).toMatchObject({
    data: [
      { revision: 2, status: "completed", reference_sources: { customer: source } },
      { revision: 1, reference_sources: { customer: source } },
    ],
  })
  const metadata = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='client_project_record.records.read'",
    )
    .first<string>("metadata_json")
  expect(JSON.parse(metadata ?? "null")).toMatchObject({
    records: [
      { id: project.id, revision: 2 },
      { id: project.id, revision: 1 },
    ],
  })
  await db
    .prepare(
      "CREATE TRIGGER reject_project_audit BEFORE INSERT ON system_audit_events WHEN NEW.action='client_project_record.records.read' BEGIN SELECT raise(ABORT,'unavailable'); END",
    )
    .run()
  expect((await read()).status).toBe(503)
})

test("案件と工数は読んだ版で消せ、工数・工程が指す案件と他人の工数は消せない", async () => {
  const { subjectOf, db, fixture, call, person } = await employedApiFixture(
    "/",
    "plan,project,counterparty,organization",
    [
      "plan:read",
      "plan:write",
      "project:read",
      "project:write",
      "project:record",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
    ],
    0,
  )
  const other = fixture.people[1]!
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:member','custom','Member',0,0)",
      )
      .bind(role),
    ...["project:read", "project:record"].map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(role, key),
    ),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), other.accountId, role),
  ])
  const path = "work/projects"
  const as = (record: unknown, who = person) =>
    call(path, record, undefined, undefined, undefined, who)
  const remove = (id: string, kind: string, revision: number, who = person) =>
    call(
      `${path}/${id}?kind=${kind}&expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      who,
      undefined,
      {},
      "DELETE",
    )
  const customer = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(customer))).status).toBe(200)
  // 理由を省いた案件も保存でき、版に理由は残らない。
  const project = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name: "Website renewal",
    customer_id: customer.id,
    offering_id: null,
    owner_employee_id: person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
  }
  expect((await as(project)).status).toBe(200)
  const listed = await call(`${path}?kind=project&id=${project.id}`)
  expect(await listed.json()).toMatchObject({ data: [{ id: project.id, reason: null }] })
  const effort = (who: typeof person) => ({
    id: crypto.randomUUID(),
    kind: "effort",
    expected_revision: 0,
    project_id: project.id,
    worked_on: "2020-04-01",
    minutes: 60,
    status: "recorded",
    ...(who === person ? {} : { reason: "Work" }),
  })
  const mine = effort(person)
  const theirs = effort(other)
  expect((await as(mine)).status).toBe(200)
  expect((await as(theirs, other)).status).toBe(200)
  // 工数が指す案件は消せない。
  const referenced = await remove(project.id, "project", 1)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("client_project_referenced")
  // 工数は記録した本人だけが消せる。
  expect((await remove(theirs.id, "effort", 1)).status).toBe(404)
  expect((await remove(mine.id, "effort", 2)).status).toBe(409)
  expect((await remove(mine.id, "effort", 1)).status).toBe(200)
  expect((await remove(mine.id, "effort", 1)).status).toBe(404)
  expect((await remove(theirs.id, "effort", 1, other)).status).toBe(200)
  expect(await countAuditEvents(db, "client_project.record.deleted", mine.id)).toBe(1)
  // 工程が指す案件も消せない。
  const phase = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    project_id: project.id,
    parent_id: null,
    kind: "phase",
    name: "Design",
    description: "",
    assignee_id: null,
    starts_on: "2020-04-01",
    ends_on: "2020-04-30",
    depends_on: [],
    progress: "not_started",
    action: "register",
    reason: "Plan",
  }
  expect((await call("work/plans/phases", phase)).status).toBe(200)
  const planned = await remove(project.id, "project", 1)
  expect(planned.status).toBe(409)
  expect(await planned.text()).toContain("client_project_referenced")
  // 何にも指されていない案件は消せる。
  const spare = { ...project, id: crypto.randomUUID() }
  expect((await as(spare)).status).toBe(200)
  expect((await remove(spare.id, "project", 2)).status).toBe(409)
  expect((await remove(spare.id, "effort", 1)).status).toBe(404)
  expect((await remove(spare.id, "project", 1)).status).toBe(200)
  expect(await countAuditEvents(db, "client_project.record.deleted", spare.id)).toBe(1)
  const gone = await call(`${path}?kind=project&id=${spare.id}`)
  expect(await gone.json()).toMatchObject({ data: [] })
  // 案件の管理の権限が無い人は案件を消せない。
  expect((await remove(project.id, "project", 1, other)).status).toBe(403)
})
