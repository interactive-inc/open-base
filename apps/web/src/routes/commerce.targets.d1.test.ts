import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const targets = "commerce/targets"
const snapshots = "commerce/targets/snapshots"
const sales = [
  "opportunity:read",
  "opportunity:write",
  "opportunity:stage",
  "counterparty:read",
  "counterparty:write",
  "organization:read",
]
const all = ["target:read", "target:write", ...sales]
const features = "target,opportunity,counterparty,organization"

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>

const shift = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00.000Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

/** 一人目に全ての権限を、残りの人に `others` の権限を付ける。期間は今日を含む。 */
async function setup(others: string[] = all) {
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
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(
    new Date(fixture.context.env.NOW ?? ""),
  )
  const period = { starts_on: shift(today, -30), ends_on: shift(today, 60) }
  const as = (who: Person, path: string, record?: unknown, key?: string, enabled?: string) =>
    call(path, record, key, enabled, undefined, who as never)
  const read = async (who: Person, path: string) => {
    const response = await as(who, path)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Json[] }).data
  }
  const [owner, member, other] = fixture.people as unknown as [Person, Person, Person]
  return { ...api, unit: unit!, today, period, as, read, owner, member, other }
}

function target(
  period: Readonly<{ starts_on: string; ends_on: string }>,
  owner: string,
  extra: Json = {},
) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "Orders this term",
    scope: { kind: "company" },
    ...period,
    amount_yen: 1000000,
    owner_id: owner,
    objective: null,
    visibility: { viewer_ids: [] as string[] },
    action: "register",
    reason: "Sales plan",
    ...extra,
  }
}

test("目標は既定で登録した人、責任者、担当者の本人だけが読み、変更は登録した人と責任者に限る", async () => {
  const { as, read, unit, period, owner, member, other } = await setup()
  const goal = target(period, owner.employeeId)
  expect((await as(owner, targets, { ...goal, owner_id: crypto.randomUUID() })).status).toBe(409)
  expect(
    (
      await as(owner, targets, {
        ...goal,
        scope: { kind: "organization", organization_id: crypto.randomUUID() },
      })
    ).status,
  ).toBe(409)
  expect((await as(owner, targets, goal)).status).toBe(200)
  expect((await read(owner, targets)).map((row) => row.id)).toEqual([goal.id])
  expect(await read(member, `${targets}?id=${goal.id}&history=true`)).toEqual([])
  // 会社目標の機能が無ければ、会社目標と結び付けられない。
  expect(
    (
      await as(owner, targets, {
        ...goal,
        id: crypto.randomUUID(),
        objective: { id: crypto.randomUUID(), revision: 1 },
      })
    ).status,
  ).toBe(403)
  // 同じ対象と期間の有効な目標は一つだけ。
  expect((await as(owner, targets, { ...goal, id: crypto.randomUUID() })).status).toBe(409)

  const personal = target(period, owner.employeeId, {
    scope: { kind: "employee", employee_id: member.employeeId },
    amount_yen: 300000,
  })
  expect((await as(owner, targets, personal)).status).toBe(200)
  expect((await read(member, targets)).map((row) => row.id)).toEqual([personal.id])
  expect(
    (await read(owner, `${targets}?scope=employee&employee_id=${member.employeeId}`)).map(
      (row) => row.id,
    ),
  ).toEqual([personal.id])
  const unitTarget = target(period, owner.employeeId, {
    scope: { kind: "organization", organization_id: unit },
  })
  expect((await as(owner, targets, unitTarget)).status).toBe(200)

  const shared = {
    ...goal,
    expected_revision: 1,
    action: "amend",
    amount_yen: 1200000,
    visibility: { viewer_ids: [other.employeeId] },
    reason: "Share with the sales lead",
  }
  // 担当者の本人も閲覧者も管理できない。
  expect((await as(member, targets, shared)).status).toBe(409)
  expect((await as(owner, targets, { ...shared, ends_on: shift(period.ends_on, 1) })).status).toBe(
    409,
  )
  const key = crypto.randomUUID()
  expect((await as(owner, targets, shared, key)).status).toBe(200)
  expect(await (await as(owner, targets, shared, key)).json()).toEqual({ id: goal.id, revision: 2 })
  expect((await as(owner, targets, { ...shared, amount_yen: 1 }, key)).status).toBe(409)
  expect(
    (await read(other, `${targets}?id=${goal.id}&history=true`)).map((row) => row.revision),
  ).toEqual([2, 1])
  expect((await as(other, targets, { ...shared, expected_revision: 2 })).status).toBe(409)

  const cancel = { ...shared, expected_revision: 2, action: "cancel", reason: "Replaced" }
  expect((await as(owner, targets, { ...cancel, amount_yen: 5 })).status).toBe(409)
  expect((await as(owner, targets, cancel)).status).toBe(200)
  expect((await as(owner, targets, { ...shared, expected_revision: 3 })).status).toBe(409)
  // 取り消した後は同じ対象と期間の目標を登録できる。
  expect((await as(owner, targets, { ...goal, id: crypto.randomUUID() })).status).toBe(200)
})

test("会社目標は、記録する人が閲覧できる有効な版だけを結び付け、取消では確かめない", async () => {
  const { as, grant, unit, period, owner, member } = await setup([...all, "objective:read"])
  const enabled = `${features},objective`
  await grant("objective:read").run()
  await grant("objective:write").run()
  const objective = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    level: "company",
    title: "Grow orders",
    description: "Company plan",
    organization_id: unit,
    owner_id: owner.employeeId,
    starts_on: "2020-04-01",
    ends_on: "2099-03-31",
    parent: null,
    visibility: { organization: false, viewer_ids: [] },
    action: "register",
    reason: "Company plan",
  }
  expect((await as(owner, "goal/objectives", objective, undefined, enabled)).status).toBe(200)
  const goal = target(period, owner.employeeId, { objective: { id: objective.id, revision: 1 } })
  const record = async (who: Person, body: Json) => {
    const response = await as(who, targets, body, undefined, enabled)
    return { status: response.status, text: await response.text() }
  }
  const refused = {
    status: 409,
    text: expect.stringContaining("target_objective_unavailable"),
  }
  expect(await record(member, { ...goal, owner_id: member.employeeId })).toMatchObject(refused)
  expect(
    await record(owner, { ...goal, objective: { id: objective.id, revision: 2 } }),
  ).toMatchObject(refused)
  expect(await record(owner, goal)).toMatchObject({ status: 200 })
  const cancelled = { ...objective, expected_revision: 1, action: "cancel", reason: "Replaced" }
  expect((await as(owner, "goal/objectives", cancelled, undefined, enabled)).status).toBe(200)
  expect(
    await record(owner, { ...goal, expected_revision: 1, action: "cancel", reason: "Replaced" }),
  ).toMatchObject({ status: 200 })
  expect(await record(owner, { ...goal, id: crypto.randomUUID() })).toMatchObject(refused)
})

/** 取引先と段階を登録し、取引先のある商談を記録する。 */
async function prepareDeals({ call, subjectOf }: Awaited<ReturnType<typeof setup>>, today: string) {
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const lead = await registerOpportunityStage(call, { name: "Lead", probability: 33 })
  const won = await registerOpportunityStage(call, {
    name: "Won",
    outcome: "won",
    probability: 100,
  })
  const record = async (deal: Json, now?: string) => {
    const saved = {
      id: crypto.randomUUID(),
      name: "Deal",
      customer_id: party.id,
      stage_id: lead.id,
      close_on: shift(today, 10),
      amount_yen: 100000,
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
      expected_revision: 0,
      ...deal,
    }
    const response = await call(
      "commerce/opportunities",
      saved,
      undefined,
      undefined,
      undefined,
      undefined,
      now,
    )
    expect(response.status).toBe(200)
    return saved
  }
  return { lead, won, record }
}

type Outlook = Readonly<{
  target: Json
  as_of_date: string
  forecast: Json & { lines: Json[] }
  actual: Json & { lines: Json[] }
  projected_yen: number
  gap_yen: number
}>

test("見通しは受注の商談の実績と、進行中の商談に確度を掛けた見込みを、元の版と時点とともに返し、写しと比べる", async () => {
  const api = await setup(["target:read", "target:write", "opportunity:read"])
  const { as, call, read, period, today, owner, member, other, db } = api
  const { lead: leadStage, won: wonStage, record } = await prepareDeals(api, today)
  const qualifiedStage = await registerOpportunityStage(call, { name: "Fit", probability: 40 })
  const lostStage = await registerOpportunityStage(call, { outcome: "lost", probability: 0 })

  const lead = await record({ amount_yen: 1001 })
  const qualified = await record({ amount_yen: 250000, stage_id: qualifiedStage.id })
  const signed = await record({ amount_yen: 400000, stage_id: wonStage.id })
  const unpriced = await record({ amount_yen: null })
  const unpricedWon = await record({
    amount_yen: null,
    stage_id: wonStage.id,
    close_on: period.starts_on,
  })
  await record({ close_on: null })
  await record({ stage_id: lostStage.id, loss_reason: "Budget" })
  // 前の版の期日が期間に入っていても、最新の版だけを数える。
  const outside = await record({ close_on: period.ends_on })
  await record({ ...outside, close_on: shift(period.ends_on, 1), expected_revision: 1 })

  const goal = target(period, owner.employeeId, { visibility: { viewer_ids: [member.employeeId] } })
  expect((await as(owner, targets, goal)).status).toBe(200)
  const outlookPath = `${targets}/${goal.id}/outlook`
  const response = await as(owner, outlookPath)
  expect(response.status).toBe(200)
  const { outlook, comparisons } = (await response.json()) as {
    outlook: Outlook
    comparisons: Json[]
  }
  expect(outlook.target).toEqual({ id: goal.id, revision: 1, ...period, amount_yen: 1000000 })
  expect(outlook.as_of_date).toBe(today)
  const byId = (left: Json, right: Json) =>
    String(left.opportunity_id) < String(right.opportunity_id) ? -1 : 1
  const line = (deal: Json) => ({
    opportunity_id: deal.id,
    opportunity_revision: 1,
    close_on: deal.close_on,
    amount_yen: deal.amount_yen,
  })
  const inLead = { stage_id: leadStage.id, stage_name: "Lead", rate: 33 }
  expect(outlook.forecast).toEqual({
    total_yen: 100330,
    unpriced_count: 1,
    lines: [
      { ...line(lead), ...inLead, weighted_yen: 330 },
      {
        ...line(qualified),
        stage_id: qualifiedStage.id,
        stage_name: "Fit",
        rate: 40,
        weighted_yen: 100000,
      },
      { ...line(unpriced), ...inLead, weighted_yen: 0 },
    ].sort(byId),
  })
  expect(outlook.actual).toEqual({
    total_yen: 400000,
    unpriced_count: 1,
    lines: [line(signed), line(unpricedWon)].sort(byId),
  })
  expect(outlook).toMatchObject({ projected_yen: 500330, gap_yen: 499670 })
  expect(comparisons).toEqual([])

  // 閲覧者は受注の権限が無くても読め、見られない目標は無い目標と同じになる。
  expect((await as(member, outlookPath)).status).toBe(200)
  expect((await as(other, outlookPath)).status).toBe(404)

  // 写しを取り、後で商談と段階と目標を直しても写しは変わらない。
  const snapshot = {
    id: crypto.randomUUID(),
    target_id: goal.id,
    target_revision: 1,
    reason: "Mid-term",
  }
  expect((await as(owner, snapshots, { ...snapshot, target_revision: 2 })).status).toBe(409)
  // 閲覧者は写しを取れない。
  expect((await as(member, snapshots, snapshot)).status).toBe(409)
  const key = crypto.randomUUID()
  expect(await (await as(owner, snapshots, snapshot, key)).json()).toEqual({
    id: snapshot.id,
    revision: 1,
  })
  expect(await (await as(owner, snapshots, snapshot, key)).json()).toEqual({
    id: snapshot.id,
    revision: 1,
  })
  expect((await as(owner, snapshots, { ...snapshot, reason: "Other" }, key)).status).toBe(409)
  await record({ ...signed, amount_yen: 800000, expected_revision: 1 })
  // 段階の確度と名前を直すと、今の見通しだけが変わる。
  expect(
    (
      await call("commerce/opportunities/stages", {
        ...qualifiedStage,
        name: "Good fit",
        probability: 60,
        expected_revision: 1,
      })
    ).status,
  ).toBe(200)
  expect(
    (
      await as(owner, targets, {
        ...goal,
        expected_revision: 1,
        action: "amend",
        amount_yen: 2000000,
        reason: "Raised",
      })
    ).status,
  ).toBe(200)
  const [stored] = await read(member, `${snapshots}?target_id=${goal.id}`)
  expect(stored).toMatchObject({ id: snapshot.id, target_revision: 1, taken_by: owner.employeeId })
  // 数えた行は、写しを一つに決めたときだけ返す。
  expect(stored!.outlook).toEqual({
    ...outlook,
    as_of: expect.any(String),
    forecast: { total_yen: 100330, unpriced_count: 1 },
    actual: { total_yen: 400000, unpriced_count: 1 },
  })
  const [whole] = await read(member, `${snapshots}?id=${snapshot.id}`)
  expect(whole!.outlook).toEqual({ ...outlook, as_of: expect.any(String) })
  expect(await read(other, snapshots)).toEqual([])

  const after = (await (await as(owner, outlookPath)).json()) as {
    outlook: Outlook
    comparisons: Json[]
  }
  expect(after.outlook).toMatchObject({
    target: { revision: 2, amount_yen: 2000000 },
    forecast: { total_yen: 150330 },
    actual: { total_yen: 800000 },
  })
  expect(after.comparisons).toEqual([
    expect.objectContaining({
      snapshot_id: snapshot.id,
      target_revision: 1,
      projected_yen: 500330,
      actual_yen_then: 400000,
      actual_yen_now: 800000,
      difference_yen: 800000 - 500330,
    }),
  ])
  // 見込みの写しが見込みか実績に数えた商談は消せない。
  for (const [id, revision] of [
    [qualified.id, 1],
    [signed.id, 2],
  ] as const) {
    expect(await deleteRecord(call, `commerce/opportunities/${id}`, revision)).toMatchObject({
      status: 409,
      error: "opportunity_referenced",
    })
  }

  // 商談と目標は、読んでも監査に残さない。
  expect(
    (
      await db
        .prepare(
          "SELECT action FROM system_audit_events WHERE action GLOB 'opportunity.*' OR action GLOB 'target*'",
        )
        .all()
    ).results,
  ).toEqual([])
})

test("担当者の目標は本人の商談、組織の目標は今日その下にある部署の商談まで、会社の目標は担当の無い商談も数える", async () => {
  const api = await setup()
  const { as, call, grant, unit, today, period, owner, member } = api
  await grant("org:manage").run()
  const { won, record } = await prepareDeals(api, today)
  const unitOf = async (code: string, parent: string | null, now?: string) => {
    const body = { code, name: code, parent_code: parent }
    const response = await call(
      "company/organization-units",
      body,
      undefined,
      undefined,
      undefined,
      undefined,
      now,
    )
    expect(response.status).toBe(201)
    return ((await response.json()) as { id: string }).id
  }
  const department = await unitOf("SALES", null)
  const section = await unitOf("EAST", "SALES")
  const team = await unitOf("EAST-1", "EAST")
  const neighbour = await unitOf("SUPPORT", null)
  const mine = { owner_employee_id: member.employeeId }
  await record({ ...mine, organization_unit_id: team, stage_id: won.id, amount_yen: 500000 })
  await record({ ...mine, organization_unit_id: neighbour, amount_yen: 100000 })
  await record({ ...mine, stage_id: won.id, amount_yen: null })
  await record({ organization_unit_id: department, amount_yen: 10000 })
  await record({ organization_unit_id: section, stage_id: won.id, amount_yen: 3000 })
  await record({ stage_id: won.id, amount_yen: 7000 })

  const totalsOf = async (scope: Json, now?: string) => {
    const goal = target(period, owner.employeeId, { scope })
    expect((await as(owner, targets, goal)).status).toBe(200)
    const read = async (at = now) => {
      const response = await call(
        `${targets}/${goal.id}/outlook`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        at,
      )
      expect(response.status).toBe(200)
      const { outlook, comparisons } = (await response.json()) as {
        outlook: Outlook
        comparisons: Json[]
      }
      return {
        actual: outlook.actual.total_yen,
        unpriced: outlook.actual.unpriced_count,
        forecast: outlook.forecast.total_yen,
        gap: outlook.gap_yen,
        date: outlook.as_of_date,
        comparisons,
      }
    }
    return { goal, read }
  }
  const company = await totalsOf({ kind: "company" })
  expect(await company.read()).toMatchObject({
    actual: 510000,
    unpriced: 1,
    forecast: 36300,
    gap: 1000000 - 546300,
  })
  const personal = await totalsOf({ kind: "employee", employee_id: member.employeeId })
  expect(await personal.read()).toMatchObject({ actual: 500000, unpriced: 1, forecast: 33000 })
  const nobody = await totalsOf({ kind: "employee", employee_id: owner.employeeId })
  expect(await nobody.read()).toMatchObject({ actual: 0, unpriced: 0, forecast: 0, gap: 1000000 })
  // 最上位の組織の目標でも、部署の無い商談は数えない。
  const root = await totalsOf({ kind: "organization", organization_id: unit })
  expect(await root.read()).toMatchObject({ actual: 503000, unpriced: 0, forecast: 36300 })
  const bottom = await totalsOf({ kind: "organization", organization_id: team })
  expect(await bottom.read()).toMatchObject({ actual: 500000, forecast: 0 })
  const middle = await totalsOf({ kind: "organization", organization_id: department })
  expect(await middle.read()).toMatchObject({ actual: 503000, forecast: 3300, comparisons: [] })

  // 会社全体でない目標も写しを取り、後の実績と比べられる。
  const snapshot = { id: crypto.randomUUID(), target_id: middle.goal.id, target_revision: 1 }
  expect((await as(owner, snapshots, snapshot)).status).toBe(200)

  // 今日の部署は会社の日付で決まる。日本の0時に変わり、UTCの日付が変わる9時を待たない。
  const beforeMidnight = `${today}T14:59:00.000Z`
  const afterMidnight = `${today}T15:00:00.000Z`
  const west = await unitOf("WEST", "SALES", afterMidnight)
  await record({ organization_unit_id: west, stage_id: won.id, amount_yen: 20000 }, afterMidnight)
  expect(await middle.read(beforeMidnight)).toMatchObject({ actual: 503000, date: today })
  expect(await middle.read(afterMidnight)).toMatchObject({
    actual: 523000,
    date: shift(today, 1),
    comparisons: [
      { snapshot_id: snapshot.id, projected_yen: 506300, difference_yen: 523000 - 506300 },
    ],
  })
  // 翌月に子部署を移す。現在の組織で計算し直しても保存済みの写しは当時の額を保つ。
  const next = shift(today, 32) + "T01:00:00.000Z"
  const revision = await call(
    "company/organization-units/EAST",
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    next,
  )
  expect(revision.status).toBe(200)
  const unitData = (await revision.json()) as { organization_revision: number; as_of: string }
  const moved = await call(
    "company/organization-units/EAST",
    {
      name: "EAST",
      parent_code: "SUPPORT",
      expected_organization_revision: unitData.organization_revision,
      expected_as_of: unitData.as_of,
    },
    undefined,
    undefined,
    undefined,
    undefined,
    next,
    {},
    "PUT",
  )
  expect(moved.status).toBe(200)
  expect(await middle.read(next)).toMatchObject({
    actual: 20000,
    comparisons: [
      { snapshot_id: snapshot.id, projected_yen: 506300, difference_yen: 20000 - 506300 },
    ],
  })
})

test("見通しと写しには商談の参照権限が要り、組織を読めなければ部署を数え漏らさずに断る", async () => {
  const { as, call, read, period, db, owner, member } = await setup(["target:read", "target:write"])
  const goal = target(period, owner.employeeId, { visibility: { viewer_ids: [member.employeeId] } })
  expect((await as(owner, targets, goal)).status).toBe(200)
  const snapshot = { id: crypto.randomUUID(), target_id: goal.id, target_revision: 1 }
  const refusal = async (response: Response) => ({
    status: response.status,
    error: ((await response.json()) as { error: string }).error,
  })
  const outlookPath = `${targets}/${goal.id}/outlook`
  const forbidden = { status: 403, error: "opportunity_reference_forbidden" }
  // 目標の有無は答えずに断る。
  for (const path of [outlookPath, `${targets}/${crypto.randomUUID()}/outlook`]) {
    expect(await refusal(await as(member, path))).toEqual(forbidden)
  }
  expect(await refusal(await as(member, snapshots, snapshot))).toEqual(forbidden)

  // 写しは合計だけの一覧なら読め、数えた商談の行を返す読み方は、写しの有無を答えずに断る。
  expect((await as(owner, snapshots, snapshot)).status).toBe(200)
  const listed = await read(member, `${snapshots}?target_id=${goal.id}`)
  expect(listed.map((row) => row.id)).toEqual([snapshot.id])
  expect(JSON.stringify(listed)).not.toContain('"lines"')
  for (const id of [snapshot.id, crypto.randomUUID()]) {
    expect(await refusal(await as(member, `${snapshots}?id=${id}`))).toEqual(forbidden)
  }

  // 商談の機能が無ければ目標の機能も無効になり、受注の機能は無くてよい。
  expect((await call(outlookPath, undefined, undefined, "target,opportunity")).status).toBe(200)
  expect((await call(outlookPath, undefined, undefined, "target,order")).status).toBe(404)

  await db.prepare("DELETE FROM company_organization_lifecycle_states").run()
  const unavailable = { status: 503, error: "organization_unavailable" }
  expect(await refusal(await as(owner, outlookPath))).toEqual(unavailable)
  expect(await refusal(await as(owner, snapshots, snapshot))).toEqual(unavailable)
})

test("目標と見込みの写しは理由を省いて書けて、閲覧できる人なら消せ、目標を消すと写しも消える", async () => {
  const { as, call, read, db, period, owner, member } = await setup(["target:read", "target:write"])
  const remove = (who: Person, path: string, revision: number) =>
    deleteRecord(call, path, revision, who as never)
  const { reason: _reason, ...goal } = target(period, owner.employeeId, {
    visibility: { viewer_ids: [member.employeeId] },
  })
  expect((await as(owner, targets, goal)).status).toBe(200)
  const snapshotOf = () => ({ id: crypto.randomUUID(), target_id: goal.id, target_revision: 1 })
  const first = snapshotOf()
  expect((await as(owner, snapshots, first)).status).toBe(200)

  // 閲覧できない目標は、無い目標として扱う。
  const hidden = target(period, owner.employeeId, {
    scope: { kind: "employee", employee_id: owner.employeeId },
    visibility: { viewer_ids: [] },
  })
  expect((await as(owner, targets, hidden)).status).toBe(200)
  expect(await remove(member, `${targets}/${hidden.id}`, 1)).toMatchObject({
    status: 404,
    error: "target_not_found",
  })
  expect(await remove(owner, `${snapshots}/${first.id}`, 2)).toMatchObject({
    status: 409,
    error: "target_snapshot_revision_conflict",
  })
  expect(await remove(member, `${snapshots}/${first.id}`, 1)).toMatchObject({
    status: 200,
    body: { id: first.id, deleted_revisions: 1 },
  })
  const second = snapshotOf()
  expect((await as(owner, snapshots, second)).status).toBe(200)
  expect(await remove(owner, `${targets}/${goal.id}`, 2)).toMatchObject({
    status: 409,
    error: "target_revision_conflict",
  })
  expect(await remove(member, `${targets}/${goal.id}`, 1)).toMatchObject({
    status: 200,
    body: { id: goal.id, deleted_revisions: 1 },
  })
  expect(await read(owner, `${snapshots}?target_id=${goal.id}`)).toEqual([])
  expect(await countAuditEvents(db, "target.record.deleted", goal.id)).toBe(0)
  expect(await countAuditEvents(db, "target_snapshot.record.deleted", first.id)).toBe(0)
})

test("目標を消す権限が無ければ断る", async () => {
  const { call, member } = await setup(["target:read"])
  for (const path of [targets, snapshots]) {
    expect(
      (await deleteRecord(call, `${path}/${crypto.randomUUID()}`, 1, member as never)).status,
    ).toBe(403)
  }
})

test("データベースも目標の対象と期間の付け替え、写しの古い版、上書きと削除を拒否する", async () => {
  const { as, db, period, owner } = await setup()
  const goal = target(period, owner.employeeId)
  expect((await as(owner, targets, goal)).status).toBe(200)
  const row = await db
    .prepare("SELECT actor_account_id, snapshot_json FROM target_revisions WHERE record_id = ?")
    .bind(goal.id)
    .first<{ actor_account_id: string; snapshot_json: string }>()
  const stored = JSON.parse(row!.snapshot_json) as Json
  const insert = (snapshot: Json, revision: number) =>
    db
      .prepare(
        "INSERT INTO target_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        goal.id,
        revision,
        row!.actor_account_id,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const amend = { ...stored, expected_revision: 1, action: "amend" }
  await expect(insert({ ...amend, ends_on: shift(period.ends_on, 1) }, 2)).rejects.toThrow(
    /target_fixed/,
  )
  await expect(
    insert({ ...amend, scope: { kind: "employee", employee_id: owner.employeeId } }, 2),
  ).rejects.toThrow()
  await expect(
    db
      .prepare("UPDATE target_revisions SET request_id = 'x' WHERE record_id = ?")
      .bind(goal.id)
      .run(),
  ).rejects.toThrow(/immutable/)
  const snapshot = (revision: number) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    target_id: goal.id,
    target_revision: revision,
    reason: "Review",
    taken_by: owner.employeeId,
    outlook: {
      target: { id: goal.id, revision },
      forecast: { lines: [] },
      actual: { lines: [] },
    },
  })
  const record = (value: ReturnType<typeof snapshot>) =>
    db
      .prepare(
        "INSERT INTO target_snapshot_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
      )
      .bind(
        value.id,
        row!.actor_account_id,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(value),
      )
      .run()
  await expect(record(snapshot(2))).rejects.toThrow(/target_unavailable/)
  await record(snapshot(1))
  // 目標は消せるが、見込みの写しが指している間は消せない。
  await expect(
    db.prepare("DELETE FROM target_revisions WHERE record_id = ?").bind(goal.id).run(),
  ).rejects.toThrow(/retained/)
  await insert({ ...amend, amount_yen: 2 }, 2)
  await expect(record(snapshot(1))).rejects.toThrow(/target_unavailable/)
})

test("一部受注は実績と残額の見込みに分け、全額の受注に変えても重複しない", async () => {
  const api = await setup(["target:read", "target:write", "opportunity:read"])
  const { as, owner, period, today, call } = api
  const { won, record } = await prepareDeals(api, today)
  const goal = target(period, owner.employeeId)
  expect((await as(owner, targets, goal)).status).toBe(200)
  const path = `${targets}/${goal.id}/outlook`
  const deal = await record({ amount_yen: 1001, partial_won_yen: 301 })
  const latest = { ...deal, expected_revision: 1 }
  expect((await call("commerce/opportunities", { ...latest, amount_yen: 301 })).status).toBe(422)
  expect((await call("commerce/opportunities", { ...latest, stage_id: won.id })).status).toBe(422)
  await record({ ...latest, partial_won_yen: undefined })
  const first = (await (await as(owner, path)).json()) as { outlook: Outlook }
  expect(first.outlook).toMatchObject({
    actual: { total_yen: 301, lines: [{ opportunity_id: deal.id, amount_yen: 301 }] },
    forecast: { total_yen: 231, lines: [{ opportunity_id: deal.id, amount_yen: 700 }] },
    projected_yen: 532,
  })
  const snapshot = { id: crypto.randomUUID(), target_id: goal.id, target_revision: 1 }
  expect((await as(owner, snapshots, snapshot)).status).toBe(200)
  const clear = { ...latest, expected_revision: 2, partial_won_yen: null, stage_id: won.id }
  const key = crypto.randomUUID()
  expect((await call("commerce/opportunities", clear, key)).status).toBe(200)
  expect((await call("commerce/opportunities", clear, key)).status).toBe(200)
  // 省略は前の版の一部受注を維持するため、同じキーで解除と入れ替えられない。
  const retained = await call(
    "commerce/opportunities",
    { ...clear, partial_won_yen: undefined },
    key,
  )
  expect(retained.status).toBe(409)
  expect(await retained.json()).toMatchObject({ error: "idempotency_key_reused" })
  const last = (await (await as(owner, path)).json()) as { outlook: Outlook }
  expect(last.outlook).toMatchObject({
    actual: { total_yen: 1001 },
    forecast: { total_yen: 0 },
    projected_yen: 1001,
  })
})

test("会社目標と指定した同期間の配分先を照合し、閲覧できない配分先の額は漏らさない", async () => {
  const { as, member, owner, other, period, unit } = await setup()
  const company = target(period, owner.employeeId, {
    amount_yen: 105,
    visibility: { viewer_ids: [member.employeeId] },
  })
  const a = target(period, owner.employeeId, {
    scope: { kind: "employee", employee_id: member.employeeId },
    amount_yen: 60,
  })
  const b = target(period, owner.employeeId, {
    scope: { kind: "employee", employee_id: other.employeeId },
    amount_yen: 30,
  })
  const org = target(period, owner.employeeId, {
    scope: { kind: "organization", organization_id: unit },
  })
  for (const record of [company, a, b, org]) {
    expect((await as(owner, targets, record)).status).toBe(200)
  }
  const query = `${targets}?id=${company.id}&allocation_ids=${a.id},`
  expect(await (await as(owner, query + b.id)).json()).toMatchObject({
    allocated_yen: 90,
    remaining_yen: 15,
    allocations: [
      { id: a.id, revision: 1, equal_share_yen: 53 },
      { id: b.id, equal_share_yen: 52 },
    ],
  })
  expect((await as(member, query + b.id)).status).toBe(404)
  expect((await as(owner, query + org.id)).status).toBe(409)
  expect((await as(owner, query + a.id)).status).toBe(409)
})

test("移行した従業員が担当する目標と見込みの写しで大文字小文字と閲覧範囲を保つ", async () => {
  const api = await setup()
  const person = await addMigratedEmployee(api)
  const employee = person.employeeId
  const goal = target(api.period, employee, {
    scope: { kind: "employee", employee_id: employee },
    visibility: { viewer_ids: [employee] },
  })
  const save = await api.as(person, targets, goal)
  expect(save.status, await save.text()).toBe(200)
  const query = targets + "?employee_id=" + encodeURIComponent(employee)
  expect(await api.read(person, query)).toMatchObject([
    {
      id: goal.id,
      owner_id: employee,
      created_by: employee,
      scope: goal.scope,
      visibility: goal.visibility,
    },
  ])
  expect(await api.read(api.other, query)).toEqual([])
  expect(
    await api.read(person, targets + "?employee_id=" + encodeURIComponent(employee.toLowerCase())),
  ).toEqual([])
  expect((await api.as(person, targets, { ...goal, id: crypto.randomUUID() })).status).toBe(409)
  const snapshot = { id: crypto.randomUUID(), target_id: goal.id, target_revision: 1 }
  const response = await api.as(person, snapshots, snapshot)
  expect(response.status, await response.text()).toBe(200)
  expect(await api.read(person, snapshots)).toMatchObject([{ id: snapshot.id, taken_by: employee }])
  expect(await api.read(api.other, snapshots)).toEqual([])
  await expect(
    api.db.prepare("DELETE FROM target_revisions WHERE record_id=?").bind(goal.id).run(),
  ).rejects.toThrow(/target_referenced/)
})
