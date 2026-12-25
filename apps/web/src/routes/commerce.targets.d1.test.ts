import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { ReadConfirmedOrderTotals } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order-totals"

const targets = "commerce/targets"
const probabilities = "commerce/targets/probabilities"
const snapshots = "commerce/targets/snapshots"
const sales = [
  "opportunity:read",
  "opportunity:write",
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "offering:read",
  "offering:write",
  "quotation:read",
  "quotation:write",
  "order:read",
  "order:write",
]
const all = ["target:read", "target:write", ...sales]
const features = "target,opportunity,activity,quotation,order,counterparty,organization,offering"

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

function probability(period: Readonly<{ starts_on: string; ends_on: string }>, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    ...period,
    rates: { lead: 10, qualified: 40, negotiating: 70 },
    action: "define",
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

test("期間の確度は一つの期間に一つで、期間を変えずに改定する", async () => {
  const { as, read, period, owner, member } = await setup(["target:read"])
  const rates = probability(period)
  expect((await as(member, probabilities, rates)).status).toBe(403)
  expect(
    (await as(owner, probabilities, { ...rates, rates: { ...rates.rates, lead: 101 } })).status,
  ).toBe(400)
  expect((await as(owner, probabilities, rates)).status).toBe(200)
  expect((await as(owner, probabilities, { ...rates, id: crypto.randomUUID() })).status).toBe(409)
  const revise = {
    ...rates,
    expected_revision: 1,
    action: "revise",
    rates: { lead: 5, qualified: 30, negotiating: 80 },
  }
  expect(
    (await as(owner, probabilities, { ...revise, ends_on: shift(period.ends_on, 1) })).status,
  ).toBe(409)
  expect((await as(owner, probabilities, revise)).status).toBe(200)
  expect(
    (await read(member, `${probabilities}?active_on=${period.starts_on}`)).map((row) => [
      row.id,
      row.revision,
    ]),
  ).toEqual([[rates.id, 2]])
})

test("見通しは商談の金額に確度を掛けた見込みと、期間に確定した受注の実績を、元の版と時点とともに返す", async () => {
  const { subjectOf, as, call, read, fixture, period, today, owner, member, other, db } =
    await setup(["target:read", "target:write", "opportunity:read"])
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  const product = {
    ...party,
    id: crypto.randomUUID(),
    type: "service",
    name: "Example service",
    code: "SVC",
  }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call("catalog/offerings", product)).status).toBe(200)
  const opportunity = (extra: Json) => ({
    id: crypto.randomUUID(),
    name: "Deal",
    customer_id: party.id,
    stage: "lead",
    expected_close_on: shift(today, 10),
    amount_yen: 100000,
    expected_revision: 0,
    reason: "Register",
    ...extra,
  })
  const advance = async (deal: Json, stages: string[]) => {
    for (const [index, stage] of stages.entries()) {
      expect(
        (await call("commerce/opportunities", { ...deal, stage, expected_revision: index + 1 }))
          .status,
      ).toBe(200)
    }
  }
  const lead = opportunity({ amount_yen: 1001 })
  const qualified = opportunity({ amount_yen: 250000 })
  const negotiating = opportunity({ amount_yen: 400000 })
  const unpriced = opportunity({ amount_yen: null })
  const outside = opportunity({ expected_close_on: shift(period.ends_on, 1) })
  const lost = opportunity({})
  const won = opportunity({ amount_yen: 190 })
  for (const deal of [lead, qualified, negotiating, unpriced, outside, lost, won]) {
    expect((await call("commerce/opportunities", deal)).status).toBe(200)
  }
  await advance(qualified, ["qualified"])
  await advance(negotiating, ["qualified", "negotiating"])
  await advance(lost, ["qualified"])
  expect(
    (
      await call("commerce/opportunities", {
        ...lost,
        stage: "lost",
        loss_reason: "Budget",
        expected_revision: 2,
      })
    ).status,
  ).toBe(200)
  await advance(won, ["qualified"])

  // 受注を一件、承認を経て確定する。
  const draft = {
    id: crypto.randomUUID(),
    name: "Offer",
    opportunity_id: won.id,
    customer_id: party.id,
    customer_name: party.name,
    customer_revision: 1,
    lines: [
      {
        offering_id: product.id,
        offering_revision: 1,
        offering_name: product.name,
        quantity: 2,
        unit_minor: 100,
        discount_minor: 10,
      },
    ],
    total_minor: 190,
    currency: "JPY",
    terms: "One delivery",
    valid_through: "2099-01-01",
    expected_revision: 0,
    status: "draft",
    reason: "Prepare",
  }
  const { submit, approve } = await prepareReview(fixture, call, "quotation_review")
  expect((await call("commerce/quotations", draft)).status).toBe(200)
  expect(
    (await call("commerce/quotations", { ...draft, status: "submitted", expected_revision: 1 }))
      .status,
  ).toBe(200)
  const quote: { data: { approval_payload: Record<string, unknown> }[] } = await (
    await call("commerce/quotations?id=" + draft.id)
  ).json()
  const request = await submit(quote.data[0]!.approval_payload)
  await approve(request, 1)
  await approve(request, 2)
  const order = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    quotation_id: draft.id,
    quotation_revision: 2,
    application_number: request.id,
    confirmation_reference: "CONF-1",
    status: "confirmed",
    reason: "Confirmed",
  }
  expect(
    (await call("commerce/orders", order, undefined, undefined, "quotation_review@1:JPY")).status,
  ).toBe(200)

  const goal = target(period, owner.employeeId, { visibility: { viewer_ids: [member.employeeId] } })
  expect((await as(owner, targets, goal)).status).toBe(200)
  const outlookPath = `${targets}/${goal.id}/outlook`
  // 確度が無い期間は見通しを出さない。
  expect((await as(owner, outlookPath)).status).toBe(409)
  const rates = probability(period, { rates: { lead: 33, qualified: 40, negotiating: 70 } })
  expect((await as(owner, probabilities, rates)).status).toBe(200)

  const response = await as(owner, outlookPath)
  expect(response.status).toBe(200)
  const { outlook, comparisons } = (await response.json()) as {
    outlook: Json & { forecast: Json & { lines: Json[] }; actual: Json }
    comparisons: Json[]
  }
  expect(outlook.target).toEqual({ id: goal.id, revision: 1, ...period, amount_yen: 1000000 })
  expect(outlook.probability).toEqual({ id: rates.id, revision: 1, rates: rates.rates })
  expect(outlook.as_of_date).toBe(today)
  const expected = [
    [lead.id, 1, "lead", 330],
    [qualified.id, 2, "qualified", 100000],
    [negotiating.id, 3, "negotiating", 280000],
    [unpriced.id, 1, "lead", 0],
  ].sort((left, right) => String(left[0]).localeCompare(String(right[0])))
  expect(
    outlook.forecast.lines.map((line) => [
      line.opportunity_id,
      line.opportunity_revision,
      line.stage,
      line.weighted_yen,
    ]),
  ).toEqual(expected)
  expect(outlook.forecast).toMatchObject({ total_yen: 380330, unpriced_count: 1, ordered_count: 1 })
  expect(outlook.actual).toEqual({
    total_yen: 190,
    other_currency_count: 0,
    orders: [
      {
        order_id: order.id,
        order_revision: 1,
        opportunity_id: won.id,
        confirmed_on: today,
        total_yen: 190,
      },
    ],
  })
  expect(outlook).toMatchObject({ projected_yen: 380520, gap_yen: 619480 })
  expect(comparisons).toEqual([])

  // 見通しには商談と受注の参照権限が要る。閲覧者でも受注を読めなければ拒否する。
  expect((await as(member, outlookPath)).status).toBe(403)
  expect((await as(other, outlookPath)).status).toBe(404)

  // 写しを取り、後で商談と目標を直しても写しは変わらない。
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
  expect(
    (
      await call("commerce/opportunities", {
        ...negotiating,
        stage: "negotiating",
        amount_yen: 800000,
        expected_revision: 3,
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
  expect((stored!.outlook as Json).projected_yen).toBe(380520)
  expect(await read(other, snapshots)).toEqual([])

  const after = (await (await as(owner, outlookPath)).json()) as {
    outlook: Json & { forecast: Json }
    comparisons: Json[]
  }
  expect(after.outlook).toMatchObject({
    target: { revision: 2, amount_yen: 2000000 },
    forecast: { total_yen: 660330 },
  })
  expect(after.comparisons).toEqual([
    expect.objectContaining({
      snapshot_id: snapshot.id,
      target_revision: 1,
      projected_yen: 380520,
      actual_yen_now: 190,
      difference_yen: 190 - 380520,
    }),
  ])
  // 見込みの写しが指す商談は消せない。
  expect(await deleteRecord(call, `commerce/opportunities/${negotiating.id}`, 4)).toMatchObject({
    status: 409,
    error: "opportunity_referenced",
  })

  // 読んだ受注の版は監査に残り、商談と目標は残らない。
  const audited = await db
    .prepare(
      "SELECT action FROM system_audit_events WHERE action IN ('opportunity.records.read','order.records.read','target.records.read')",
    )
    .all<{ action: string }>()
  expect(new Set(audited.results.map((row) => row.action))).toEqual(new Set(["order.records.read"]))

  // 組織と担当者の目標は、商談と受注に担当が無いため見通しを出さない。
  const personal = target(period, owner.employeeId, {
    scope: { kind: "employee", employee_id: member.employeeId },
  })
  expect((await as(owner, targets, personal)).status).toBe(200)
  expect((await as(owner, `${targets}/${personal.id}/outlook`)).status).toBe(409)
  // 前提の受注の機能が無ければ、目標の機能も無効になる。
  expect((await call(outlookPath, undefined, undefined, "target,opportunity")).status).toBe(404)
})

test("目標、確度、見込みの写しは理由を省いて書けて、閲覧できる人なら消せ、目標を消すと写しも消える", async () => {
  const { as, call, read, db, period, owner, member } = await setup(["target:read", "target:write"])
  const remove = (who: Person, path: string, revision: number) =>
    deleteRecord(call, path, revision, who as never)
  const { reason: _reason, ...goal } = target(period, owner.employeeId, {
    visibility: { viewer_ids: [member.employeeId] },
  })
  expect((await as(owner, targets, goal)).status).toBe(200)
  const { reason: _r1, ...rates } = probability(period)
  expect((await as(owner, probabilities, rates)).status).toBe(200)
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
  expect(await remove(owner, `${probabilities}/${rates.id}`, 1)).toMatchObject({
    status: 409,
    error: "target_probability_referenced",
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
  expect((await remove(owner, `${probabilities}/${rates.id}`, 1)).status).toBe(200)
  expect(await countAuditEvents(db, "target.record.deleted", goal.id)).toBe(0)
  expect(await countAuditEvents(db, "target_snapshot.record.deleted", first.id)).toBe(0)
  expect(await countAuditEvents(db, "target_probability.record.deleted", rates.id)).toBe(0)
})

test("目標を消す権限が無ければ断る", async () => {
  const { call, member } = await setup(["target:read"])
  for (const path of [targets, probabilities, snapshots]) {
    expect(
      (await deleteRecord(call, `${path}/${crypto.randomUUID()}`, 1, member as never)).status,
    ).toBe(403)
  }
})

test("商談と受注の公開操作の文は、読んだ後に版が足されたらバッチを取り消す", async () => {
  const { subjectOf, call, db, period, today } = await setup()
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const deal = {
    id: crypto.randomUUID(),
    name: "Deal",
    customer_id: party.id,
    stage: "lead",
    expected_close_on: today,
    amount_yen: 1000,
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("commerce/opportunities", deal)).status).toBe(200)
  const forecast = await new ReadForecastOpportunities(createContext(db)).execute({
    range: { from: period.starts_on, to: period.ends_on },
    limit: 1,
  })
  expect(forecast).toMatchObject({
    opportunities: [
      { id: deal.id, revision: 1, stage: "lead", expected_close_on: today, amount_yen: 1000 },
    ],
    truncated: false,
  })
  const orders = await new ReadConfirmedOrderTotals(createContext(db)).execute({
    from: "2000-01-01T00:00:00.000Z",
    before: "2100-01-01T00:00:00.000Z",
    opportunityIds: [deal.id],
    limit: 10,
  })
  expect(orders).toMatchObject({ orders: [], truncated: false })
  expect(orders.orderedOpportunityIds.size).toBe(0)
  await db.batch([forecast.guard, orders.guard])
  expect(
    (await call("commerce/opportunities", { ...deal, name: "Renamed", expected_revision: 1 }))
      .status,
  ).toBe(200)
  await expect(db.batch([forecast.guard])).rejects.toThrow()
  const second = { ...deal, id: crypto.randomUUID() }
  expect((await call("commerce/opportunities", second)).status).toBe(200)
  expect(
    (
      await new ReadForecastOpportunities(createContext(db)).execute({
        range: { from: period.starts_on, to: period.ends_on },
        limit: 1,
      })
    ).truncated,
  ).toBe(true)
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
      probability: { revision: 1 },
      forecast: { lines: [] },
      actual: { orders: [] },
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
