import { ApplicationError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import { IsReferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/is-referenced-by-opportunities"
import { ReadCampaignOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-campaign-opportunities"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { sql } from "drizzle-orm"

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )
  /** 照会の実行計画の段を返す。 */
  const planOf = async (query: string) =>
    (
      await db
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .bind(...Array.from(query.matchAll(/\?/g), () => 1))
        .all<{ detail: string }>()
    ).results.map((step) => step.detail)
  return { db, issued, context, planOf }
}

const stageOf = (outcome: "open" | "won" | "lost", probability: number) =>
  new OpportunityStageEntity({
    version: new OpportunityStageChangeValue({
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "First meeting",
      outcome,
      probability,
      position: 1,
      status: "active",
    }),
  })

const stage = stageOf("open", 10)

test("段階と担当で絞る一覧、期間の見込み、段階を消す前の確かめは、商談の全件を読まずに索引で引く", async () => {
  const { issued, context, planOf } = await setup()
  for (const [condition, index] of [
    [{ stage_id: stage.id }, "opportunity_stage"],
    [{ owner_employee_id: "employee:1" }, "opportunity_owner"],
    [{ organization_unit_id: "unit:1" }, "opportunity_organization_unit"],
  ] as const) {
    await new OpportunityRepository(context).list({
      ...condition,
      history: false,
      offset: 0,
      limit: 50,
    })
    expect(await planOf(issued.at(-1)!)).toContain(`SEARCH current USING INDEX ${index} (<expr>=?)`)
  }
  await new ReadForecastOpportunities(context).execute({
    range: { from: "2027-04-01", to: "2027-06-30" },
    assignee: null,
  })
  expect(await planOf(issued.at(-1)!)).toContain(
    "SEARCH current USING INDEX opportunity_close_on (<expr>>? AND <expr><?)",
  )
  expect(
    await planOf(
      "SELECT 1 FROM opportunity_catalog_revisions opportunity WHERE json_extract(opportunity.snapshot_json, '$.stage_id') = 'x'",
    ),
  ).toEqual(["SEARCH opportunity USING INDEX opportunity_stage (<expr>=?)"])
})

test("取り消した商談だけの一覧は、取り消した版だけの索引で引く", async () => {
  const { issued, context, planOf } = await setup()
  await new OpportunityRepository(context).list({
    status: "cancelled",
    history: false,
    offset: 0,
    limit: 50,
  })
  expect((await planOf(issued.at(-1)!)).join("\n")).toMatch(
    /(SCAN|SEARCH) current USING INDEX opportunity_cancelled/,
  )
})

test("リードとキャンペーンで絞る一覧、それらを消す前の確かめ、キャンペーンの集計は、商談の全件を読まずに索引で引く", async () => {
  const { issued, context, planOf } = await setup()
  const page = { history: false, offset: 0, limit: 50 }
  const repository = new OpportunityRepository(context)
  await repository.list({ ...page, lead_id: "x" })
  expect(await planOf(issued.at(-1)!)).toContain(
    "SEARCH current USING INDEX opportunity_lead (<expr>=?)",
  )
  await repository.list({ ...page, campaigns: sql`SELECT ${"x"} AS id` })
  expect(await planOf(issued.at(-1)!)).toContain(
    "SEARCH current USING INDEX opportunity_campaign (<expr>=?)",
  )
  for (const type of ["lead", "campaign"] as const) {
    await new IsReferencedByOpportunities(context).execute({ type, id: "x" })
    expect(await planOf(issued.at(-1)!)).toContain(
      `SEARCH current USING INDEX opportunity_${type} (<expr>=?)`,
    )
  }
  await new ReadCampaignOpportunities(context).execute({
    campaigns: sql`SELECT ${"x"} AS root, ${"x"} AS id`,
  })
  const plan = (await planOf(issued.at(-1)!)).join("\n")
  expect(plan).toContain("SEARCH current USING INDEX opportunity_campaign (<expr>=?)")
  expect(plan).toMatch(/SEARCH stage USING INDEX \S+ \(record_id=\? AND revision=\?\)/)
})

test("キャンペーンごとに、最新の版がそこを指す商談の数と額を終わりの種類で分け、桁があふれる額でも返す", async () => {
  const { db, context } = await setup()
  const [won, lost] = [stageOf("won", 100), stageOf("lost", 0)]
  for (const item of [stage, won, lost]) {
    await new OpportunityStageRepository(context).save(item, crypto.randomUUID())
  }
  const repository = new OpportunityRepository(context)
  const [spring, summer, none] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
  const save = async (
    extra: Pick<
      ConstructorParameters<typeof OpportunityChangeValue>[0],
      "stage_id" | "campaign_id" | "amount_yen" | "status"
    > &
      Readonly<{ id?: string; expected_revision?: number }>,
  ) => {
    const command = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Example",
      customer_id: crypto.randomUUID(),
      close_on: "2027-04-01",
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
      ...extra,
    }
    const opportunity = new OpportunityEntity({ version: new OpportunityChangeValue(command) })
    await repository.save(opportunity, crypto.randomUUID())
    return command
  }
  await save({ stage_id: stage.id, campaign_id: spring, amount_yen: 100 })
  await save({ stage_id: stage.id, campaign_id: spring, amount_yen: null })
  await save({ stage_id: lost.id, campaign_id: spring, amount_yen: 5 })
  await save({ stage_id: won.id, campaign_id: null, amount_yen: 7 })
  const moved = await save({ stage_id: won.id, campaign_id: spring, amount_yen: 1000 })
  await save({ ...moved, expected_revision: 1, campaign_id: summer })
  await save({ stage_id: stage.id, campaign_id: spring, amount_yen: 9, status: "cancelled" })

  const read = () =>
    new ReadCampaignOpportunities(context).execute({
      campaigns: sql`SELECT value AS root, value AS id FROM json_each(${JSON.stringify([spring, summer, none])})`,
    })
  const nothing = {
    open: 0,
    open_amount_yen: 0,
    won: 0,
    won_amount_yen: 0,
    lost: 0,
    lost_amount_yen: 0,
  }
  expect(Object.fromEntries(await read())).toEqual({
    [spring]: { ...nothing, open: 2, open_amount_yen: 100, lost: 1, lost_amount_yen: 5 },
    [summer]: { ...nothing, won: 1, won_amount_yen: 1000 },
    [none]: nothing,
  })
  const references = new IsReferencedByOpportunities(context)
  expect(await references.execute({ type: "campaign", id: summer })).toBe(true)
  expect(await references.execute({ type: "campaign", id: none })).toBe(false)
  expect(await references.execute({ type: "lead", id: spring })).toBe(false)

  // 一件ずつは受ける額でも、合計は64ビットの整数に入らないことがある。
  const largest = await save({
    stage_id: stage.id,
    campaign_id: none,
    amount_yen: Number.MAX_SAFE_INTEGER,
  })
  await db
    .prepare(
      `WITH RECURSIVE counter(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM counter WHERE n < 1024),
        copied AS (SELECT n, printf('00000000-0000-4000-8000-%012d', n) AS id FROM counter)
      INSERT INTO opportunity_catalog_revisions(record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
      SELECT copied.id, 1, source.actor_account_id, source.request_id, copied.id, source.recorded_at, json_set(source.snapshot_json, '$.id', copied.id)
      FROM copied JOIN opportunity_catalog_revisions source ON source.record_id = ?`,
    )
    .bind(largest.id)
    .run()
  const total = (await read()).get(none)
  expect(total).toMatchObject({ open: 1025 })
  expect(total?.open_amount_yen).toBeGreaterThan(2 ** 63 - 2 ** 53)
})

test("確かめた後に消された段階を指す商談は、データベースが断る", async () => {
  const { context } = await setup()
  const stages = new OpportunityStageRepository(context)
  expect(await stages.save(stage, crypto.randomUUID())).toEqual({ id: stage.id, revision: 1 })
  const opportunity = OpportunityEntity.open(
    new OpportunityChangeValue({
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Example",
      customer_id: null,
      stage_id: stage.id,
      close_on: null,
      amount_yen: null,
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
    }),
    stage,
  )
  if (opportunity instanceof ApplicationError) {
    throw opportunity
  }
  expect(await stages.delete({ id: stage.id, expected_revision: 1 })).toMatchObject({
    deleted_revisions: 1,
  })
  expect(
    await new OpportunityRepository(context).save(opportunity, crypto.randomUUID()),
  ).toMatchObject({ code: "catalog_write_conflict" })
})
