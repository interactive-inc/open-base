import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const objectives = "goal/objectives"
const indicators = "goal/objectives/indicators"
const measurements = "goal/objectives/measurements"
const all = ["objective:read", "objective:write", "objective:record"]

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>

/** 一人目に全ての権限を、残りの人に `others` の権限を付ける。 */
async function setup(others: string[] = all, features = "objective") {
  const api = await employedApiFixture("/", features, all, 0)
  const { db, fixture, call } = api
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:member','custom','Member',0,0)",
      )
      .bind(role),
    ...others.map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(role, key),
    ),
    ...fixture.people
      .slice(1)
      .map((person) =>
        db
          .prepare(
            "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
          )
          .bind(crypto.randomUUID(), person.accountId, role),
      ),
  ])
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const as = (who: Person, path: string, record?: unknown, key?: string, enabled?: string) =>
    call(path, record, key, enabled, undefined, who as never)
  const read = async (who: Person, path: string) => {
    const response = await as(who, path)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Json[] }).data
  }
  const [owner, member, other] = fixture.people as unknown as [Person, Person, Person]
  return { ...api, unit: unit!, as, read, owner, member, other }
}

function objective(unit: string, owner: string, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    level: "company",
    title: "Promote women into management",
    description: "Action plan for the next three years",
    organization_id: unit,
    owner_id: owner,
    starts_on: "2020-04-01",
    ends_on: "2099-03-31",
    parent: null,
    visibility: { organization: false, viewer_ids: [] as string[] },
    action: "register",
    reason: "Action plan",
    ...extra,
  }
}

function indicator(objectiveId: string, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    objective_id: objectiveId,
    name: "Share of women in management",
    definition: "Women among section managers and above",
    unit: "%",
    method: "Headcount on the last day of the fiscal year",
    scale: 1,
    target: "30.0",
    action: "define",
    reason: "Action plan",
    ...extra,
  }
}

function measurement(indicatorId: string, revision: number, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    indicator_id: indicatorId,
    indicator_revision: revision,
    measured_on: "2020-04-30",
    value: "18.5",
    evidence: "Headcount report for the fiscal year",
    source: { kind: "manual" },
    action: "record",
    reason: "Fiscal year figure",
    ...extra,
  }
}

test("閲覧は既定で登録した人と責任者に限り、明示した閲覧者を外すと過去の版も見えなくなる", async () => {
  const { as, read, unit, owner, member } = await setup()
  const goal = objective(unit, owner.employeeId)
  expect(
    (await as(owner, objectives, { ...goal, organization_id: crypto.randomUUID() })).status,
  ).toBe(409)
  expect((await as(owner, objectives, { ...goal, owner_id: crypto.randomUUID() })).status).toBe(409)
  expect((await as(owner, objectives, goal)).status).toBe(200)
  expect((await read(owner, objectives)).map((row) => row.id)).toEqual([goal.id])
  expect(await read(member, objectives)).toEqual([])
  expect(await read(member, `${objectives}?id=${goal.id}&history=true`)).toEqual([])

  const shared = {
    ...goal,
    expected_revision: 1,
    action: "amend",
    visibility: { organization: false, viewer_ids: [member.employeeId] },
    reason: "Share with the board member",
  }
  expect(
    (
      await as(owner, objectives, {
        ...shared,
        visibility: { organization: false, viewer_ids: [crypto.randomUUID()] },
      })
    ).status,
  ).toBe(409)
  expect((await as(owner, objectives, shared)).status).toBe(200)
  expect(
    (await read(member, `${objectives}?id=${goal.id}&history=true`)).map((row) => row.revision),
  ).toEqual([2, 1])
  // 閲覧者は管理できない。
  expect(
    (await as(member, objectives, { ...shared, expected_revision: 2, title: "Other" })).status,
  ).toBe(409)
  expect((await as(member, indicators, indicator(goal.id))).status).toBe(409)

  const narrowed = {
    ...shared,
    expected_revision: 2,
    visibility: goal.visibility,
    reason: "Narrow",
  }
  expect((await as(owner, objectives, narrowed)).status).toBe(200)
  expect(await read(member, `${objectives}?id=${goal.id}&history=true`)).toEqual([])
  expect(await read(member, `${indicators}?objective_id=${goal.id}`)).toEqual([])
})

test("退職前に目標の責任者と閲覧者を入れ替え、後任が指標を訂正する", async () => {
  const { as, read, unit, owner, member, other } = await setup()
  const goal = objective(unit, owner.employeeId, {
    visibility: { organization: false, viewer_ids: [member.employeeId] },
  })
  const kpi = indicator(goal.id)
  expect((await as(owner, objectives, goal)).status).toBe(200)
  expect((await as(owner, indicators, kpi)).status).toBe(200)
  const path = indicators + "?id=" + kpi.id + "&history=true"
  expect(await read(member, path)).toHaveLength(1)
  expect(await read(other, path)).toEqual([])
  const change = {
    ...goal,
    action: "amend",
    owner_id: other.employeeId,
    visibility: { organization: false, viewer_ids: [] },
    expected_revision: 1,
    reason: "Handover",
  }
  expect((await as(owner, objectives, change)).status).toBe(200)
  expect(
    (
      await as(other, indicators, {
        ...kpi,
        action: "revise",
        expected_revision: 1,
        target: "26.0",
        reason: "New target",
      })
    ).status,
  ).toBe(200)
  expect(await read(member, path)).toEqual([])
  expect(await read(other, path)).toHaveLength(2)
})

test("担当の組織を範囲に含めると、その組織を主務とする人の問い合わせにも返す", async () => {
  const { db, as, unit, owner, person } = await setup()
  const closed = objective(unit, owner.employeeId)
  const open = objective(unit, owner.employeeId, {
    visibility: { organization: true, viewer_ids: [] },
  })
  for (const body of [closed, open]) {
    expect((await as(owner, objectives, body)).status).toBe(200)
  }
  const context = {
    db,
    guards: [],
    accountId: person.accountId,
    requestId: "test",
    now: new Date(),
    disclose: async () => {},
    audit: () => [],
  }
  const repository = new ObjectiveRepository(withRevisionAccess(createContext(context.db), context))
  const query = { history: false, offset: 0, limit: 50 }
  const stranger = crypto.randomUUID()
  expect(
    (await repository.list(query, { employeeId: stranger, organizationUnitId: unit })).map(
      (row) => row.id,
    ),
  ).toEqual([open.id])
  expect(
    await repository.list(query, { employeeId: stranger, organizationUnitId: crypto.randomUUID() }),
  ).toEqual([])
  expect(await repository.list(query, { employeeId: stranger, organizationUnitId: null })).toEqual(
    [],
  )
})

test("指標の定義を改定しても、前の実績値は記録した時点の定義で読める", async () => {
  const { as, read, unit, owner, member } = await setup()
  const goal = objective(unit, owner.employeeId, {
    visibility: { organization: false, viewer_ids: [member.employeeId] },
  })
  expect((await as(owner, objectives, goal)).status).toBe(200)
  const kpi = indicator(goal.id)
  expect((await as(owner, indicators, { ...kpi, target: "30" })).status).toBe(400)
  expect((await as(owner, indicators, kpi)).status).toBe(200)
  const first = measurement(kpi.id, 1)
  expect((await as(member, measurements, { ...first, value: "18.50" })).status).toBe(409)
  expect((await as(member, measurements, { ...first, measured_on: "2999-01-01" })).status).toBe(409)
  expect((await as(member, measurements, first)).status).toBe(200)

  const revised = {
    ...kpi,
    expected_revision: 1,
    action: "revise",
    definition: "Women among department managers and above",
    scale: 2,
    target: "25.00",
    reason: "Narrowed to department managers",
  }
  expect((await as(owner, indicators, revised)).status).toBe(200)
  // 改定した後は、前の版を指す記録を受け付けない。
  expect((await as(member, measurements, measurement(kpi.id, 1))).status).toBe(409)
  const second = measurement(kpi.id, 2, { measured_on: "2021-04-30", value: "12.25" })
  expect((await as(member, measurements, second)).status).toBe(200)

  const rows = await read(owner, `${measurements}?indicator_id=${kpi.id}`)
  const byId = new Map(rows.map((row) => [row.id, row]))
  expect(byId.get(first.id)).toMatchObject({
    value: "18.5",
    indicator_revision: 1,
    recorded_by: member.employeeId,
    definition: { revision: 1, scale: 1, target: "30.0", definition: kpi.definition },
  })
  expect(byId.get(second.id)).toMatchObject({
    value: "12.25",
    definition: { revision: 2, scale: 2, target: "25.00" },
  })
  expect(
    (await read(owner, `${measurements}?indicator_id=${kpi.id}&from=2021-01-01`)).map(
      (row) => row.id,
    ),
  ).toEqual([second.id])

  // 訂正は記録した時点の定義の桁数で書き、指標の版を変えない。
  const correct = {
    ...first,
    expected_revision: 1,
    action: "correct",
    value: "19.0",
    source: { kind: "import", origin: "Headcount export", retrieved_at: "2020-05-01T00:00:00Z" },
    reason: "Late joiners",
  }
  expect((await as(owner, measurements, { ...correct, value: "19.00" })).status).toBe(409)
  expect((await as(owner, measurements, { ...correct, indicator_revision: 2 })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect((await as(owner, measurements, correct, key)).status).toBe(200)
  }
  expect((await as(owner, measurements, { ...correct, reason: "Other" }, key)).status).toBe(409)
  const history = await read(owner, `${measurements}?id=${first.id}&history=true`)
  expect(history).toMatchObject([
    { revision: 2, value: "19.0", recorded_by: owner.employeeId, definition: { revision: 1 } },
    { revision: 1, value: "18.5", recorded_by: member.employeeId, definition: { revision: 1 } },
  ])
  const totals = `${measurements}?summary=true&indicator_id=${kpi.id}`
  expect(await read(owner, totals)).toMatchObject([
    { indicator_revision: 1, count: 1, sum: "19.0", average_to_target_percent: "63.33" },
    { indicator_revision: 2, count: 1, sum: "12.25", average_to_target_percent: "49.00" },
  ])
  expect(await read(member, totals + "&from=2021-01-01")).toMatchObject([{ indicator_revision: 2 }])
  expect((await as(member, totals + "&limit=1")).status).toBe(400)
  const voiding = { ...correct, expected_revision: 2, action: "void", reason: "Duplicate" }
  expect((await as(owner, measurements, voiding)).status).toBe(200)
  expect(await read(owner, totals)).toMatchObject([{ indicator_revision: 2 }])
  expect((await as(owner, measurements, { ...voiding, expected_revision: 3 })).status).toBe(409)
})

test("閉じた目標には指標も実績値も足せず、上位の目標は閲覧できる有効な版に限り循環を拒否する", async () => {
  const { as, unit, owner, member } = await setup()
  const company = objective(unit, owner.employeeId)
  expect((await as(owner, objectives, company)).status).toBe(200)
  const parent = { id: company.id, revision: 1 }
  const division = objective(unit, member.employeeId, { level: "organization", parent })
  // 一人目の目標は二人目から見えないので、上位にできない。
  expect((await as(member, objectives, division)).status).toBe(409)
  const shared = {
    ...company,
    expected_revision: 1,
    action: "amend",
    visibility: { organization: false, viewer_ids: [member.employeeId] },
  }
  expect((await as(owner, objectives, shared)).status).toBe(200)
  expect((await as(member, objectives, division)).status).toBe(409)
  const current = { ...division, parent: { id: company.id, revision: 2 } }
  expect((await as(member, objectives, current)).status).toBe(200)
  const team = objective(unit, member.employeeId, {
    level: "organization",
    parent: { id: current.id, revision: 1 },
  })
  expect((await as(member, objectives, team)).status).toBe(200)
  const cycle = {
    ...current,
    expected_revision: 1,
    action: "amend",
    parent: { id: team.id, revision: 1 },
  }
  expect((await as(member, objectives, cycle)).status).toBe(409)
  expect(
    (await as(member, objectives, { ...company, id: crypto.randomUUID(), parent })).status,
  ).toBe(400)

  const kpi = indicator(team.id)
  expect((await as(member, indicators, kpi)).status).toBe(200)
  const close = { ...team, expected_revision: 1, action: "close", reason: "Period ended" }
  expect((await as(member, objectives, { ...close, title: "Other" })).status).toBe(409)
  expect((await as(member, objectives, close)).status).toBe(200)
  expect((await as(member, measurements, measurement(kpi.id, 1))).status).toBe(409)
  expect(
    (await as(member, indicators, { ...kpi, expected_revision: 1, action: "retire" })).status,
  ).toBe(409)
  expect(
    (await as(member, objectives, { ...close, expected_revision: 2, action: "amend" })).status,
  ).toBe(409)
})

test("参照、変更、記録の権限を分け、版の更新と参照が残る記録の削除と古い指標の版への記録はデータベースが拒否する", async () => {
  const reader = await setup(["objective:read"])
  const goal = objective(reader.unit, reader.member.employeeId, {
    visibility: { organization: false, viewer_ids: [] },
  })
  expect((await reader.as(reader.member, objectives)).status).toBe(200)
  expect((await reader.as(reader.member, objectives, goal)).status).toBe(403)
  const writer = await setup(["objective:read", "objective:write"])
  const mine = objective(writer.unit, writer.member.employeeId)
  expect((await writer.as(writer.member, objectives, mine)).status).toBe(200)
  const kpi = indicator(mine.id)
  expect((await writer.as(writer.member, indicators, kpi)).status).toBe(200)
  expect((await writer.as(writer.member, measurements, measurement(kpi.id, 1))).status).toBe(403)
  const nobody = await setup(["objective:write"])
  expect((await nobody.as(nobody.member, objectives)).status).toBe(403)
  expect((await writer.as(writer.member, objectives, undefined, undefined, "none")).status).toBe(
    404,
  )

  const { db, as, unit, owner } = writer
  const company = objective(unit, owner.employeeId)
  expect((await as(owner, objectives, company)).status).toBe(200)
  const target = indicator(company.id)
  expect((await as(owner, indicators, target)).status).toBe(200)
  expect((await as(owner, measurements, measurement(target.id, 1))).status).toBe(200)
  expect(
    (
      await as(owner, indicators, {
        ...target,
        expected_revision: 1,
        action: "revise",
        target: "31.0",
      })
    ).status,
  ).toBe(200)
  for (const table of [
    "objective_revisions",
    "objective_indicator_revisions",
    "objective_measurement_revisions",
  ]) {
    await expect(db.prepare(`UPDATE ${table} SET recorded_at = 'x'`).run()).rejects.toThrow()
  }
  // 指標が残る目標と、実績値が残る指標は消せない。
  for (const table of ["objective_revisions", "objective_indicator_revisions"]) {
    await expect(db.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow(
      /catalog_revision_retained/,
    )
  }
  const row = await db
    .prepare("SELECT actor_account_id, snapshot_json FROM objective_measurement_revisions LIMIT 1")
    .first<{ actor_account_id: string; snapshot_json: string }>()
  const snapshot = JSON.parse(row!.snapshot_json) as Json
  const insert = (id: string, value: Json) =>
    db
      .prepare(
        `INSERT INTO objective_measurement_revisions
        (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
        VALUES (?, 1, ?, 'test', ?, 'now', ?)`,
      )
      .bind(id, row!.actor_account_id, crypto.randomUUID(), JSON.stringify(value))
      .run()
  const id = crypto.randomUUID()
  await expect(insert(id, { ...snapshot, id })).rejects.toThrow(/objective_indicator_revised/)
  await expect(insert(id, { ...snapshot, id, indicator_revision: 2, value: "1" })).rejects.toThrow(
    /objective_indicator_mismatch/,
  )
})

test("案件から上位の目標を参照するときは、目標の参照権限と閲覧の範囲を保存と同じバッチで確かめる", async () => {
  const { subjectOf, as, call, grant, db, unit, owner } = await setup(
    ["objective:read"],
    "objective,project,counterparty,organization",
  )
  await db.batch(
    [
      "project:read",
      "project:write",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
    ].map(grant),
  )
  const customer = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await as(owner, "external/counterparties", await subjectOf(customer))).status).toBe(200)
  const goal = objective(unit, owner.employeeId)
  expect((await as(owner, objectives, goal)).status).toBe(200)
  const project = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name: "Mentoring programme",
    customer_id: customer.id,
    offering_id: null,
    owner_employee_id: owner.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
    reason: "Start",
    objective: { id: goal.id, revision: 1 },
  }
  const missing = { ...project, objective: { id: crypto.randomUUID(), revision: 1 } }
  const absent = await as(owner, "work/projects", missing)
  expect(absent.status).toBe(409)
  expect(await absent.text()).toContain("project_objective_unavailable")
  expect(
    (await as(owner, "work/projects", project, undefined, "project,counterparty,organization"))
      .status,
  ).toBe(403)
  expect((await as(owner, "work/projects", project)).status).toBe(200)
  const closed = { ...goal, expected_revision: 1, action: "close", reason: "Done" }
  expect((await as(owner, objectives, closed)).status).toBe(200)
  // 参照を変えない案件の変更は、目標を閉じた後もできる。
  const renamed = { ...project, expected_revision: 1, name: "Mentoring" }
  expect(
    (await as(owner, "work/projects", renamed, undefined, "project,counterparty,organization"))
      .status,
  ).toBe(200)
  const other = { ...project, id: crypto.randomUUID() }
  const unavailable = await as(owner, "work/projects", other)
  expect(unavailable.status).toBe(409)
  expect(await unavailable.text()).toContain("project_objective_unavailable")
  // 案件が指す目標は、閉じた後も消せない。
  const removed = await call(
    `${objectives}/${goal.id}?expected_revision=2`,
    undefined,
    undefined,
    undefined,
    undefined,
    owner as never,
    undefined,
    {},
    "DELETE",
  )
  expect(removed.status).toBe(409)
  expect(await removed.text()).toContain("objective_referenced")
})

test("目標、指標、実績値は理由を省いて記録でき、参照が残らなければ読んだ版で消せる", async () => {
  const { as, call, read, db, unit, owner, member, other } = await setup()
  const remove = (who: Person, path: string, revision: number) =>
    call(
      `${path}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      who as never,
      undefined,
      {},
      "DELETE",
    )
  const expectRefused = async (response: Response, code: string) => {
    expect(response.status).toBe(409)
    expect(await response.text()).toContain(code)
  }
  const { reason: _goalReason, ...goal } = objective(unit, owner.employeeId, {
    visibility: { organization: false, viewer_ids: [member.employeeId] },
  })
  expect((await as(owner, objectives, goal)).status).toBe(200)
  const { reason: _childReason, ...child } = objective(unit, owner.employeeId, {
    level: "organization",
    parent: { id: goal.id, revision: 1 },
  })
  expect((await as(owner, objectives, child)).status).toBe(200)
  const { reason: _kpiReason, ...kpi } = indicator(goal.id)
  expect((await as(owner, indicators, kpi)).status).toBe(200)
  const { reason: _valueReason, ...value } = measurement(kpi.id, 1)
  expect((await as(member, measurements, value)).status).toBe(200)

  // 閲覧できない人には無い記録と返す。
  expect((await remove(other, `${objectives}/${goal.id}`, 1)).status).toBe(404)
  await expectRefused(
    await remove(owner, `${objectives}/${goal.id}`, 2),
    "objective_revision_conflict",
  )
  // 上位に置く目標、指標、実績値が残る記録は消さない。
  await expectRefused(await remove(owner, `${objectives}/${goal.id}`, 1), "objective_referenced")
  await expectRefused(
    await remove(owner, `${indicators}/${kpi.id}`, 1),
    "objective_indicator_referenced",
  )
  expect(await countAuditEvents(db, "objective.record.deleted", goal.id)).toBe(0)

  // 登録した人でなくても、閲覧できる人は消せる。再送は無い記録として返す。
  expect((await remove(other, `${measurements}/${value.id}`, 1)).status).toBe(404)
  expect((await remove(member, `${measurements}/${value.id}`, 1)).status).toBe(200)
  expect((await remove(member, `${measurements}/${value.id}`, 1)).status).toBe(404)
  expect((await remove(member, `${indicators}/${kpi.id}`, 1)).status).toBe(200)
  expect((await remove(owner, `${objectives}/${child.id}`, 1)).status).toBe(200)
  const removed = await remove(member, `${objectives}/${goal.id}`, 1)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: goal.id, deleted_revisions: 1 })
  expect(await read(owner, `${objectives}?id=${goal.id}&history=true`)).toEqual([])
  for (const [action, id] of [
    ["objective_measurement.record.deleted", value.id],
    ["objective_indicator.record.deleted", kpi.id],
    ["objective.record.deleted", child.id],
    ["objective.record.deleted", goal.id],
  ] as const) {
    expect(await countAuditEvents(db, action, id)).toBe(0)
  }
})

test("目標の変更権限が無い人は目標と指標を消せず、記録の権限が無い人は実績値を消せない", async () => {
  const { call, member } = await setup(["objective:read"])
  for (const path of [objectives, indicators, measurements]) {
    const response = await call(
      `${path}/${crypto.randomUUID()}?expected_revision=1`,
      undefined,
      undefined,
      undefined,
      undefined,
      member as never,
      undefined,
      {},
      "DELETE",
    )
    expect(response.status).toBe(403)
  }
})

test("集計に他の人の目標の実績を含めない", async () => {
  const { as, read, unit, owner, member } = await setup()
  const goal = objective(unit, owner.employeeId)
  const kpi = indicator(goal.id)
  expect((await as(owner, objectives, goal)).status).toBe(200)
  expect((await as(owner, indicators, kpi)).status).toBe(200)
  expect((await as(owner, measurements, measurement(kpi.id, 1))).status).toBe(200)
  expect(await read(member, `${measurements}?summary=true&indicator_id=${kpi.id}`)).toEqual([])
})
