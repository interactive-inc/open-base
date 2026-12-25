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
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"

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

const stage = new OpportunityStageEntity({
  version: new OpportunityStageChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "First meeting",
    outcome: "open",
    probability: 10,
    position: 1,
    status: "active",
  }),
})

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
