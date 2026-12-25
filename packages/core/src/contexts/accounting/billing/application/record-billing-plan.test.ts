import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordBillingPlan } from "@open-base/core/accounting/billing/application/record-billing-plan"
import { BillingPlanEntity } from "@open-base/core/accounting/billing/domain/entities/billing-plan.entity"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import { BillingPlanRepository } from "@open-base/core/accounting/billing/infrastructure/repositories/billing-plan.repository"
import {
  billed,
  billingLineOf,
  billingPlanOf,
} from "@open-base/core/accounting/billing/test/billing-plan.test-support"

type Fields = ReturnType<typeof billingPlanOf>

type Props = Parameters<RecordBillingPlan["execute"]>[0]

const planOf = (fields: Fields) =>
  new BillingPlanEntity({ version: new BillingPlanChangeValue(fields) })

function record(state: { latest?: Fields; replay?: Fields; isBasisTaken?: boolean } = {}) {
  const saved: BillingPlanEntity[] = []
  const billingPlanRepository = repositoryFake(BillingPlanRepository, {
    load: async () => ({
      replay: state.replay ? planOf(state.replay) : null,
      latest: state.latest ? planOf(state.latest) : null,
    }),
    isBasisTaken: async () => state.isBasisTaken ?? false,
    save: async (plan: BillingPlanEntity) => {
      saved.push(plan)
      return { id: plan.id, revision: plan.revision }
    },
  })
  const useCase = new RecordBillingPlan(unitContext, { billingPlanRepository })
  return {
    saved,
    execute: (fields: Fields, extra: Partial<Props> = {}) =>
      useCase.execute({
        ...fields,
        key: "key",
        today: "2027-04-30",
        isCounterpartyCurrent: true,
        isBasisUsable: true,
        ...extra,
      }),
  }
}

const refused = (code: string) => ({ constructor: ConflictError, code })

test("最初の版は、相手の名前が最新で、元の記録が使えて、同じ元の記録の予定が無いときだけ受ける", async () => {
  const plan = billingPlanOf({ basis: { type: "order", id: crypto.randomUUID() } })
  const { saved, execute } = record()
  expect(await execute(plan)).toEqual({ id: plan.id, revision: 1 })
  expect(saved).toHaveLength(1)

  expect(await execute(plan, { isCounterpartyCurrent: false })).toMatchObject(
    refused("billing_plan_counterparty_outdated"),
  )
  expect(await execute(plan, { isBasisUsable: false })).toMatchObject(
    refused("billing_plan_basis_unavailable"),
  )
  expect(await record({ isBasisTaken: true }).execute(plan)).toMatchObject(
    refused("billing_plan_basis_taken"),
  )
  // 予定そのものの誤りは、参照先の誤りより先に答える。
  expect(
    await execute({ ...plan, total_minor: 1 }, { isCounterpartyCurrent: false }),
  ).toMatchObject(refused("billing_plan_total_exceeded"))
  expect(saved).toHaveLength(1)
})

test("後の版では元の記録を確かめ直さず、相手は名前か版を替えるときだけ確かめる", async () => {
  const latest = billingPlanOf({
    basis: { type: "order", id: crypto.randomUUID() },
    lines: [billingLineOf(1)],
  })
  const next = { ...latest, expected_revision: 1, reason: "Next" }
  const gone = { isCounterpartyCurrent: false, isBasisUsable: false }
  const { saved, execute } = record({ latest, isBasisTaken: true })
  expect(
    await execute({ ...next, change: { type: "billed" }, lines: [billingLineOf(1, billed)] }, gone),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(await execute({ ...next, change: { type: "revised" } }, gone)).toMatchObject({
    revision: 2,
  })
  expect(saved).toHaveLength(2)

  const renamed = {
    ...next,
    change: { type: "revised" as const },
    counterparty: { ...latest.counterparty, revision: 2, name: "Example Group" },
  }
  expect(await execute(renamed, gone)).toMatchObject(refused("billing_plan_counterparty_outdated"))
  expect(await execute(renamed)).toMatchObject({ revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = billingPlanOf()
  const { saved, execute } = record({ replay, latest: { ...replay, expected_revision: 4 } })
  expect(await execute(replay, { isCounterpartyCurrent: false })).toEqual({
    id: replay.id,
    revision: 1,
  })
  // 回の並び順だけが違う要求は、同じ内容とみなす。
  expect(await execute({ ...replay, lines: replay.lines.toReversed() })).toEqual({
    id: replay.id,
    revision: 1,
  })
  expect(await execute({ ...replay, total_minor: 1000001 })).toMatchObject(
    refused("idempotency_key_reused"),
  )
  expect(saved).toEqual([])
})
