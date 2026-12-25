import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"
import { CreditLimitRepository } from "@open-base/core/external/credit-limit/infrastructure/repositories/credit-limit.repository"
import { IsCounterpartyReferencedByCreditLimits } from "@open-base/core/external/credit-limit/interface/queries/is-counterparty-referenced-by-credit-limits"
import { ReadEffectiveCreditLimits } from "@open-base/core/external/credit-limit/interface/queries/read-effective-credit-limits"
import {
  creditLimitOf,
  requester,
} from "@open-base/core/external/credit-limit/test/credit-limit.test-support"

type Fields = Parameters<typeof creditLimitOf>[0]

const page = { history: false, offset: 0, limit: 50 }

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

  const contextAt = (now: string) =>
    withRevisionAccess(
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
        now: new Date(now),
        disclose: async () => {},
        audit: () => [],
      },
    )

  const context = contextAt("2027-04-01T00:00:00.000Z")

  /** 状態の移り変わりを確かめずに、版を一つ保存する。 */
  const save = async (extra: Fields, options: { requestedBy?: string; at?: string } = {}) => {
    const limit = creditLimitOf(extra)
    expect(
      await new CreditLimitRepository(options.at ? contextAt(options.at) : context).save(
        new CreditLimitEntity({
          version: new CreditLimitChangeValue(limit),
          requestedBy: options.requestedBy ?? requester,
        }),
        crypto.randomUUID(),
      ),
    ).toMatchObject({ id: limit.id })
    return limit
  }

  return { db, issued, context, limits: new CreditLimitRepository(context), save }
}

test("取引先、状態、申請した人、取引先の名前の一部で絞り、申請の版だけに承認の本文を付ける", async () => {
  const { limits, save } = await setup()
  const other = crypto.randomUUID()
  const request = await save({ counterparty_name: "Example Holdings" })
  const decided = await save({ counterparty_name: "Sample Trading" }, { requestedBy: other })
  await save({ ...decided, expected_revision: 1, status: "approved" }, { requestedBy: other })

  const listOf = (query: Partial<Parameters<typeof limits.list>[0]>) =>
    limits.list({ ...page, ...query })
  const idsOf = async (query: Partial<Parameters<typeof limits.list>[0]>) =>
    (await listOf(query)).map((limit) => limit.id)
  expect(await idsOf({ counterparty_id: request.counterparty_id })).toEqual([request.id])
  expect(await idsOf({ status: "approved" })).toEqual([decided.id])
  expect(await idsOf({ status: "requested" })).toEqual([request.id])
  expect(await idsOf({ requested_by: other })).toEqual([decided.id])
  expect(await idsOf({ requested_by: other, id: request.id, history: true })).toEqual([])
  expect(await idsOf({ search: "HOLDINGS" })).toEqual([request.id])
  expect(await idsOf({ search: "1000000" })).toEqual([])

  expect(await listOf({ id: request.id })).toMatchObject([
    {
      requested_by: requester,
      approval_payload: {
        credit_limit_id: request.id,
        credit_limit_revision: 1,
        currency: "JPY",
        limit_minor: 1000000,
      },
    },
  ])
  expect(await listOf({ id: decided.id, history: true })).toMatchObject([
    { revision: 2, approval_payload: null },
    { revision: 1, approval_payload: { credit_limit_revision: 1 } },
  ])
})

test("決まっていない別の申請は、取引先と通貨が同じものだけを数える", async () => {
  const { limits, save } = await setup()
  const request = await save({})
  const hasPending = (extra: Fields) =>
    limits.hasPending(new CreditLimitChangeValue({ ...request, id: crypto.randomUUID(), ...extra }))
  expect(await hasPending({})).toBe(true)
  expect(await hasPending({ id: request.id })).toBe(false)
  expect(await hasPending({ currency: "USD" })).toBe(false)
  expect(await hasPending({ counterparty_id: crypto.randomUUID() })).toBe(false)
  await save({ ...request, expected_revision: 1, status: "withdrawn" })
  expect(await hasPending({})).toBe(false)
})

test("その日に効いている限度額を、承認された決定から通貨ごとに一つ返す", async () => {
  const { context, save } = await setup()
  const counterparty_id = crypto.randomUUID()
  const decide = (extra: Fields, at?: string) =>
    save({ counterparty_id, status: "approved", ...extra }, { at })
  const first = await decide({ effective_on: "2027-04-01", limit_minor: 100 })
  const second = await decide({ effective_on: "2027-10-01", review_on: null, limit_minor: 0 })
  const dollars = await decide({ effective_on: "2027-05-01", currency: "USD", limit_minor: 5 })
  // 申請しただけの額、取り下げた額、ほかの取引先の額は効かない。
  await save({ counterparty_id, effective_on: "2027-04-02" })
  await save({ counterparty_id, effective_on: "2027-04-02", status: "withdrawn" })
  await save({ effective_on: "2027-04-02", status: "approved" })

  const effectiveOn = (on: string) =>
    new ReadEffectiveCreditLimits(context).execute({ counterpartyId: counterparty_id, on })
  expect(await effectiveOn("2027-03-31")).toEqual([])
  expect(await effectiveOn("2027-04-01")).toEqual([
    {
      id: first.id,
      revision: 1,
      currency: "JPY",
      limit_minor: 100,
      effective_on: "2027-04-01",
      review_on: "2028-03-31",
    },
  ])
  // 見直す日を過ぎても、次の決定まで効き続ける。
  expect((await effectiveOn("2027-09-30")).map((limit) => limit.id)).toEqual([first.id, dollars.id])
  expect(await effectiveOn("2030-01-01")).toMatchObject([
    { id: second.id, limit_minor: 0, review_on: null },
    { id: dollars.id },
  ])

  // 同じ日に効く決定が二つあれば、後から記録した方にする。
  const later = await decide(
    { effective_on: "2027-10-01", limit_minor: 300 },
    "2027-04-02T00:00:00.000Z",
  )
  expect((await effectiveOn("2027-10-01"))[0]).toMatchObject({ id: later.id, limit_minor: 300 })
})

test("取引先の決定と申請は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, limits, save } = await setup()
  const limit = await save({})
  issued.length = 0
  await limits.list({
    ...page,
    counterparty_id: limit.counterparty_id,
    status: "requested",
    requested_by: requester,
    search: "Example",
  })
  await limits.hasPending(new CreditLimitChangeValue(limit))
  await new IsCounterpartyReferencedByCreditLimits(context).execute({
    counterpartyId: limit.counterparty_id,
  })
  await new ReadEffectiveCreditLimits(context).execute({
    counterpartyId: limit.counterparty_id,
    on: "2027-04-01",
  })
  expect(issued).toHaveLength(4)

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => limit.counterparty_id))
      .all<{ detail: string }>()
    const details = plan.results.map((row) => row.detail).join("\n")
    expect(details).toContain("USING INDEX credit_limit_counterparty")
    expect(details).not.toMatch(/SCAN (current|credit_limit_revisions)/)
  }
})
