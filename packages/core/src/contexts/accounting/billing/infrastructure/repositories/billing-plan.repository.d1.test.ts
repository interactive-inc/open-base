import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { ConflictError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { BillingPlanEntity } from "@open-base/core/accounting/billing/domain/entities/billing-plan.entity"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import { BillingPlanRepository } from "@open-base/core/accounting/billing/infrastructure/repositories/billing-plan.repository"
import { IsCounterpartyReferencedByBillingPlans } from "@open-base/core/accounting/billing/interface/queries/is-counterparty-referenced-by-billing-plans"
import { IsProjectReferencedByBillingPlans } from "@open-base/core/accounting/billing/interface/queries/is-project-referenced-by-billing-plans"
import {
  billed,
  billingLineOf,
  billingPlanOf,
} from "@open-base/core/accounting/billing/test/billing-plan.test-support"

type Fields = Parameters<typeof billingPlanOf>[0]

const page = { history: false, offset: 0, limit: 50 }

const planOf = (fields: ReturnType<typeof billingPlanOf>) =>
  new BillingPlanEntity({ version: new BillingPlanChangeValue(fields) })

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
      now: new Date("2027-04-30T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const plans = new BillingPlanRepository(context)

  /** 回の変え方を確かめずに、版を一つ保存する。 */
  const save = async (extra: Fields) => {
    const plan = billingPlanOf(extra)
    expect(await plans.save(planOf(plan), crypto.randomUUID())).toMatchObject({ id: plan.id })
    return plan
  }

  return { db, issued, context, plans, save }
}

test("相手、元の記録、請求する日、名前の一部で絞り、請求済みと割り振っていない額を付ける", async () => {
  const { plans, save } = await setup()
  const order = { type: "order" as const, id: crypto.randomUUID() }
  const website = await save({
    basis: order,
    lines: [
      billingLineOf(1, { ...billed, billing_on: "2027-04-30" }),
      billingLineOf(2, { billing_on: "2027-05-31" }),
      billingLineOf(3, { billing_on: "2027-04-01", status: "cancelled", due_on: null }),
      billingLineOf(4, { billing_on: null, amount_minor: 100000 }),
    ],
  })
  const support = await save({
    name: "Support",
    counterparty: { id: crypto.randomUUID(), revision: 1, name: "Sample Trading" },
    lines: [billingLineOf(1, { billing_on: "2027-04-30" })],
  })
  await save({
    ...support,
    expected_revision: 1,
    change: { type: "revised" },
    lines: [billingLineOf(1, { billing_on: "2027-06-30", due_on: null })],
  })

  const listOf = (query: Partial<Parameters<typeof plans.list>[0]>) =>
    plans.list({ ...page, ...query })
  const idsOf = async (query: Partial<Parameters<typeof plans.list>[0]>) =>
    (await listOf(query)).map((plan) => plan.id)
  expect((await idsOf({})).toSorted()).toEqual([website.id, support.id].toSorted())
  expect(await idsOf({ counterparty_id: support.counterparty.id })).toEqual([support.id])
  expect(await idsOf({ basis_id: order.id })).toEqual([website.id])
  expect(await idsOf({ basis_id: crypto.randomUUID() })).toEqual([])
  expect(await idsOf({ search: "WEBSITE" })).toEqual([website.id])
  expect(await idsOf({ search: "trading" })).toEqual([support.id])

  // 請求済みの回、取り消した回、日の決まっていない回は、請求する日で絞るときに数えない。直す前の版の日も数えない。
  expect(await idsOf({ billing_by: "2027-05-30" })).toEqual([])
  expect(await idsOf({ billing_by: "2027-05-31" })).toEqual([website.id])
  expect(await idsOf({ billing_by: "2027-06-30", basis_id: order.id })).toEqual([website.id])
  expect(await idsOf({ billing_by: "2027-06-30" })).toHaveLength(2)

  expect(await listOf({ id: website.id })).toMatchObject([
    { billed_minor: 300000, unscheduled_minor: 300000, fully_billed: false },
  ])
  expect(await listOf({ id: support.id, history: true })).toMatchObject([
    { revision: 2, lines: [{ billing_on: "2027-06-30" }] },
    { revision: 1, lines: [{ billing_on: "2027-04-30" }] },
  ])
})

test("同じ元の記録の予定は一つだけで、元の記録の無い予定はいくつでも置ける", async () => {
  const { plans, save } = await setup()
  const basis = { type: "project" as const, id: crypto.randomUUID() }
  const plan = await save({ basis })
  await save({ ...plan, expected_revision: 1, change: { type: "revised" } })
  await save({})
  await save({})
  // 種類の違う記録は、識別子が同じでも別の元の記録とみなす。
  await save({ basis: { ...basis, type: "contract" } })

  const isTaken = (extra: Fields) =>
    plans.isBasisTaken(new BillingPlanChangeValue(billingPlanOf(extra)))
  expect(await isTaken({ basis })).toBe(true)
  expect(await isTaken({ basis: { ...basis, type: "order" } })).toBe(false)
  expect(await isTaken({ basis: null })).toBe(false)

  // 確かめた後に同時に届いた登録は、索引が断る。
  expect(await plans.save(planOf(billingPlanOf({ basis })), crypto.randomUUID())).toMatchObject({
    constructor: ConflictError,
    code: "catalog_write_conflict",
  })
})

test("取引先と案件からの参照を、消す前に答える", async () => {
  const { context, save } = await setup()
  const basis = { type: "project" as const, id: crypto.randomUUID() }
  const plan = await save({ basis })
  const contract = { type: "contract" as const, id: crypto.randomUUID() }
  await save({ basis: contract })

  const isCounterpartyReferenced = (counterpartyId: string) =>
    new IsCounterpartyReferencedByBillingPlans(context).execute({ counterpartyId })
  const isProjectReferenced = (projectId: string) =>
    new IsProjectReferencedByBillingPlans(context).execute({ projectId })
  expect(await isCounterpartyReferenced(plan.counterparty.id)).toBe(true)
  expect(await isCounterpartyReferenced(crypto.randomUUID())).toBe(false)
  expect(await isProjectReferenced(basis.id)).toBe(true)
  expect(await isProjectReferenced(contract.id)).toBe(false)
})

test("取引先と元の記録の予定は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, plans, save } = await setup()
  const basis = { type: "project" as const, id: crypto.randomUUID() }
  const plan = await save({ basis })

  const plansOf = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    expect(issued).toHaveLength(1)
    const query = issued[0] ?? ""
    const explained = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => plan.id))
      .all<{ detail: string }>()
    const details = explained.results.map((row) => row.detail).join("\n")
    expect(details).not.toMatch(/SCAN (current|billing_plan_revisions)/)
    return details
  }

  for (const run of [
    () => plans.list({ ...page, counterparty_id: plan.counterparty.id, search: "Website" }),
    () =>
      new IsCounterpartyReferencedByBillingPlans(context).execute({
        counterpartyId: plan.counterparty.id,
      }),
  ]) {
    expect(await plansOf(run)).toContain("USING INDEX billing_plan_counterparty")
  }
  for (const run of [
    () => plans.list({ ...page, basis_id: basis.id, billing_by: "2027-04-30" }),
    () => plans.isBasisTaken(new BillingPlanChangeValue(plan)),
    () => new IsProjectReferencedByBillingPlans(context).execute({ projectId: basis.id }),
  ]) {
    expect(await plansOf(run)).toMatch(/USING (COVERING )?INDEX billing_plan_basis_once/)
  }
})
