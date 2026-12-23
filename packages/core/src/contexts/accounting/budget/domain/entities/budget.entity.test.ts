import { ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  approvalFor,
  approver,
  confirmedOf,
  draftOf,
  drafter,
  nextOf,
  openOf,
  sales,
  savedOf,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"

const context = { accountId: drafter, approval: null, organizationUnit: null }
const conflict = (code: string) => ({ constructor: ConflictError, code })
const organization = { kind: "organization" as const, organization_id: unitId }

describe("下書き", () => {
  test("最初の版は下書きだけで、記録した人と合計を残し、承認に回す本文を作る", () => {
    const draft = openOf()
    expect(draft).toMatchObject({
      status: "draft",
      draftedBy: drafter,
      totalYen: 2250000,
      confirmation: null,
      isDeletable: true,
    })
    expect(draft.approvalPayload).toEqual({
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
    const first = { accountId: drafter, others: [] }
    const confirming = draftOf({ change: { type: "confirmed", application_number: 7 } })
    expect(BudgetEntity.open(confirming, first)).toMatchObject(
      conflict("invalid_budget_transition"),
    )
    expect(BudgetEntity.open(draftOf({ expected_revision: 1 }), first)).toMatchObject(
      conflict("budget_revision_conflict"),
    )
  })

  test("年度と組織の単位は最初の版から変えず、古い版を前提にした版は競合にする", () => {
    const draft = openOf()
    const year = { starts_month: "2027-04", ends_month: "2028-02" }
    expect(draft.change(nextOf(draft, { fiscal_year: year }), context)).toMatchObject(
      conflict("invalid_budget_transition"),
    )
    expect(draft.change(nextOf(draft, { scope: organization }), context)).toMatchObject(
      conflict("invalid_budget_transition"),
    )
    expect(draft.change(nextOf(draft, { expected_revision: 0 }), context)).toMatchObject(
      conflict("budget_revision_conflict"),
    )
    expect(savedOf(draft.change(nextOf(draft, { title: "Revised" }), context)).status).toBe("draft")
  })

  test("同じ組織の単位で年度が重なる、取り消していない予算があれば最初の版を拒否する", () => {
    const other = openOf(
      draftOf({ fiscal_year: { starts_month: "2027-01", ends_month: "2027-12" } }),
    )
    const open = (command: ReturnType<typeof draftOf>, taken: BudgetEntity) =>
      BudgetEntity.open(command, { accountId: drafter, others: [taken] })
    expect(open(draftOf(), other)).toMatchObject(conflict("budget_period_taken"))
    const cancelled = savedOf(
      other.change(nextOf(other, { change: { type: "cancelled" } }), context),
    )
    expect(open(draftOf(), cancelled)).toBeInstanceOf(BudgetEntity)
    expect(open(draftOf({ scope: organization }), other)).toBeInstanceOf(BudgetEntity)
  })

  test("明細の月が年度の外か、同じ科目と月の明細が二つあれば受け付けない", () => {
    const line = { account_id: sales, month: "2027-04", amount_yen: 1 }
    expect(() => draftOf({ lines: [{ ...line, month: "2028-04" }] })).toThrow("invalid budget")
    expect(() => draftOf({ lines: [line, { ...line, amount_yen: 2 }] })).toThrow("invalid budget")
    expect(() =>
      draftOf({ fiscal_year: { starts_month: "2027-04", ends_month: "2028-04" } }),
    ).toThrow("invalid budget")
    expect(() => draftOf({ lines: [{ ...line, amount_yen: 1.5 }] })).toThrow()
  })

  test("合計が安全な整数を超える予算は記録しない", () => {
    const huge = draftOf({
      lines: [
        { account_id: sales, month: "2027-04", amount_yen: Number.MAX_SAFE_INTEGER },
        { account_id: sales, month: "2027-05", amount_yen: 1 },
      ],
    })
    expect(BudgetEntity.open(huge, { accountId: drafter, others: [] })).toMatchObject(
      conflict("budget_amount_out_of_range"),
    )
  })
})

describe("確定と補正", () => {
  test("直前の下書きの版に結び付いた承認でだけ確定し、内容を変えない", () => {
    const draft = openOf()
    const payload = draft.approvalPayload!
    const change = { type: "confirmed" as const, application_number: 7 }
    const confirm = nextOf(draft, { change })
    for (const approval of [
      null,
      approvalFor(payload, { number: 8 }),
      approvalFor({ ...payload, budget_record_revision: 2 }),
    ]) {
      expect(draft.change(confirm, { ...context, approval })).toMatchObject(
        conflict("budget_approval_invalid"),
      )
    }
    const approval = approvalFor(payload)
    expect(
      draft.change(nextOf(draft, { change, title: "Changed" }), { ...context, approval }),
    ).toMatchObject(conflict("invalid_budget_transition"))
    expect(
      draft.change(nextOf(draft, { change, reason: undefined }), { ...context, approval }),
    ).toMatchObject(conflict("budget_reason_required"))
    const result = confirmedOf(draft)
    expect(result).toMatchObject({
      status: "confirmed",
      draftedBy: drafter,
      confirmation: { revision: 2, application_number: 7, organization_unit: null },
      approvalPayload: null,
      isConfirmed: true,
      isDeletable: false,
    })
    expect(result.change(nextOf(result, { change }), { ...context, approval })).toMatchObject(
      conflict("invalid_budget_transition"),
    )
  })

  test("補正の下書きは前の確定の版を残し、承認を受けて確定すると新しい版が有効になる", () => {
    const first = confirmedOf(openOf())
    const amendment = savedOf(
      first.change(nextOf(first, { change: { type: "drafted" }, title: "Amended" }), {
        ...context,
        accountId: approver,
      }),
    )
    expect(amendment).toMatchObject({
      status: "draft",
      draftedBy: approver,
      confirmation: { revision: 2 },
      isConfirmed: false,
      isDeletable: false,
    })
    const payload = amendment.approvalPayload!
    expect(payload.budget_record_revision).toBe(3)
    const second = savedOf(
      amendment.change(
        nextOf(amendment, { change: { type: "confirmed", application_number: 9 } }),
        {
          ...context,
          approval: approvalFor(payload, { number: 9, author: approver, decider: drafter }),
        },
      ),
    )
    expect(second.confirmation).toEqual({
      revision: 4,
      application_number: 9,
      organization_unit: null,
    })
  })

  test("組織の単位の予算は、確定する日の組織の単位の版を固定する", () => {
    const draft = openOf(draftOf({ scope: organization }))
    expect(draft.version.requiresOrganizationUnit).toBe(true)
    expect(nextOf(draft, {}).requiresOrganizationUnit).toBe(false)
    const confirm = nextOf(draft, { change: { type: "confirmed", application_number: 7 } })
    expect(confirm.requiresOrganizationUnit).toBe(true)
    const approval = approvalFor(draft.approvalPayload!)
    for (const organizationUnit of [null, unitOf(crypto.randomUUID())]) {
      expect(draft.change(confirm, { ...context, approval, organizationUnit })).toMatchObject(
        conflict("budget_organization_unavailable"),
      )
    }
    expect(confirmedOf(draft).confirmation?.organization_unit).toEqual(unitOf())
  })

  test("自分の承認を指さない確定の版と、組織の単位の版の無い組織の予算は組み立てない", () => {
    const command = draftOf({
      expected_revision: 1,
      change: { type: "confirmed", application_number: 7 },
    })
    const confirmation = { revision: 2, application_number: 8, organization_unit: null }
    expect(() => new BudgetEntity({ version: command, draftedBy: drafter, confirmation })).toThrow(
      "inconsistent budget",
    )
    expect(
      () =>
        new BudgetEntity({
          version: draftOf({ scope: organization, expected_revision: 2 }),
          draftedBy: drafter,
          confirmation,
        }),
    ).toThrow("inconsistent budget")
  })
})

describe("取消", () => {
  test("一度も確定していない下書きだけを内容を変えずに取り消し、取り消した予算には版を足さない", () => {
    const draft = openOf()
    const change = { type: "cancelled" as const }
    expect(draft.change(nextOf(draft, { change, lines: [] }), context)).toMatchObject(
      conflict("invalid_budget_transition"),
    )
    const cancelled = savedOf(draft.change(nextOf(draft, { change }), context))
    expect(cancelled).toMatchObject({ status: "cancelled", isDeletable: true })
    expect(
      cancelled.change(nextOf(cancelled, { change: { type: "drafted" } }), context),
    ).toMatchObject(conflict("budget_cancelled"))
    const first = confirmedOf(openOf())
    const amendment = savedOf(first.change(nextOf(first, { change: { type: "drafted" } }), context))
    for (const budget of [first, amendment]) {
      expect(budget.change(nextOf(budget, { change }), context)).toMatchObject(
        conflict("invalid_budget_transition"),
      )
    }
  })
})
