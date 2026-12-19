import { test, expect } from "vitest"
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
    "client-project,customer",
    ["client_project:read", "client_project:write", "customer:read"],
    0,
    { PROJECT_CUSTOMER_CONNECTOR: connector, PROJECT_REFERENCE_DIRECTORY: directory },
  )
  const path = "operations/projects"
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
  expect((await call(path, project, undefined, "client-project")).status).toBe(403)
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
