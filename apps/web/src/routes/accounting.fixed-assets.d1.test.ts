import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { FixedAssetRunEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"

const assets = "accounting/fixed-assets"
const runs = "accounting/fixed-assets/runs"
const journals = "accounting/journals"
const assetProcedure = "fixed_asset_review@1"
const journalProcedure = "journal_review@1"
const everything = [
  "fixed_asset:read",
  "fixed_asset:write",
  "fixed_asset:depreciate",
  "fixed_asset:dispose",
  "journal:read",
  "journal:write",
  "journal:chart",
  "journal:close",
]
const settings = {
  FIXED_ASSET_APPROVAL_THRESHOLD_YEN: "500000",
  FIXED_ASSET_JOURNAL_ACCOUNTS:
    "depreciation=650,accumulated=169,asset=160,proceeds=100,gain=710,loss=750",
}
const fiscal2027 = { starts_on: "2027-04-01", ends_on: "2028-03-31" }

type Json = Record<string, unknown>
type Listed = Json & { id: string; revision: number; approval_payload: Json | null }

const account = (code: string, name: string, category: string) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  code,
  name,
  category,
  valid_from: "2020-01-01",
  valid_until: null,
  sub_accounts: [],
  status: "active",
  change: { type: "registered" },
  reason: "Register",
})
const accounts = [
  account("100", "Cash", "asset"),
  account("160", "Equipment", "asset"),
  account("169", "Accumulated depreciation", "asset"),
  account("650", "Depreciation", "expense"),
  account("710", "Gain on sale", "revenue"),
  account("750", "Loss on disposal", "expense"),
]

/** 2027年4月に供用した、耐用年数5年の定額法の備品。取得価額は承認の基準未満。 */
const asset = (extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Server rack",
  category: "Equipment",
  acquired_on: "2027-04-10",
  service_started_on: "2027-04-15",
  acquisition_cost_yen: 400000,
  method: "straight_line",
  useful_life_years: 5,
  property_tax_class: "tools_furniture",
  organization_unit_id: null,
  location: { municipality: "Example City", detail: "Head office" },
  opening: null,
  correction: null,
  disposal: null,
  change: { type: "registered", application_number: null } as Json,
  reason: "Register",
  ...extra,
})

const run = (through: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  fiscal_year: fiscal2027,
  through_month: through,
  reason: `Depreciation ${through}`,
  ...extra,
})

async function setup(
  features = "journal,fixed-asset",
  permissions = everything,
  directory: Json = settings,
) {
  const api = await employedApiFixture("/", features, permissions, 0, directory)
  const now = new Date(api.fixture.context.env.NOW ?? Date.now())
  const token = await seedSystemStepUpGrant({ database: api.db }, api.person.accountId, now)
  const journalReview = await prepareReview(api.fixture, api.call, "journal_review")
  const assetReview = await prepareReview(api.fixture, api.call, "fixed_asset_review")
  type Options = { key?: string; procedure?: string | undefined }
  const send = (path: string, body: unknown, options: Options = {}) =>
    api.call(
      path,
      body,
      options.key,
      undefined,
      "procedure" in options ? options.procedure : assetProcedure,
    )
  const read = async <T = Json>(path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const listed = async (id: string) =>
    (await read<{ data: Listed[] }>(`${assets}?id=${id}`)).data[0]!
  const ledger = (resource: string, body: unknown) =>
    api.call(
      `${journals}/${resource}`,
      body,
      undefined,
      undefined,
      journalProcedure,
      undefined,
      undefined,
      { "x-system-step-up": token },
    )
  /** 申請の版を申請し、本人以外の二人が承認する。 */
  const approved = async (id: string) => {
    const application = await assetReview.submit((await listed(id)).approval_payload!)
    await assetReview.approve(application, 1)
    await assetReview.approve(application, 2)
    return application.id
  }
  const register = async () => {
    for (const item of accounts) {
      expect((await ledger("accounts", item)).status).toBe(200)
    }
  }
  const close = async (month: string) => {
    const request = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      period: { type: "month", month },
      status: "open",
      pending: "close",
      change: { type: "close_requested" },
      reason: `Close ${month}`,
    }
    expect((await ledger("periods", request)).status).toBe(200)
    const listedPeriod = await read<{ data: Listed[] }>(`${journals}/periods?id=${request.id}`)
    const application = await journalReview.submit(listedPeriod.data[0]!.approval_payload!)
    await journalReview.approve(application, 1)
    await journalReview.approve(application, 2)
    const closed = await ledger("periods", {
      ...request,
      expected_revision: 1,
      status: "closed",
      pending: null,
      change: { type: "closed", application_number: application.id },
      reason: "Approved",
    })
    expect(closed.status).toBe(200)
  }
  /** 除却か売却を申請し、承認を受けて記録する。 */
  const dispose = async (record: Json & { expected_revision: number }, disposal: Json) => {
    const revision = Math.max(record.expected_revision, 1)
    const requested = {
      ...record,
      expected_revision: revision,
      disposal,
      change: { type: "disposal_requested" },
      reason: "Request disposal",
    }
    expect((await send(assets, requested)).status).toBe(200)
    return send(assets, {
      ...requested,
      expected_revision: revision + 1,
      change: { type: "disposed", application_number: await approved(record.id as string) },
      reason: "Approved",
    })
  }
  return { ...api, send, read, listed, approved, register, close, dispose, ledger }
}

test("固定資産は仕訳の機能を前提にし、操作ごとの権限と仕訳の参照の権限を確かめる", async () => {
  const off = await employedApiFixture("/", "fixed-asset", everything, 0)
  expect((await off.call(assets)).status).toBe(404)
  const reader = await employedApiFixture("/", "journal,fixed-asset", ["fixed_asset:read"], 0)
  expect((await reader.call(assets)).status).toBe(200)
  expect((await reader.call(assets, asset())).status).toBe(403)
  expect((await reader.call(runs, run("2027-09"))).status).toBe(403)
  const blind = await setup("journal,fixed-asset", [
    "fixed_asset:read",
    "fixed_asset:write",
    "fixed_asset:depreciate",
  ])
  const registered = asset()
  expect((await blind.send(assets, registered)).status).toBe(200)
  const forbidden = await blind.send(runs, run("2027-09"))
  expect(forbidden.status).toBe(403)
  expect(await forbidden.text()).toContain("journal_reference_forbidden")
  const disposal = await blind.send(assets, {
    ...registered,
    expected_revision: 1,
    disposal: {
      kind: "disposed",
      on: "2027-09-30",
      fiscal_year: fiscal2027,
      proceeds_yen: 0,
      reason: "Broken",
    },
    change: { type: "disposal_requested" },
  })
  expect(disposal.status).toBe(403)
})

test("基準以上の登録は本人以外の承認を受けた下書きの版だけで記録し、再送は同じ版を返す", async () => {
  const { send, listed, approved, db, fixture } = await setup()
  const small = asset()
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send(assets, small, { key })).json()).toEqual({ id: small.id, revision: 1 })
  }
  const reused = await send(assets, { ...small, name: "Other" }, { key })
  expect(reused.status).toBe(409)
  expect(await reused.text()).toContain("idempotency_key_reused")
  const stale = await send(assets, { ...small, name: "Other" })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("fixed_asset_revision_conflict")
  expect(await listed(small.id)).toMatchObject({
    status: "in_service",
    basis: { revision: 1, application_number: null },
    rule_version: "straight_line:2007-04-01",
    residual_yen: 1,
    approval_payload: null,
  })

  const large = asset({ acquisition_cost_yen: 2000000 })
  const required = await send(assets, large)
  expect(required.status).toBe(409)
  expect(await required.text()).toContain("fixed_asset_approval_required")
  const draft = { ...large, change: { type: "drafted" } }
  expect((await send(assets, draft)).status).toBe(200)
  expect(await listed(large.id)).toMatchObject({
    status: "pending",
    pending: "register",
    approval_payload: {
      fixed_asset_action: "register",
      fixed_asset_record_id: large.id,
      fixed_asset_record_revision: 1,
    },
  })
  const unconfigured = await send(
    assets,
    { ...large, expected_revision: 1, change: { type: "registered", application_number: 1 } },
    { procedure: undefined },
  )
  expect(unconfigured.status).toBe(503)
  // 承認を受けた後に下書きを直すと、その承認では登録できない。
  const early = await approved(large.id)
  expect((await send(assets, { ...draft, expected_revision: 1, name: "Rack B" })).status).toBe(200)
  const revised = { ...large, name: "Rack B" }
  const invalid = await send(assets, {
    ...revised,
    expected_revision: 2,
    change: { type: "registered", application_number: early },
  })
  expect(invalid.status).toBe(409)
  expect(await invalid.text()).toContain("fixed_asset_approval_invalid")
  const number = await approved(large.id)
  expect(
    (
      await send(assets, {
        ...revised,
        expected_revision: 2,
        change: { type: "registered", application_number: number },
      })
    ).status,
  ).toBe(200)
  expect(await listed(large.id)).toMatchObject({
    status: "in_service",
    basis: { revision: 3, application_number: number },
  })

  const unknown = await send(assets, asset({ organization_unit_id: crypto.randomUUID() }))
  expect(unknown.status).toBe(409)
  expect(await unknown.text()).toContain("fixed_asset_organization_unavailable")
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  expect((await send(assets, asset({ organization_unit_id: unit }))).status).toBe(200)
  const outOfRange = await send(
    assets,
    asset({ method: "immediate", useful_life_years: null, acquisition_cost_yen: 150000 }),
  )
  expect(outOfRange.status).toBe(409)
  expect(await outOfRange.text()).toContain("fixed_asset_cost_out_of_range")
})

test("期間の償却は資産ごとに前の記録の次の月から記録し、仕訳の下書きを作り、締めた期間と同じ月の二度目を拒む", async () => {
  const { send, read, register, close, db, call } = await setup()
  await register()
  const rack = asset()
  const tool = asset({
    name: "Tool",
    method: "immediate",
    useful_life_years: null,
    acquisition_cost_yen: 90000,
    acquired_on: "2027-06-01",
    service_started_on: "2027-06-01",
  })
  for (const item of [rack, tool]) {
    expect((await send(assets, item)).status).toBe(200)
  }
  const september = run("2027-09")
  const key = crypto.randomUUID()
  const first = await send(runs, september, { key })
  expect(first.status).toBe(200)
  const summary = (await first.json()) as Json & { journal_entry: { id: string } }
  expect(summary).toMatchObject({
    id: september.id,
    revision: 1,
    lines: 2,
    total_yen: 130000,
    remaining: false,
  })
  expect(await (await send(runs, september, { key })).json()).toEqual(summary)
  const conflict = await send(runs, september)
  expect(conflict.status).toBe(409)
  expect(await conflict.text()).toContain("fixed_asset_run_revision_conflict")
  const again = await send(runs, run("2027-09"))
  expect(again.status).toBe(409)
  expect(await again.text()).toContain("fixed_asset_run_empty")

  const entries = await read<{ data: Json[] }>(`${journals}/entries?id=${summary.journal_entry.id}`)
  expect(entries.data[0]).toMatchObject({
    status: "draft",
    entry_date: "2027-09-30",
    source: { context: "fixed_asset_depreciation", record_id: september.id, revision: 1 },
    lines: [
      { side: "debit", account_code: "650", amount_minor: 130000 },
      { side: "credit", account_code: "169", amount_minor: 130000 },
    ],
  })
  const schedule = await read<{ records: Json[]; projection: Json[] }>(
    `${assets}/${rack.id}/schedule?years=2`,
  )
  expect(schedule.records).toMatchObject([
    { from_month: "2027-04", to_month: "2027-09", amount_yen: 40000, source: "run" },
  ])
  expect(schedule.projection).toMatchObject([
    { from_month: "2027-10", to_month: "2028-03", amount_yen: 40000 },
    { from_month: "2028-04", to_month: "2029-03", amount_yen: 80000 },
  ])
  expect((await call(`${assets}/${crypto.randomUUID()}/schedule`)).status).toBe(404)
  const listedRuns = await read<{ data: Json[] }>(`${runs}?through_month=2027-09`)
  expect(listedRuns.data.map((row) => row.id)).toEqual([september.id])

  await close("2027-10")
  const closed = await send(runs, run("2027-10"))
  expect(closed.status).toBe(409)
  expect(await closed.text()).toContain("fixed_asset_period_closed")
  const outside = await send(runs, run("2028-04"))
  expect(outside.status).toBe(400)

  // データベースも記録の書き換えと、記録した月に重なる記録を拒む。
  await expect(
    db.prepare("UPDATE fixed_asset_depreciations SET amount_yen = 0").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM fixed_asset_run_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  const row = await db
    .prepare("SELECT * FROM fixed_asset_depreciations WHERE fixed_asset_record_id = ?")
    .bind(rack.id)
    .first<Record<string, unknown>>()
  const columns = Object.keys(row!)
  await expect(
    db
      .prepare(
        `INSERT INTO fixed_asset_depreciations(${columns.join(",")}) VALUES(${columns.map(() => "?").join(",")})`,
      )
      .bind(
        ...columns.map((column) =>
          column === "to_month" ? "2027-10" : column === "from_month" ? "2027-09" : row![column],
        ),
      )
      .run(),
  ).rejects.toThrow(/fixed_asset_depreciation_overlap/)
})

test("確かめた後に期間を締めるか特例の上限に達したら、保存の時に拒んで何も残さない", async () => {
  const { send, register, close, db, person } = await setup()
  await register()
  const small = (name: string) =>
    asset({
      name,
      method: "immediate_sme",
      useful_life_years: null,
      acquisition_cost_yen: 350000,
      acquired_on: "2027-04-10",
      service_started_on: "2027-04-15",
    })
  // 事業年度の上限300万円のうち280万円を記録しておく。
  for (const index of Array.from({ length: 8 }, (_, position) => position)) {
    expect((await send(assets, small(`Desk ${index}`))).status).toBe(200)
  }
  expect((await send(runs, run("2027-09"))).status).toBe(200)
  const late = small("Late desk")
  const rack = asset()
  for (const item of [late, rack]) {
    expect((await send(assets, item)).status).toBe(200)
  }
  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: person.accountId,
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async () => {},
    audit: () => [],
  })
  const repository = new FixedAssetRunRepository(context)
  // 前の照会の結果から組み立てた記録を、後から変わった台帳に保存する。
  const planned = async (id: string) => {
    const candidates = await new FixedAssetRepository(context).candidates("2027-10", 20)
    const plan = FixedAssetRunEntity.plan(
      new FixedAssetRunChangeValue({ ...run("2027-10"), expected_revision: 0 }),
      candidates.filter((candidate) => candidate.asset.id === id),
      { journalEntryId: null, smeUsedYen: 0, remaining: false },
    )
    if (plan instanceof ApplicationError) {
      throw plan
    }
    return plan
  }
  const saved = async () =>
    await db.prepare("SELECT count(*) AS n FROM fixed_asset_run_revisions").first<number>("n")
  const over = await planned(late.id)
  expect(await repository.save(over, crypto.randomUUID(), null)).toBeInstanceOf(ConflictError)
  const plan = await planned(rack.id)
  await close("2027-10")
  expect(await repository.save(plan, crypto.randomUUID(), null)).toBeInstanceOf(ConflictError)
  expect(await saved()).toBe(1)
})

test("償却を記録した資産の取得価額は、償却累計額と備忘価額を下回らない額にだけ訂正し、その後も除却できる", async () => {
  const { send, listed, register, dispose } = await setup()
  await register()
  const rack = asset()
  expect((await send(assets, rack)).status).toBe(200)
  expect((await send(runs, run("2027-09"))).status).toBe(200)
  const corrected = { ...rack, expected_revision: 1, change: { ...rack.change, type: "corrected" } }
  const low = await send(assets, { ...corrected, acquisition_cost_yen: 40000 })
  expect(low.status).toBe(409)
  expect(await low.text()).toContain("fixed_asset_cost_below_depreciation")
  const lowest = { ...corrected, acquisition_cost_yen: 40001 }
  expect((await send(assets, lowest)).status).toBe(200)
  const disposed = await dispose(
    { ...lowest, expected_revision: 2 },
    {
      kind: "disposed",
      on: "2027-12-10",
      fiscal_year: fiscal2027,
      proceeds_yen: 0,
      reason: "Broken",
    },
  )
  expect(disposed.status).toBe(200)
  expect(await listed(rack.id)).toMatchObject({
    status: "disposed",
    disposal_result: { accumulated_yen: 40000, book_value_yen: 1, loss_yen: 1 },
  })
})

test("除却と売却は承認を受けて記録し、除却の月までの償却、売却の益と仕訳の下書きを固定し、締めた期間には記録しない", async () => {
  const { send, read, listed, register, close, dispose, approved } = await setup()
  await register()
  const rack = asset()
  expect((await send(assets, rack)).status).toBe(200)
  expect((await send(runs, run("2027-09"))).status).toBe(200)
  // 承認を受けずに除却を記録しない。
  const direct = await send(assets, {
    ...rack,
    expected_revision: 1,
    disposal: {
      kind: "sold",
      on: "2027-12-10",
      fiscal_year: fiscal2027,
      proceeds_yen: 350000,
      reason: "Sold",
    },
    change: { type: "disposed", application_number: 1 },
  })
  expect(direct.status).toBe(409)
  const sold = await dispose(rack, {
    kind: "sold",
    on: "2027-12-10",
    fiscal_year: fiscal2027,
    proceeds_yen: 350000,
    reason: "Sold to a buyer",
  })
  expect(sold.status).toBe(200)
  const record = await listed(rack.id)
  expect(record).toMatchObject({
    status: "sold",
    disposal_result: {
      catch_up: { from_month: "2027-10", to_month: "2027-12", amount_yen: 20000 },
      accumulated_yen: 60000,
      book_value_yen: 340000,
      gain_yen: 10000,
      loss_yen: 0,
    },
  })
  const entryId = (record.disposal_result as { journal_entry: { id: string } }).journal_entry.id
  const entries = await read<{ data: Json[] }>(`${journals}/entries?id=${entryId}`)
  expect(entries.data[0]).toMatchObject({
    entry_date: "2027-12-10",
    source: { context: "fixed_asset_disposal", record_id: rack.id, revision: 3 },
    lines: [
      { side: "debit", account_code: "650", amount_minor: 20000 },
      { side: "debit", account_code: "169", amount_minor: 40000 },
      { side: "debit", account_code: "100", amount_minor: 350000 },
      { side: "credit", account_code: "160", amount_minor: 400000 },
      { side: "credit", account_code: "710", amount_minor: 10000 },
    ],
  })
  const schedule = await read<{ records: Json[]; projection: Json[] }>(
    `${assets}/${rack.id}/schedule`,
  )
  expect(schedule.records.map((item) => item.source)).toEqual(["run", "disposal"])
  expect(schedule.projection).toEqual([])
  // 売却した資産には版を足さず、次の償却の候補にもしない。
  expect((await send(assets, { ...rack, expected_revision: 3, name: "After" })).status).toBe(409)

  const desk = asset({ name: "Desk" })
  expect((await send(assets, desk)).status).toBe(200)
  await close("2027-11")
  const requested = {
    ...desk,
    expected_revision: 1,
    disposal: {
      kind: "disposed",
      on: "2027-11-15",
      fiscal_year: fiscal2027,
      proceeds_yen: 0,
      reason: "Broken",
    },
    change: { type: "disposal_requested" },
  }
  expect((await send(assets, requested)).status).toBe(200)
  const closed = await send(assets, {
    ...requested,
    expected_revision: 2,
    change: { type: "disposed", application_number: await approved(desk.id) },
  })
  expect(closed.status).toBe(409)
  expect(await closed.text()).toContain("fixed_asset_period_closed")
  // 申請は取り下げられ、資産は使用中に戻る。
  expect(
    (
      await send(assets, {
        ...requested,
        expected_revision: 2,
        change: { type: "withdrawn" },
        disposal: null,
      })
    ).status,
  ).toBe(200)
  expect(await listed(desk.id)).toMatchObject({ status: "in_service", pending: null })
})

test("旧年度の照合結果と賦課期日当日の除却を申告資料の確認対象に分ける", async () => {
  const { send, read, listed, register, dispose } = await setup()
  await register()
  const old = asset({
    acquired_on: "1998-05-01",
    service_started_on: "1998-05-01",
    acquisition_cost_yen: 90000,
    method: "immediate",
    useful_life_years: null,
  })
  const missing = await send(assets, old)
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("fixed_asset_acquisition_fiscal_year_required")
  const year = { starts_on: "1998-04-01", ends_on: "1999-03-31" }
  expect((await send(assets, { ...old, acquisition_fiscal_year: year })).status).toBe(200)
  expect(await listed(old.id)).toMatchObject({
    acquisition_fiscal_year: year,
    rule_review: "historical_rule_unconfirmed",
  })
  const rack = asset()
  expect((await send(assets, rack)).status).toBe(200)
  const response = await dispose(rack, {
    kind: "disposed",
    on: "2028-01-01",
    fiscal_year: fiscal2027,
    proceeds_yen: 0,
    reason: "Broken",
  })
  expect(response.status, await response.clone().text()).toBe(200)
  expect(await read(`${assets}/property-tax?year=2028`)).toMatchObject({
    review_required: [
      { id: rack.id, reason: "disposed_on_assessment_date", disposed_on: "2028-01-01" },
    ],
    municipalities: [],
    excluded: { immediate: 1, lump_sum: 0 },
  })
})

test("償却資産の申告の材料は1月1日に持っていた資産を市町村ごとに並べ、読んだ版を監査に残す", async () => {
  const { send, read, register, dispose, db } = await setup()
  await register()
  const rack = asset()
  const press = asset({
    name: "Press",
    property_tax_class: "machinery",
    location: { municipality: "Another City", detail: null },
  })
  const sold = asset({ name: "Old rack" })
  const tool = asset({
    name: "Tool",
    method: "lump_sum",
    useful_life_years: null,
    acquisition_cost_yen: 150000,
  })
  const building = asset({ name: "Office", property_tax_class: null })
  for (const item of [rack, press, sold, tool, building]) {
    expect((await send(assets, item)).status).toBe(200)
  }
  expect(
    (
      await dispose(sold, {
        kind: "sold",
        on: "2027-12-10",
        fiscal_year: fiscal2027,
        proceeds_yen: 300000,
        reason: "Sold",
      })
    ).status,
  ).toBe(200)
  const result = await read<{
    as_of: string
    deadline: string
    municipalities: Array<{ municipality: string; assets: Json[] }>
    excluded: Json
    records?: unknown
  }>(`${assets}/property-tax?year=2028`)
  expect(result).toMatchObject({
    as_of: "2028-01-01",
    deadline: "2028-01-31",
    excluded: { immediate: 0, lump_sum: 1 },
    truncated: false,
  })
  expect(result.records).toBeUndefined()
  expect(
    result.municipalities.map((group) => [
      group.municipality,
      group.assets.map((item) => item.name),
    ]),
  ).toEqual([
    ["Another City", ["Press"]],
    ["Example City", ["Server rack"]],
  ])
  // 1月1日より後に取得した資産は、その年の申告に入らない。
  expect(
    (await read<{ municipalities: Json[] }>(`${assets}/property-tax?year=2027`)).municipalities,
  ).toEqual([])
  const audits = await db
    .prepare(
      "SELECT count(*) AS count FROM system_audit_events WHERE action = 'fixed_asset.records.read'",
    )
    .first<number>("count")
  expect(audits).toBeGreaterThan(0)
})

test("固定資産は備品の指定版と結び、二重計上と参照中の備品の削除を断る", async () => {
  const { call, send, listed, read } = await setup("journal,fixed-asset,equipment", [
    ...everything,
    "equipment:read",
    "equipment:write",
  ])
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    tag: "AP-1",
    kind: "equipment",
    action: "register",
    name: "Server rack",
    location: "Office",
    holder_id: null,
    due_on: null,
    reason: "New",
  }
  expect((await call("asset/equipment", item)).status).toBe(200)
  const equipment = { id: item.id, revision: 1 }
  const record = asset({ equipment })
  expect((await send(assets, asset({ equipment: { ...equipment, revision: 2 } }))).status).toBe(409)
  expect((await send(assets, record)).status).toBe(200)
  expect(await listed(record.id)).toMatchObject({ equipment })
  expect(await read(`${assets}?equipment_id=${item.id}`)).toMatchObject({
    data: [{ id: record.id, equipment }],
  })
  expect((await send(assets, asset({ equipment }))).status).toBe(409)
  expect(
    (
      await call(
        `asset/equipment/${item.id}?expected_revision=1`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
    ).status,
  ).toBe(409)
})
test("備品を読めないとき参照の書き込みと絞り込みを断る", async () => {
  const { call, send } = await setup("journal,fixed-asset,equipment")
  const equipment = { id: crypto.randomUUID(), revision: 1 }
  expect((await send(assets, asset({ equipment }))).status).toBe(403)
  expect((await call(`${assets}?equipment_id=${equipment.id}`)).status).toBe(403)
})

test("固定資産の表を導入していない環境で備品を削除できる", async () => {
  const { call, db } = await employedApiFixture(
    "/",
    "equipment,booking",
    ["equipment:read", "equipment:write"],
    0,
  )
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    tag: "FREE",
    kind: "equipment",
    action: "register",
    name: "Display",
    location: "Office",
    holder_id: null,
    due_on: null,
    reason: "New",
  }
  expect((await call("asset/equipment", item)).status).toBe(200)
  await db.prepare("DROP TABLE fixed_asset_revisions").run()
  expect(
    (
      await call(
        `asset/equipment/${item.id}?expected_revision=1`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
    ).status,
  ).toBe(200)
})
