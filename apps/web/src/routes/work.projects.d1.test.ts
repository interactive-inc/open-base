import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { test, expect } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const path = "work/projects"

type Fixture = Awaited<ReturnType<typeof employedApiFixture>>

/** 案件を読み、工数を記録する権限だけを持つ、もう一人の従業員。 */
async function colleagueOf({ db, fixture }: Fixture) {
  const colleague = fixture.people[1]!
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
      .bind(crypto.randomUUID(), colleague.accountId, role),
  ])
  return colleague
}

/** 顧客を一つ登録し、その案件の最初の版を返す。`startsOn` は顧客になる日。 */
async function projectOf({ call, person, subjectOf }: Fixture, startsOn: string | null = null) {
  const customer = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: startsOn, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(customer))).status).toBe(200)
  return {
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
    work_items: [],
  }
}

const effortOf = (
  projectId: string,
  change: { work_item_id?: string; worked_on?: string } = {},
) => ({
  id: crypto.randomUUID(),
  kind: "effort",
  expected_revision: 0,
  project_id: projectId,
  work_item_id: null,
  worked_on: "2020-04-01",
  minutes: 60,
  status: "recorded",
  ...change,
})

/** 案件を管理して工数も記録する人と、工数だけを記録する同僚と、まだ保存していない案件。 */
async function staffed() {
  const fixture = await employedApiFixture(
    "/",
    "project,counterparty,organization",
    [
      "project:read",
      "project:read:all",
      "project:write",
      "project:record",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
    ],
    0,
  )
  return { ...fixture, other: await colleagueOf(fixture), project: await projectOf(fixture) }
}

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
    work_items: [],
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
  // 保存は409で断られ、入口が実行し直した時には接続先が停止している。
  expect((await call(path, change)).status).toBe(503)
  expect((await call(path, change)).status).toBe(503)
  const asked = requests.length
  expect((await call(path, project, key)).status).toBe(200)
  expect((await call(path, { ...project, expected_revision: 1, status: "completed" })).status).toBe(
    200,
  )
  expect(requests).toHaveLength(asked)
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
})

test("顧客が有効かは、UTCでなく会社の日付で確かめる", async () => {
  const fixture = await staffed()
  const project = await projectOf(fixture, "2027-04-02")
  const sendAt = async (now: string) => {
    const response = await fixture.call(
      path,
      project,
      undefined,
      undefined,
      undefined,
      undefined,
      now,
    )
    return `${response.status} ${await response.text()}`
  }
  expect(await sendAt("2027-04-01T14:59:59Z")).toMatch(/^409 .*project_customer_inactive/)
  expect(await sendAt("2027-04-01T15:00:00Z")).toMatch(/^200/)
})

test("終えた日は完了の版だけが持ち、日本では朝9時を待たずに、日付が変われば今日の日を受ける", async () => {
  const { call, project } = await staffed()
  const send = async (change: Record<string, unknown>, now = "2027-04-01T00:00:00Z") => {
    const body = { ...project, ...change }
    const response = await call(path, body, undefined, undefined, undefined, undefined, now)
    return { status: response.status, body: await response.text() }
  }
  const completed = { expected_revision: 1, status: "completed", completed_on: "2027-04-02" }
  expect(await send({ completed_on: "2027-04-01" })).toMatchObject({ status: 400 })
  expect(await send({})).toMatchObject({ status: 200 })
  const early = await send(completed, "2027-04-01T14:59:59Z")
  expect(early.status).toBe(409)
  expect(early.body).toContain("project_completed_in_future")
  expect(await send(completed, "2027-04-01T15:00:00Z")).toMatchObject({ status: 200 })
  // 省くと、商品と同じく null になる。
  expect(await send({ expected_revision: 2, status: "completed" })).toMatchObject({ status: 200 })
  const history = await call(`${path}?kind=project&id=${project.id}&history=true`)
  expect(await history.json()).toMatchObject({
    data: [
      { status: "completed", completed_on: null },
      { status: "completed", completed_on: "2027-04-02" },
      { status: "active", completed_on: null, opportunity_id: null },
    ],
  })
})

test("商談を指す案件を商談から引け、指す間は商談を消さず、取り消した商談は新しく指せない", async () => {
  const fixture = await employedApiFixture(
    "/",
    "project,counterparty,organization,opportunity",
    [
      "project:read",
      "project:write",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
    ],
    0,
  )
  const { call, db } = fixture
  const stage = await registerOpportunityStage(call)
  const opportunity = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Renewal",
    customer_id: null,
    stage_id: stage.id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  }
  const other = { ...opportunity, id: crypto.randomUUID() }
  for (const item of [opportunity, other]) {
    expect((await call("commerce/opportunities", item)).status).toBe(200)
  }
  const plain = await projectOf(fixture)
  const project = { ...plain, opportunity_id: opportunity.id }
  const send = async (
    record: Record<string, unknown>,
    options: { features?: string; as?: typeof fixture.person } = {},
  ) => {
    const response = await call(path, record, undefined, options.features, undefined, options.as)
    return `${response.status} ${await response.text()}`
  }

  // 商談を読めない人と、商談の機能が無い配備には、記録があるかを答えない。
  const clerk = fixture.fixture.people[1]!
  await grantPermissions(db, clerk.accountId, ["project:write", "counterparty:read"])
  for (const id of [opportunity.id, crypto.randomUUID()]) {
    for (const options of [{ as: clerk }, { features: "project,counterparty,organization" }]) {
      expect(await send({ ...plain, opportunity_id: id }, options)).toMatch(
        /^403 .*opportunity_reference_forbidden/,
      )
    }
  }
  expect(await send({ ...plain, opportunity_id: crypto.randomUUID() })).toMatch(
    /^409 .*project_opportunity_unavailable/,
  )
  expect(await send(project)).toMatch(/^200/)
  expect(await send({ ...plain, id: crypto.randomUUID() })).toMatch(/^200/)
  const found = await call(`${path}?kind=project&opportunity_id=${opportunity.id}`)
  expect(await found.json()).toMatchObject({
    data: [{ id: project.id, opportunity_id: opportunity.id }],
  })
  expect((await call(`${path}?kind=effort&opportunity_id=${opportunity.id}`)).status).toBe(400)

  // 指し続ける案件は、商談を読めない人も、商談を取り消した後も直せる。
  const cancel = { expected_revision: 1, status: "cancelled", reason: "Duplicate" }
  for (const item of [opportunity, other]) {
    expect((await call("commerce/opportunities", { ...item, ...cancel })).status).toBe(200)
  }
  expect(await send({ ...project, expected_revision: 1, name: "Renamed" }, { as: clerk })).toMatch(
    /^200/,
  )
  const moved = { ...project, expected_revision: 2, opportunity_id: other.id }
  expect(await send(moved)).toMatch(/^409 .*project_opportunity_cancelled/)
  expect(await send({ ...plain, expected_revision: 2 })).toMatch(/^200/)

  // 外した後も、前の版が指す商談は消さない。
  const remove = (id: string) => deleteRecord(call, `commerce/opportunities/${id}`, 2)
  expect(await remove(opportunity.id)).toMatchObject({
    status: 409,
    error: "opportunity_referenced",
  })
  expect(await remove(other.id)).toMatchObject({ status: 200 })
})

test("案件と工数は読んだ版で消せ、工数・工程が指す案件は消せない", async () => {
  const fixture = await employedApiFixture(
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
  const { db, call, person } = fixture
  const other = await colleagueOf(fixture)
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
  // 理由を省いた案件も保存でき、版に理由は残らない。
  const project = await projectOf(fixture)
  expect((await as(project)).status).toBe(200)
  const listed = await call(`${path}?kind=project&id=${project.id}`)
  expect(await listed.json()).toMatchObject({ data: [{ id: project.id, reason: null }] })
  const mine = effortOf(project.id)
  const theirs = { ...effortOf(project.id), reason: "Work" }
  expect((await as(mine)).status).toBe(200)
  expect((await as(theirs, other)).status).toBe(200)
  // 工数が指す案件は消せない。
  const referenced = await remove(project.id, "project", 1)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("client_project_referenced")
  // 工数は記録した本人でなくても消せる。
  expect((await remove(mine.id, "effort", 2)).status).toBe(409)
  expect((await remove(mine.id, "effort", 1)).status).toBe(200)
  expect((await remove(mine.id, "effort", 1)).status).toBe(404)
  expect((await remove(theirs.id, "effort", 1)).status).toBe(200)
  expect(await countAuditEvents(db, "client_project.record.deleted", mine.id)).toBe(0)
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
  expect(await countAuditEvents(db, "client_project.record.deleted", spare.id)).toBe(0)
  const gone = await call(`${path}?kind=project&id=${spare.id}`)
  expect(await gone.json()).toMatchObject({ data: [] })
  // 案件の管理の権限が無い人は案件を消せない。
  expect((await remove(project.id, "project", 1, other)).status).toBe(403)
})

test("工数は、記録した従業員と作業日で絞って読める", async () => {
  const { call, person, other, project } = await staffed()
  expect((await call(path, project)).status).toBe(200)
  const record = async (worked_on: string, who = person) => {
    const effort = effortOf(project.id, { worked_on })
    const saved = await call(path, effort, undefined, undefined, undefined, who)
    expect(saved.status).toBe(200)
    return effort.id
  }
  const march = await record("2020-03-31")
  const first = await record("2020-04-01")
  const last = await record("2020-04-30")
  const theirs = await record("2020-04-01", other)
  const found = async (query: string) => {
    const response = await call(`${path}?${query}`)
    const { data } = (await response.json()) as { data: { id: string }[] }
    return new Set(data.map(({ id }) => id))
  }
  const april = "kind=effort&from=2020-04-01&to=2020-04-30"
  expect(await found(april)).toEqual(new Set([first, last, theirs]))
  expect(await found(`${april}&employee_id=${person.employeeId}`)).toEqual(new Set([first, last]))
  expect(await found(`${april}&employee_id=${other.employeeId}`)).toEqual(new Set([theirs]))
  expect(await found("kind=effort&to=2020-03-31")).toEqual(new Set([march]))
  for (const query of [
    "kind=effort&from=2020-04-30&to=2020-04-01",
    "kind=project&from=2020-04-01",
    "kind=project&to=2020-04-01",
    `kind=project&employee_id=${person.employeeId}`,
  ]) {
    expect((await call(`${path}?${query}`)).status).toBe(400)
  }
})

test("案件は状態と識別子の並びで絞れ、指す取引先も識別子の並びで一度に読める", async () => {
  const { call, project } = await staffed()
  const [active, planned, cancelled] = ["active", "planned", "cancelled"].map((status) => ({
    ...project,
    id: crypto.randomUUID(),
    status,
  }))
  for (const record of [active, planned, cancelled]) {
    expect((await call(path, record)).status).toBe(200)
  }
  const found = async (at: string) => {
    const response = await call(at)
    const { data } = (await response.json()) as { data: { id: string }[] }
    return new Set(data.map(({ id }) => id))
  }
  const list = `${path}?kind=project`
  expect(await found(`${list}&status=active`)).toEqual(new Set([active!.id]))
  expect(await found(`${list}&status=active&status=planned`)).toEqual(
    new Set([active!.id, planned!.id]),
  )
  expect(await found(`${list}&ids=${active!.id}&ids=${cancelled!.id}`)).toEqual(
    new Set([active!.id, cancelled!.id]),
  )
  // 直した後の状態だけで見つかる。
  const completed = { ...active, expected_revision: 1, status: "completed" }
  expect((await call(path, completed)).status).toBe(200)
  expect(await found(`${list}&status=active`)).toEqual(new Set())
  expect(await found(`${list}&status=completed`)).toEqual(new Set([active!.id]))

  const customers = "external/counterparties"
  const others = `ids=${crypto.randomUUID()}`
  expect(await found(`${customers}?ids=${project.customer_id}&${others}`)).toEqual(
    new Set([project.customer_id]),
  )
  expect(await found(`${customers}?${others}`)).toEqual(new Set())
  for (const query of ["kind=effort&status=active", "kind=project&status=open"]) {
    expect((await call(`${path}?${query}`)).status).toBe(400)
  }
})

test("全員を読む権限の無い人は、案件は全件、工数は自分の分だけを読める", async () => {
  const { call, person, other, project } = await staffed()
  expect((await call(path, project)).status).toBe(200)
  const [managers, own] = [effortOf(project.id), effortOf(project.id)]
  expect((await call(path, managers)).status).toBe(200)
  expect((await call(path, own, undefined, undefined, undefined, other)).status).toBe(200)
  const read = async (query: string, who = other) => {
    const response = await call(`${path}?${query}`, undefined, undefined, undefined, undefined, who)
    const body = (await response.json()) as { data?: { id: string }[]; scope?: string }
    return { status: response.status, scope: body.scope, ids: body.data?.map(({ id }) => id) }
  }
  const all = await read("kind=effort", person)
  expect(all).toMatchObject({ scope: "everyone" })
  expect(new Set(all.ids)).toEqual(new Set([managers.id, own.id]))
  expect(await read("kind=project")).toEqual({ status: 200, scope: undefined, ids: [project.id] })
  const mine = { status: 200, scope: "own", ids: [own.id] }
  expect(await read("kind=effort")).toEqual(mine)
  expect(await read(`kind=effort&project_id=${project.id}`)).toEqual(mine)
  expect(await read(`kind=effort&employee_id=${other.employeeId}`)).toEqual(mine)
  for (const query of [
    `id=${managers.id}`,
    `id=${managers.id}&history=true`,
    `ids=${managers.id}`,
  ]) {
    expect(await read(`kind=effort&${query}`)).toEqual({ ...mine, ids: [] })
  }
  expect((await read(`kind=effort&employee_id=${person.employeeId}`)).status).toBe(403)
})

const workItemOf = (name: string, status = "open") => ({ id: crypto.randomUUID(), name, status })

/** 設計と実装の二つの区切りを持つ案件を保存し、記録を送って状態と本文を返す関数を添える。 */
async function divided() {
  const { call, project, ...rest } = await staffed()
  const send = async (record: object, key?: string, who = rest.person) => {
    const response = await call(path, record, key, undefined, undefined, who)
    return `${response.status} ${await response.text()}`
  }
  const read = async (query: string) => {
    const response = await call(`${path}?kind=project&id=${project.id}${query}`)
    return ((await response.json()) as { data: unknown }).data
  }
  const [design, build] = [workItemOf("Design"), workItemOf("Build")]
  const saved = { ...project, work_items: [design, build] }
  expect(await send(saved)).toMatch(/^200/)
  return { ...rest, call, send, read, project: saved, design, build }
}

test("工数は案件の開いている作業の区切りにだけ付き、区切りごとの合計が出る", async () => {
  const { send, read, other, project, design, build } = await divided()
  const another = { ...project, id: crypto.randomUUID(), work_items: [workItemOf("Design")] }
  expect(await send(another)).toMatch(/^200/)
  // 区切りを書き忘れた版と、同じ区切りを二つ持つ案件は受けない。
  expect(await send({ ...project, expected_revision: 1, work_items: undefined })).toMatch(/^400/)
  expect(await send({ ...another, id: crypto.randomUUID(), work_items: [build, build] })).toMatch(
    /^400/,
  )
  expect(await send({ ...effortOf(project.id), work_item_id: undefined })).toMatch(/^400/)

  const drafted = effortOf(project.id, { work_item_id: design.id })
  const theirs = effortOf(project.id, { work_item_id: build.id })
  expect(await send(drafted)).toMatch(/^200/)
  expect(await send(theirs, undefined, other)).toMatch(/^200/)
  expect(await send(effortOf(project.id))).toMatch(/^200/)
  for (const work_item_id of [crypto.randomUUID(), another.work_items[0]!.id]) {
    expect(await send(effortOf(project.id, { work_item_id }))).toMatch(
      /^409 .*project_work_item_unavailable/,
    )
  }
  const totals = (first: number, second: number, actual: number) => [
    {
      actual_minutes: actual,
      work_items: [
        { ...design, actual_minutes: first },
        { ...build, actual_minutes: second },
      ],
    },
  ]
  expect(await read("")).toMatchObject(totals(60, 60, 180))
  // 付け替えた分は移り、取り消した分は外れる。
  const moved = { ...drafted, expected_revision: 1, work_item_id: build.id }
  expect(await send(moved)).toMatch(/^200/)
  expect(await read("")).toMatchObject(totals(0, 120, 180))
  const voided = { ...theirs, expected_revision: 1, status: "void" }
  expect(await send(voided, undefined, other)).toMatch(/^200/)
  expect(await read("")).toMatchObject(totals(0, 60, 120))
})

test("工数の付いた作業の区切りは、閉じられるが案件から外せない", async () => {
  const { call, send, read, person, other, project, design, build } = await divided()
  const drafted = effortOf(project.id, { work_item_id: design.id })
  const misplaced = effortOf(project.id, { work_item_id: design.id })
  const theirs = { ...misplaced, expected_revision: 1, work_item_id: build.id }
  const key = crypto.randomUUID()
  expect(await send(drafted, key)).toMatch(/^200/)
  for (const version of [misplaced, theirs]) {
    expect(await send(version, undefined, other)).toMatch(/^200/)
  }

  const closed = { ...design, status: "closed" }
  const closing = { ...project, expected_revision: 1, work_items: [closed, build] }
  expect(await send(closing, undefined, other)).toMatch(/^403/)
  // 同時に直した二つは、片方だけが残る。
  const both = await Promise.all([
    send(closing),
    send({ ...closing, work_items: [closed, build, workItemOf("Test")] }),
  ])
  expect(both).toContainEqual(expect.stringMatching(/^200/))
  expect(both).toContainEqual(expect.stringMatching(/^409 .*client_project_write_conflict/))

  // 閉じた区切りには新しく付けられない。付いている工数は直せ、前の要求の再送も受ける。
  expect(await send(effortOf(project.id, { work_item_id: design.id }))).toMatch(
    /^409 .*project_work_item_unavailable/,
  )
  const moved = { ...theirs, expected_revision: 2, work_item_id: design.id }
  expect(await send(moved, undefined, other)).toMatch(/^409 .*project_work_item_unavailable/)
  expect(await send(drafted, key)).toMatch(/^200/)
  expect(await send({ ...drafted, minutes: 90 }, key)).toMatch(/^409 .*idempotency_key_reused/)
  expect(await send({ ...drafted, expected_revision: 1, minutes: 90 })).toMatch(/^200/)

  // 取り消した工数が付いた区切りも、その工数を消すまで外せない。付け替えた工数の前の版は妨げにならない。
  expect(await send({ ...drafted, expected_revision: 2, status: "void" })).toMatch(/^200/)
  const without = { ...project, expected_revision: 2, work_items: [build] }
  expect(await send(without)).toMatch(/^409 .*project_work_item_referenced/)
  const removed = await call(
    `${path}/${drafted.id}?kind=effort&expected_revision=3`,
    undefined,
    undefined,
    undefined,
    undefined,
    person,
    undefined,
    {},
    "DELETE",
  )
  expect(removed.status).toBe(200)
  expect(await send(without)).toMatch(/^200/)
  expect(await read("&history=true")).toMatchObject([
    { revision: 3, work_items: [{ ...build, actual_minutes: null }] },
    { revision: 2 },
    { revision: 1, work_items: [design, build] },
  ])
})

test("最新の案件の担当だけが、過去の版、自分の工数、検索と削除にアクセスできる", async () => {
  const { call, project, person, other, db } = await staffed()
  await grantPermissions(db, other.accountId, [
    "project:read:all",
    "project:write",
    "counterparty:read",
  ])
  const read = async (query: string, who = other) => {
    const response = await call(`${path}?${query}`, undefined, undefined, undefined, undefined, who)
    expect(response.status).toBe(200)
    return (await response.json()) as { data: { id: string }[]; next_offset: number | null }
  }
  const send = (record: unknown, who = person, key?: string) =>
    call(path, record, key, undefined, undefined, who)
  const remove = (kind: string, id: string, revision: number) =>
    call(
      `${path}/${id}?kind=${kind}&expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      other,
      undefined,
      {},
      "DELETE",
    )

  const hidden = { ...project, name: "Limited", member_employee_ids: [] }
  expect((await send({ ...hidden, member_employee_ids: [crypto.randomUUID()] })).status).toBe(409)
  expect(
    (await send({ ...hidden, member_employee_ids: [other.employeeId, other.employeeId] })).status,
  ).toBe(400)
  const key = crypto.randomUUID()
  expect((await send(hidden, person, key)).status).toBe(200)
  expect((await send(hidden, person, key)).status).toBe(200)
  expect(await read("kind=project&limit=1")).toMatchObject({ data: [], next_offset: null })
  expect((await read("kind=project", person)).data).toMatchObject([
    { id: project.id, member_employee_ids: [] },
  ])

  const assigned = { ...hidden, member_employee_ids: [other.employeeId], expected_revision: 1 }
  expect((await send(assigned, other)).status).toBe(409)
  expect((await send(assigned)).status).toBe(200)
  expect((await read(`kind=project&id=${project.id}&history=true`)).data).toHaveLength(2)
  const effort = effortOf(project.id)
  const effortKey = crypto.randomUUID()
  expect((await send(effort, other, effortKey)).status).toBe(200)
  expect(
    (await send({ ...assigned, expected_revision: 2, member_employee_ids: null }, other)).status,
  ).toBe(403)
  expect((await send({ ...project, expected_revision: 2 })).status).toBe(409)
  expect((await send({ ...hidden, expected_revision: 2 })).status).toBe(200)

  const visible = { ...project, id: crypto.randomUUID() }
  expect((await send(visible)).status).toBe(200)
  expect((await read(`kind=project&ids=${project.id}&ids=${visible.id}`)).data).toMatchObject([
    { id: visible.id },
  ])
  for (const query of [
    "kind=project&search=Limited",
    `kind=project&id=${project.id}&history=true`,
    `kind=effort&project_id=${project.id}`,
    `kind=effort&id=${effort.id}&history=true`,
  ]) {
    expect((await read(query)).data).toEqual([])
  }
  expect((await send(effort, other, effortKey)).status).toBe(409)
  expect((await send(effortOf(project.id), other)).status).toBe(409)
  expect((await send({ ...effort, expected_revision: 1, minutes: 45 }, other)).status).toBe(409)
  expect((await remove("effort", effort.id, 1)).status).toBe(404)
  expect((await remove("project", project.id, 3)).status).toBe(404)
  expect((await send({ ...hidden, expected_revision: 3, member_employee_ids: null })).status).toBe(
    200,
  )
  expect((await read("kind=effort")).data).toMatchObject([{ id: effort.id }])
})

test("責任者は現担当に引き継げる。担当に残っていても退職後は後任にできない", async () => {
  const { db, project, fixture, call, person, other } = await staffed()
  const leaving = fixture.people[2]!
  const restricted = { ...project, member_employee_ids: [leaving.employeeId, other.employeeId] }
  expect((await call(path, restricted)).status).toBe(200)
  await endEmployment(db, leaving.employeeId)
  const next = { ...project, expected_revision: 1, member_employee_ids: [] }
  expect((await call(path, { ...next, owner_employee_id: leaving.employeeId })).status).toBe(409)
  expect((await call(path, { ...next, owner_employee_id: other.employeeId })).status).toBe(200)
  const read = (who: typeof person) =>
    call(`${path}?kind=project&id=${project.id}`, undefined, undefined, undefined, undefined, who)
  expect(await (await read(person)).json()).toMatchObject({ data: [] })
  expect(await (await read(other)).json()).toMatchObject({
    data: [{ id: project.id, owner_employee_id: other.employeeId }],
  })
})

test.each([false, true])(
  "再認証した管理者は退職した責任者の限定案件だけを、内容を見ずに別の後任へ移管できる（後任の移行ID %s）",
  async (migrated) => {
    const api = await staffed()
    const { db, project, fixture, call, person } = api
    const other = migrated ? await addMigratedEmployee(api) : api.other
    const admin = fixture.people[2]!
    await grantPermissions(db, admin.accountId, ["system:admin", "project:write", "project:read"])
    await grantPermissions(db, other.accountId, ["project:write"])
    const restricted = { ...project, member_employee_ids: [person.employeeId] }
    expect((await call(path, restricted)).status).toBe(200)
    expect((await call(path, { ...project, id: crypto.randomUUID() })).status).toBe(200)
    const now = new Date(fixture.context.env.NOW ?? Date.now())
    const tokens = new Map<string, string>()
    for (const actor of [admin, other]) {
      tokens.set(
        actor.accountId,
        await seedSystemStepUpGrant({ database: db }, actor.accountId, now),
      )
    }
    const send = async (command: object, key = crypto.randomUUID(), as = admin, stepUp = true) => {
      const headers: Record<string, string> = stepUp
        ? { "x-system-step-up": tokens.get(as.accountId)! }
        : {}
      return call(`${path}/handovers`, command, key, undefined, undefined, as, undefined, headers)
    }
    const inspect = { action: "list", owner_employee_id: person.employeeId }
    const transfer = {
      ...inspect,
      action: "transfer",
      id: project.id,
      expected_revision: 1,
      successor_employee_id: other.employeeId,
      reason: "Assign new owner",
    }
    expect((await send(inspect)).status).toBe(403)
    expect((await send(transfer)).status).toBe(403)
    await endEmployment(db, person.employeeId)
    expect((await send(inspect, undefined, admin, false)).status).not.toBe(200)
    expect((await send(inspect, undefined, other)).status).toBe(403)
    const available = await send(inspect)
    expect(available.status, await available.clone().text()).toBe(200)
    expect(await available.json()).toEqual({ data: [{ id: project.id, revision: 1 }], next: null })
    expect((await send({ ...transfer, successor_employee_id: admin.employeeId })).status).toBe(403)
    expect((await send({ ...transfer, successor_employee_id: crypto.randomUUID() })).status).toBe(
      409,
    )
    const key = crypto.randomUUID()
    for (let n = 0; n < 2; n++) {
      const result = await send(transfer, key)
      expect(result.status, await result.clone().text()).toBe(200)
      expect(await result.json()).toEqual({ id: project.id, revision: 2 })
    }
    expect((await send(transfer)).status).toBe(409)
    expect(await (await send(inspect)).json()).toEqual({ data: [], next: null })
    const read = (as: typeof admin) =>
      call(
        `${path}?kind=project&id=${project.id}&history=true`,
        undefined,
        undefined,
        undefined,
        undefined,
        as,
      )
    expect(await (await read(admin)).json()).toMatchObject({ data: [] })
    expect(await (await read(other)).json()).toMatchObject({
      data: [
        {
          owner_employee_id: other.employeeId,
          member_employee_ids: [],
          handover_from_employee_id: person.employeeId,
          reason: transfer.reason,
        },
        { owner_employee_id: person.employeeId },
      ],
    })
    expect(
      (
        await db
          .prepare(
            "SELECT target_id FROM system_audit_events WHERE action = 'project.owner.transferred'",
          )
          .all()
      ).results,
    ).toEqual([{ target_id: project.id }])
  },
)

test("社員名簿の移行IDで限定案件の責任者と担当者を識別し、工数は記録した本人だけが訂正できる", async () => {
  const api = await staffed()
  const migrated = await addMigratedEmployee(api)
  const send = (record: unknown, actor = api.person) =>
    api.call(path, record, undefined, undefined, undefined, actor)
  const project = { ...api.project, member_employee_ids: [migrated.employeeId] }
  expect((await send({ ...project, id: migrated.employeeId })).status).toBe(400)
  expect((await send({ ...project, owner_employee_id: "EMP 1" })).status).toBe(400)
  expect(
    (await send({ ...project, member_employee_ids: [migrated.employeeId.toLowerCase()] })).status,
  ).toBe(409)
  expect((await send(project)).status).toBe(200)
  const effort = effortOf(project.id)
  expect((await send(effort, migrated)).status).toBe(200)
  const query = path + "?kind=effort&employee_id=" + encodeURIComponent(migrated.employeeId)
  expect(await (await api.call(query)).json()).toMatchObject({
    data: [{ id: effort.id }],
    scope: "everyone",
  })
  const correction = { ...effort, expected_revision: 1, minutes: 25 }
  expect((await send(correction)).status).toBe(409)
  expect((await send(correction, migrated)).status).toBe(200)
  expect(
    (
      await send({
        ...project,
        expected_revision: 1,
        member_employee_ids: [],
        owner_employee_id: migrated.employeeId,
      })
    ).status,
  ).toBe(200)
  expect(await (await api.call(query)).json()).toMatchObject({ data: [] })
  expect((await send(effortOf(project.id))).status).toBe(409)
  expect((await send(effortOf(project.id), migrated)).status).toBe(200)
})
