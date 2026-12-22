import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  type BudgetContext,
  type BudgetSnapshot,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
import {
  approvalFor,
  approver,
  draftOf,
  drafter,
  sales,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"

const context = (extra: Partial<BudgetContext> = {}): BudgetContext => ({
  accountId: drafter,
  approval: null,
  organizationUnit: null,
  others: [],
  ...extra,
})

function saved(
  previous: BudgetSnapshot | null,
  command: Readonly<BudgetChangeValue>,
  extra: Partial<BudgetContext> = {},
) {
  const entity = BudgetEntity.change(previous, command, context(extra))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}

const next = (
  previous: BudgetSnapshot,
  extra: Partial<BudgetChangeValue>,
): Readonly<BudgetChangeValue> => ({
  ...BudgetEntity.commandOf(previous),
  expected_revision: previous.expected_revision + 1,
  ...extra,
})

/** 下書きを承認に回し、承認を受けて確定した版。 */
function confirmed(draft: BudgetSnapshot, extra: Partial<BudgetContext> = {}) {
  const payload = BudgetEntity.approvalPayloadOf(draft)!
  return saved(draft, next(draft, { change: { type: "confirmed", application_number: 7 } }), {
    accountId: approver,
    approval: approvalFor(payload),
    ...extra,
  })
}

describe("下書き", () => {
  test("最初の版は下書きだけで、記録した人と合計を残し、承認に回す本文を作る", () => {
    const draft = saved(null, draftOf())
    expect(draft).toMatchObject({
      status: "draft",
      drafted_by: drafter,
      total_yen: 2250000,
      confirmation: null,
    })
    expect(BudgetEntity.approvalPayloadOf(draft)).toEqual({
      budget_action: "confirm",
      budget_record_id: draft.id,
      budget_record_revision: 1,
      budget_terms: JSON.stringify({
        title: "Fiscal 2027 budget",
        fiscal_year: "2027-04..2028-03",
        scope: "company",
        lines: 3,
        total_yen: 2250000,
      }),
    })
    const confirming = draftOf({ change: { type: "confirmed", application_number: 7 } })
    expect(BudgetEntity.change(null, confirming, context())).toMatchObject({
      constructor: ConflictError,
      code: "invalid_budget_transition",
    })
    expect(BudgetEntity.change(null, draftOf({ expected_revision: 1 }), context())).toMatchObject({
      constructor: ConflictError,
      code: "budget_revision_conflict",
    })
  })

  test("年度と組織の単位は最初の版から変えず、古い版を前提にした版は競合にする", () => {
    const draft = saved(null, draftOf())
    const year = { starts_month: "2027-04", ends_month: "2028-02" }
    expect(BudgetEntity.change(draft, next(draft, { fiscal_year: year }), context())).toMatchObject(
      { constructor: ConflictError, code: "invalid_budget_transition" },
    )
    const scope = { kind: "organization" as const, organization_id: unitId }
    expect(BudgetEntity.change(draft, next(draft, { scope }), context())).toMatchObject({
      constructor: ConflictError,
      code: "invalid_budget_transition",
    })
    expect(
      BudgetEntity.change(draft, { ...next(draft, {}), expected_revision: 0 }, context()),
    ).toMatchObject({ constructor: ConflictError, code: "budget_revision_conflict" })
    expect(saved(draft, next(draft, { title: "Revised" }))).toMatchObject({ status: "draft" })
  })

  test("同じ組織の単位で年度が重なる、取り消していない予算があれば最初の版を拒否する", () => {
    const other = saved(
      null,
      draftOf({ fiscal_year: { starts_month: "2027-01", ends_month: "2027-12" } }),
    )
    expect(BudgetEntity.change(null, draftOf(), context({ others: [other] }))).toMatchObject({
      constructor: ConflictError,
      code: "budget_period_taken",
    })
    const cancelled = saved(other, next(other, { change: { type: "cancelled" } }))
    expect(BudgetEntity.change(null, draftOf(), context({ others: [cancelled] }))).toBeInstanceOf(
      BudgetEntity,
    )
    const unit = draftOf({ scope: { kind: "organization", organization_id: unitId } })
    expect(BudgetEntity.change(null, unit, context({ others: [other] }))).toBeInstanceOf(
      BudgetEntity,
    )
  })

  test("明細の月が年度の外か、同じ科目と月の明細が二つあれば受け付けない", () => {
    const outside = draftOf({ lines: [{ account_id: sales, month: "2028-04", amount_yen: 1 }] })
    expect(BudgetChangeValue.schema.safeParse(outside).success).toBe(false)
    const twice = draftOf({
      lines: [
        { account_id: sales, month: "2027-04", amount_yen: 1 },
        { account_id: sales, month: "2027-04", amount_yen: 2 },
      ],
    })
    expect(BudgetChangeValue.schema.safeParse(twice).success).toBe(false)
    const long = draftOf({ fiscal_year: { starts_month: "2027-04", ends_month: "2028-04" } })
    expect(BudgetChangeValue.schema.safeParse(long).success).toBe(false)
    const fraction = draftOf({ lines: [{ account_id: sales, month: "2027-04", amount_yen: 1.5 }] })
    expect(BudgetChangeValue.schema.safeParse(fraction).success).toBe(false)
  })

  test("合計が安全な整数を超える予算は記録しない", () => {
    const huge = draftOf({
      lines: [
        { account_id: sales, month: "2027-04", amount_yen: Number.MAX_SAFE_INTEGER },
        { account_id: sales, month: "2027-05", amount_yen: 1 },
      ],
    })
    expect(BudgetEntity.change(null, huge, context())).toMatchObject({
      constructor: ConflictError,
      code: "budget_amount_out_of_range",
    })
  })
})

describe("確定と補正", () => {
  test("直前の下書きの版に結び付いた承認でだけ確定し、内容を変えない", () => {
    const draft = saved(null, draftOf())
    const payload = BudgetEntity.approvalPayloadOf(draft)!
    const confirm = next(draft, { change: { type: "confirmed", application_number: 7 } })
    expect(BudgetEntity.change(draft, confirm, context())).toMatchObject({
      constructor: ConflictError,
      code: "budget_approval_invalid",
    })
    expect(
      BudgetEntity.change(
        draft,
        confirm,
        context({ approval: approvalFor(payload, { number: 8 }) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "budget_approval_invalid" })
    const stale = approvalFor({ ...payload, budget_record_revision: 2 })
    expect(BudgetEntity.change(draft, confirm, context({ approval: stale }))).toMatchObject({
      constructor: ConflictError,
      code: "budget_approval_invalid",
    })
    const changed = { ...confirm, title: "Changed while confirming" }
    expect(
      BudgetEntity.change(draft, changed, context({ approval: approvalFor(payload) })),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_budget_transition" })
    const result = confirmed(draft)
    expect(result).toMatchObject({
      status: "confirmed",
      drafted_by: drafter,
      confirmation: { revision: 2, application_number: 7, organization_unit: null },
    })
    expect(BudgetEntity.approvalPayloadOf(result)).toBeNull()
    const twice = next(result, { change: { type: "confirmed", application_number: 7 } })
    expect(
      BudgetEntity.change(result, twice, context({ approval: approvalFor(payload) })),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_budget_transition" })
  })

  test("補正の下書きは前の確定の版を残し、承認を受けて確定すると新しい版が有効になる", () => {
    const first = confirmed(saved(null, draftOf()))
    const amendment = saved(first, next(first, { change: { type: "drafted" }, title: "Amended" }), {
      accountId: approver,
    })
    expect(amendment).toMatchObject({
      status: "draft",
      drafted_by: approver,
      confirmation: { revision: 2 },
    })
    const payload = BudgetEntity.approvalPayloadOf(amendment)!
    expect(payload.budget_record_revision).toBe(3)
    const second = saved(
      amendment,
      next(amendment, { change: { type: "confirmed", application_number: 9 } }),
      { approval: approvalFor(payload, { number: 9, author: approver, decider: drafter }) },
    )
    expect(second.confirmation).toEqual({
      revision: 4,
      application_number: 9,
      organization_unit: null,
    })
  })

  test("組織の単位の予算は、確定する日の組織の単位の版を固定する", () => {
    const scope = { kind: "organization" as const, organization_id: unitId }
    const draft = saved(null, draftOf({ scope }))
    const command = draftOf({ scope })
    expect(BudgetEntity.requiresOrganizationUnit(null, command)).toBe(true)
    expect(BudgetEntity.requiresOrganizationUnit(draft, next(draft, {}))).toBe(false)
    const payload = BudgetEntity.approvalPayloadOf(draft)!
    const confirm = next(draft, { change: { type: "confirmed", application_number: 7 } })
    expect(BudgetEntity.requiresOrganizationUnit(draft, confirm)).toBe(true)
    expect(
      BudgetEntity.change(draft, confirm, context({ approval: approvalFor(payload) })),
    ).toMatchObject({ constructor: ConflictError, code: "budget_organization_unavailable" })
    expect(
      BudgetEntity.change(
        draft,
        confirm,
        context({ approval: approvalFor(payload), organizationUnit: unitOf(crypto.randomUUID()) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "budget_organization_unavailable" })
    expect(
      confirmed(draft, { organizationUnit: unitOf() }).confirmation?.organization_unit,
    ).toEqual(unitOf())
  })
})

describe("取消", () => {
  test("一度も確定していない下書きだけを内容を変えずに取り消し、取り消した予算には版を足さない", () => {
    const draft = saved(null, draftOf())
    expect(
      BudgetEntity.change(
        draft,
        next(draft, { change: { type: "cancelled" }, lines: [] }),
        context(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_budget_transition" })
    const cancelled = saved(draft, next(draft, { change: { type: "cancelled" } }))
    expect(cancelled.status).toBe("cancelled")
    expect(
      BudgetEntity.change(cancelled, next(cancelled, { change: { type: "drafted" } }), context()),
    ).toMatchObject({ constructor: ConflictError, code: "budget_cancelled" })
    const first = confirmed(saved(null, draftOf()))
    const amendment = saved(first, next(first, { change: { type: "drafted" } }))
    expect(
      BudgetEntity.change(first, next(first, { change: { type: "cancelled" } }), context()),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_budget_transition" })
    expect(
      BudgetEntity.change(amendment, next(amendment, { change: { type: "cancelled" } }), context()),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_budget_transition" })
  })
})
