import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { JournalPeriodEntity } from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"
import { JournalPeriodRangeValue } from "@open-base/core/accounting/journal/domain/values/journal-period-range.value"
import {
  approvalFor,
  approver,
  periodOf,
  preparer,
} from "@open-base/core/accounting/journal/test/journal.test-support"

type Fields = ConstructorParameters<typeof PeriodChangeValue>[0]
type References = Parameters<JournalPeriodEntity["change"]>[1]

const context = (extra: Partial<References> = {}): References => ({
  accountId: preparer,
  approval: null,
  others: [],
  ...extra,
})

const changed = (
  previous: JournalPeriodEntity | null,
  fields: Fields,
  extra: Partial<References> = {},
) => {
  const command = new PeriodChangeValue(fields)

  return previous
    ? previous.change(command, context(extra))
    : JournalPeriodEntity.open(command, context(extra))
}

function saved(
  previous: JournalPeriodEntity | null,
  fields: Fields,
  extra: Partial<References> = {},
) {
  const result = changed(previous, fields, extra)
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

const next = (
  previous: JournalPeriodEntity,
  change: Fields["change"],
  state: Pick<Fields, "status" | "pending">,
): Fields => ({
  ...previous.version,
  expected_revision: previous.revision,
  change,
  ...state,
})

const approvalOf = (period: JournalPeriodEntity) => approvalFor(period.approvalPayload!)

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
    expect(JournalPeriodRangeValue.of({ type: "month", month: "2028-02" })).toEqual({
      period_key: "month:2028-02",
      starts_on: "2028-02-01",
      ends_on: "2028-02-29",
      month_count: 1,
    })
    expect(
      JournalPeriodRangeValue.of({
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
        JournalPeriodRangeValue.of({
          type: "year",
          starts_on: starts_on!,
          ends_on: ends_on!,
        }),
      ).toBeNull()
    }
    expect(() => new PeriodChangeValue(periodOf({ status: "closed" }))).toThrow(
      "inconsistent journal period",
    )
  })
})

describe("締めと解除", () => {
  test("締めは申請の版を本人以外が承認してから確定し、二重に締めず、解除も同じ手順で行う", () => {
    const requested = saved(null, periodOf())
    expect(requested).toMatchObject({ requestedBy: preparer, approval: null })
    expect(requested.version.range.month_count).toBe(1)
    expect(requested.approvalPayload).toMatchObject({
      journal_action: "close",
      journal_record_revision: 1,
    })
    const close = next(
      requested,
      { type: "closed", application_number: 7 },
      { status: "closed", pending: null },
    )
    expect(changed(requested, close)).toMatchObject({
      constructor: ConflictError,
      code: "journal_approval_invalid",
    })
    expect(
      changed(requested, close, {
        approval: approvalFor(requested.approvalPayload!, { number: 8 }),
      }),
    ).toMatchObject({ constructor: ConflictError, code: "journal_approval_invalid" })
    const closed = saved(requested, close, { approval: approvalOf(requested), accountId: approver })
    expect(closed).toMatchObject({
      version: { status: "closed" },
      requestedBy: preparer,
      approval: { action: "close", period_revision: 1, application_number: 7 },
    })
    expect(changed(closed, { ...close, expected_revision: 2 })).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_period_transition",
    })
    expect(
      changed(
        closed,
        next(closed, { type: "close_requested" }, { status: "open", pending: "close" }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
    const reopen = saved(
      closed,
      next(closed, { type: "reopen_requested" }, { status: "closed", pending: "reopen" }),
      { accountId: approver },
    )
    expect(reopen.approvalPayload).toMatchObject({
      journal_action: "reopen",
    })
    const withdrawn = saved(
      reopen,
      next(reopen, { type: "withdrawn" }, { status: "closed", pending: null }),
    )
    expect(withdrawn).toMatchObject({ version: { status: "closed", pending: null } })
    expect(
      changed(
        withdrawn,
        next(
          withdrawn,
          { type: "reopened", application_number: 7 },
          { status: "open", pending: null },
        ),
        { approval: approvalOf(reopen) },
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
    expect(
      changed(
        requested,
        { ...close, period: { type: "month", month: "2027-05" } },
        { approval: approvalOf(requested) },
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_period_transition" })
  })

  test("同じ期間と重なる年度は作らず、年度は月を全て締めてから締め、締めた年度の月は解除しない", () => {
    const april = closedMonth("2027-04")
    expect(changed(null, periodOf(), { others: [april] })).toMatchObject({
      constructor: ConflictError,
      code: "journal_period_taken",
    })
    const year = periodOf({
      period: { type: "year", starts_on: "2027-04-01", ends_on: "2027-05-31" },
    })
    expect(changed(null, year, { others: [april] })).toMatchObject({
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
    expect(changed(null, overlap, { others: [fiscal] })).toMatchObject({
      constructor: ConflictError,
      code: "journal_period_taken",
    })
    expect(
      changed(
        april,
        next(april, { type: "reopen_requested" }, { status: "closed", pending: "reopen" }),
        { others: [fiscal, may] },
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_period_year_closed" })
  })
})
