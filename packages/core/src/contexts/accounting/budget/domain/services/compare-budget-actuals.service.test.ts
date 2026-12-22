import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  type BudgetSnapshot,
  BudgetEntity,
} from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import {
  type BudgetJournalAccount,
  type BudgetJournalFacts,
  CompareBudgetActualsService,
} from "@open-base/core/accounting/budget/domain/services/compare-budget-actuals.service"
import {
  approvalFor,
  approver,
  draftOf,
  drafter,
  sales,
  supplies,
  unitId,
  unitOf,
} from "@open-base/core/accounting/budget/test/budget.test-support"
import type { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"

function confirmedOf(command: Readonly<BudgetChangeValue> = draftOf()): BudgetSnapshot {
  const draft = BudgetEntity.change(null, command, {
    accountId: drafter,
    approval: null,
    organizationUnit: null,
    others: [],
  })
  if (draft instanceof ApplicationError) {
    throw draft
  }
  const payload = BudgetEntity.approvalPayloadOf(draft.toSnapshot())!
  const confirmed = BudgetEntity.change(
    draft.toSnapshot(),
    {
      ...BudgetEntity.commandOf(draft.toSnapshot()),
      expected_revision: 1,
      change: { type: "confirmed", application_number: 7 },
    },
    {
      accountId: approver,
      approval: approvalFor(payload),
      organizationUnit: command.scope.kind === "organization" ? unitOf() : null,
      others: [],
    },
  )
  if (confirmed instanceof ApplicationError) {
    throw confirmed
  }
  return confirmed.toSnapshot()
}

const account = (id: string, code: string, side: "debit" | "credit"): BudgetJournalAccount => ({
  id,
  revision: 1,
  code,
  name: `Account ${code}`,
  normal_side: side,
  status: "active",
})

const facts = (extra: Partial<BudgetJournalFacts> = {}): BudgetJournalFacts => ({
  accounts: [account(sales, "400", "credit"), account(supplies, "500", "debit")],
  closed_months: ["2027-04"],
  totals: [
    { account_id: sales, month: "2027-04", debit_yen: 100000, credit_yen: 1300000 },
    { account_id: sales, month: "2027-05", debit_yen: 0, credit_yen: 900000 },
    { account_id: supplies, month: "2027-04", debit_yen: 70000, credit_yen: 5000 },
  ],
  last_posting_number: 12,
  ...extra,
})

test("締めた月だけ、科目が残高を持つ側の増減を実績にして、実績から予算を引いた差を返す", () => {
  const snapshot = confirmedOf()
  const result = new CompareBudgetActualsService().compareBudgetActuals({
    budget: { revision: 2, snapshot },
    journal: facts(),
    asOf: "2027-05-10T00:00:00.000Z",
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.budget).toEqual({
    id: snapshot.id,
    revision: 2,
    title: snapshot.title,
    fiscal_year: snapshot.fiscal_year,
    scope: { kind: "company" },
    application_number: 7,
    organization_unit: null,
  })
  expect(result.journal).toEqual({
    from: "2027-04-01",
    to: "2028-03-31",
    closed_months: ["2027-04"],
    last_posting_number: 12,
    read_at: "2027-05-10T00:00:00.000Z",
  })
  const [revenue, expense] = result.accounts
  expect(revenue).toMatchObject({
    account_id: sales,
    code: "400",
    budget_yen: 2200000,
    closed_budget_yen: 1000000,
    actual_yen: 1200000,
    variance_yen: 200000,
  })
  expect(revenue?.months.slice(0, 3)).toEqual([
    {
      month: "2027-04",
      closed: true,
      budget_yen: 1000000,
      actual_yen: 1200000,
      variance_yen: 200000,
    },
    { month: "2027-05", closed: false, budget_yen: 1200000, actual_yen: null, variance_yen: null },
    { month: "2027-06", closed: false, budget_yen: 0, actual_yen: null, variance_yen: null },
  ])
  expect(revenue?.months).toHaveLength(12)
  expect(expense).toMatchObject({
    code: "500",
    closed_budget_yen: 50000,
    actual_yen: 65000,
    variance_yen: 15000,
  })
})

test("予算の無い締めた月の実績も差に数え、取り消した科目の実績は0にする", () => {
  const snapshot = confirmedOf()
  const result = new CompareBudgetActualsService().compareBudgetActuals({
    budget: { revision: 2, snapshot },
    journal: facts({
      accounts: [
        account(sales, "400", "credit"),
        { ...account(supplies, "500", "debit"), status: "voided" },
      ],
      closed_months: ["2027-06", "2026-03"],
      totals: [{ account_id: sales, month: "2027-06", debit_yen: 0, credit_yen: 30000 }],
      last_posting_number: null,
    }),
    asOf: "2027-07-10T00:00:00.000Z",
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.journal.closed_months).toEqual(["2027-06"])
  expect(result.accounts[0]).toMatchObject({
    closed_budget_yen: 0,
    actual_yen: 30000,
    variance_yen: 30000,
  })
  expect(result.accounts[1]).toMatchObject({ status: "voided", actual_yen: 0, variance_yen: 0 })
})

test("確定していない版、組織の単位の予算、読めない科目、安全な整数を超える額は比べない", () => {
  const snapshot = confirmedOf()
  const input = {
    budget: { revision: 2, snapshot },
    journal: facts(),
    asOf: "2027-05-10T00:00:00Z",
  }
  expect(
    new CompareBudgetActualsService().compareBudgetActuals({
      ...input,
      budget: { revision: 1, snapshot },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_not_confirmed" })
  const unit = confirmedOf(draftOf({ scope: { kind: "organization", organization_id: unitId } }))
  expect(
    new CompareBudgetActualsService().compareBudgetActuals({
      ...input,
      budget: { revision: 2, snapshot: unit },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_actuals_unattributed" })
  expect(
    new CompareBudgetActualsService().compareBudgetActuals({
      ...input,
      journal: facts({ accounts: [account(sales, "400", "credit")] }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_account_unavailable" })
  const overflow = facts({
    totals: [
      { account_id: sales, month: "2027-04", debit_yen: Number.MAX_SAFE_INTEGER, credit_yen: 0 },
      { account_id: sales, month: "2027-05", debit_yen: Number.MAX_SAFE_INTEGER, credit_yen: 0 },
    ],
    closed_months: ["2027-04", "2027-05"],
  })
  expect(
    new CompareBudgetActualsService().compareBudgetActuals({ ...input, journal: overflow }),
  ).toMatchObject({ constructor: ConflictError, code: "budget_amount_out_of_range" })
})
