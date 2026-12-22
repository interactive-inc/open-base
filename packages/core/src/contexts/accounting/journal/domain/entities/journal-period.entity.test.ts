import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  type JournalPeriodContext,
  type JournalPeriodSnapshot,
  JournalPeriodEntity,
} from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"
import { journalPeriodRules } from "@open-base/core/accounting/journal/lib/journal-period-rules"
import {
  approvalFor,
  approver,
  periodOf,
  preparer,
} from "@open-base/core/accounting/journal/test/journal.test-support"

const context = (extra: Partial<JournalPeriodContext> = {}): JournalPeriodContext => ({
  accountId: preparer,
  approval: null,
  others: [],
  ...extra,
})

function saved(
  previous: JournalPeriodSnapshot | null,
  command: Readonly<PeriodChangeValue>,
  extra: Partial<JournalPeriodContext> = {},
) {
  const result = JournalPeriodEntity.change(previous, command, context(extra))
  if (result instanceof ApplicationError) {
    throw result
  }
  return result.toSnapshot()
}

const next = (
  previous: JournalPeriodSnapshot,
  change: PeriodChangeValue["change"],
  state: Pick<PeriodChangeValue, "status" | "pending">,
): Readonly<PeriodChangeValue> => ({
  ...JournalPeriodEntity.commandOf(previous),
  expected_revision: previous.expected_revision + 1,
  change,
  ...state,
})

const approvalOf = (snapshot: JournalPeriodSnapshot) =>
  approvalFor(JournalPeriodEntity.approvalPayloadOf(snapshot)!)

function closedMonth(month: string) {
  const requested = saved(null, periodOf({ period: { type: "month", month } }))
  return saved(
    requested,
    next(requested, { type: "closed", application_number: 7 }, { status: "closed", pending: null }),
    { approval: approvalOf(requested) },
  )
}

describe("期間", () => {
  test("月は暦の月、年度は月の初日から月の末日までの1か月から12か月にする", () => {
    expect(journalPeriodRules.range({ type: "month", month: "2028-02" })).toEqual({
      period_key: "month:2028-02",
      starts_on: "2028-02-01",
      ends_on: "2028-02-29",
      month_count: 1,
    })
    expect(
      journalPeriodRules.range({
        type: "year",
        starts_on: "2027-04-01",
        ends_on: "2028-03-31",
      }),
    ).toMatchObject({ month_count: 12, period_key: "year:2027-04-01..2028-03-31" })
    for (const [starts_on, ends_on] of [
      ["2027-04-02", "2028-03-31"],
      ["2027-04-01", "2028-03-30"],
      ["2027-04-01", "2028-04-30"],
      ["2027-04-01", "2027-03-31"],
    ]) {
      expect(
        journalPeriodRules.range({
          type: "year",
          starts_on: starts_on!,
          ends_on: ends_on!,
        }),
      ).toBeNull()
    }
    expect(PeriodChangeValue.schema.safeParse(periodOf({ status: "closed" })).success).toBe(false)
  })
})

describe("締めと解除", () => {
  test("締めは申請の版を本人以外が承認してから確定し、二重に締めず、解除も同じ手順で行う", () => {
    const requested = saved(null, periodOf())
    expect(requested).toMatchObject({ requested_by: preparer, approval: null, month_count: 1 })
    expect(JournalPeriodEntity.approvalPayloadOf(requested)).toMatchObject({
      journal_action: "close",
      journal_record_revision: 1,
    })
    const close = next(
      requested,
      { type: "closed", application_number: 7 },
      { status: "closed", pending: null },
    )
    expect(JournalPeriodEntity.change(requested, close, context())).toMatchObject({
      constructor: ConflictError,
      code: "journal_approval_invalid",
    })
    expect(
      JournalPeriodEntity.change(
        requested,
        close,
        context({
          approval: approvalFor(JournalPeriodEntity.approvalPayloadOf(requested)!, { number: 8 }),
        }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_approval_invalid" })
    const closed = saved(requested, close, { approval: approvalOf(requested), accountId: approver })
    expect(closed).toMatchObject({
      status: "closed",
      requested_by: preparer,
      approval: { action: "close", period_revision: 1, application_number: 7 },
    })
    expect(
      JournalPeriodEntity.change(closed, { ...close, expected_revision: 2 }, context()),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
    expect(
      JournalPeriodEntity.change(
        closed,
        next(closed, { type: "close_requested" }, { status: "open", pending: "close" }),
        context(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
    const reopen = saved(
      closed,
      next(closed, { type: "reopen_requested" }, { status: "closed", pending: "reopen" }),
      { accountId: approver },
    )
    expect(JournalPeriodEntity.approvalPayloadOf(reopen)).toMatchObject({
      journal_action: "reopen",
    })
    const withdrawn = saved(
      reopen,
      next(reopen, { type: "withdrawn" }, { status: "closed", pending: null }),
    )
    expect(withdrawn).toMatchObject({ status: "closed", pending: null })
    expect(
      JournalPeriodEntity.change(
        withdrawn,
        next(
          withdrawn,
          { type: "reopened", application_number: 7 },
          { status: "open", pending: null },
        ),
        context({ approval: approvalOf(reopen) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
    expect(
      JournalPeriodEntity.change(
        requested,
        { ...close, period: { type: "month", month: "2027-05" } },
        context({ approval: approvalOf(requested) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
  })

  test("同じ期間と重なる年度は作らず、年度は月を全て締めてから締め、締めた年度の月は解除しない", () => {
    const april = closedMonth("2027-04")
    expect(
      JournalPeriodEntity.change(null, periodOf(), context({ others: [april] })),
    ).toMatchObject({ constructor: ConflictError, code: "journal_period_taken" })
    const year = periodOf({
      period: { type: "year", starts_on: "2027-04-01", ends_on: "2027-05-31" },
    })
    expect(JournalPeriodEntity.change(null, year, context({ others: [april] }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_period_months_open",
    })
    const may = closedMonth("2027-05")
    const requested = saved(null, year, { others: [april, may] })
    const fiscal = saved(
      requested,
      next(
        requested,
        { type: "closed", application_number: 7 },
        { status: "closed", pending: null },
      ),
      { approval: approvalOf(requested), others: [april, may] },
    )
    const overlap = periodOf({
      period: { type: "year", starts_on: "2027-05-01", ends_on: "2028-04-30" },
    })
    expect(JournalPeriodEntity.change(null, overlap, context({ others: [fiscal] }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_period_taken",
    })
    expect(
      JournalPeriodEntity.change(
        april,
        next(april, { type: "reopen_requested" }, { status: "closed", pending: "reopen" }),
        context({ others: [fiscal, may] }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_period_year_closed" })
  })
})
