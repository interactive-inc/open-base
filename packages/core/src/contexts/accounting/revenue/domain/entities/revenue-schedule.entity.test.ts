import { expect, test } from "vitest"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import {
  recorded,
  revenueLineOf,
  revenueScheduleOf,
} from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"

type Fields = Parameters<typeof revenueScheduleOf>[0]

const today = "2027-04-30"

const refused = (code: string) => ({ constructor: ConflictError, code })

const open = (extra: Fields = {}) =>
  RevenueScheduleEntity.open(new RevenueScheduleChangeValue(revenueScheduleOf(extra)), today)

const opened = (extra: Fields = {}) => {
  const schedule = open(extra)
  if (schedule instanceof ApplicationError) {
    throw schedule
  }
  return schedule
}

/** 前の版の項目を写した次の版。 */
const change = (schedule: RevenueScheduleEntity, extra: Fields, on = today) =>
  schedule.change(
    new RevenueScheduleChangeValue({
      ...revenueScheduleOf(),
      id: schedule.id,
      name: schedule.version.name,
      basis: schedule.version.basis,
      counterparty: schedule.version.counterparty,
      lines: schedule.version.lines,
      expected_revision: schedule.revision,
      ...extra,
    }),
    on,
  )

const revised = { change: { type: "revised" } } as const

const [april, may] = [
  revenueLineOf("2027-04"),
  revenueLineOf("2027-05", { amount_minor: 500000 }),
] as const

test("最初の版は予定を立てる版だけで、途中から記録する取引の計上済みの月を含められる", () => {
  expect(open()).toMatchObject({
    revision: 1,
    holdsRevenue: true,
    recordedMinor: 0,
    unscheduledMinor: 200000,
  })
  expect(open({ total_minor: 0, lines: [] })).toMatchObject({ holdsRevenue: false })
  expect(open({ lines: [{ ...april, ...recorded }, may] })).toMatchObject({
    recordedMinor: 300000,
    unscheduledMinor: 200000,
  })
  for (const type of ["revised", "recorded", "reopened"] as const) {
    expect(open({ change: { type } })).toMatchObject(refused("invalid_revenue_schedule_transition"))
  }
  expect(open({ expected_revision: 1 })).toMatchObject(
    refused("revenue_schedule_revision_conflict"),
  )
})

test("月の合計は、立てるときも直すときも総額を超えず、後の月で減らした分は割り振れる", () => {
  expect(open({ total_minor: 800000 })).toMatchObject({ unscheduledMinor: 0 })
  expect(open({ total_minor: 799999 })).toMatchObject(refused("revenue_schedule_total_exceeded"))

  const schedule = opened({ total_minor: 800000, lines: [{ ...april, ...recorded }, may] })
  const june = revenueLineOf("2027-06", { amount_minor: 1 })
  expect(
    change(schedule, { ...revised, total_minor: 800000, lines: [...schedule.version.lines, june] }),
  ).toMatchObject(refused("revenue_schedule_total_exceeded"))
  expect(change(schedule, { ...revised, total_minor: 799999 })).toMatchObject(
    refused("revenue_schedule_total_exceeded"),
  )
  // 計上した月には触れずに、後の月に負の額を置き、総額も下げる。
  expect(
    change(schedule, {
      ...revised,
      total_minor: 700000,
      lines: [{ ...april, ...recorded }, may, { ...june, amount_minor: -100000 }],
    }),
  ).toMatchObject({ revision: 2, recordedMinor: 300000, unscheduledMinor: 0 })
})

test("計上済みにする版は、予定の月だけを進め、ほかの内容を変えない", () => {
  const schedule = opened()
  const record = { change: { type: "recorded" } } as const
  expect(change(schedule, { ...record, lines: [{ ...april, ...recorded }, may] })).toMatchObject({
    revision: 2,
    recordedMinor: 300000,
  })

  for (const extra of [
    // どの月も進めない。
    {},
    { lines: [{ ...april, ...recorded, amount_minor: 1 }, may] },
    { lines: [{ ...april, ...recorded }] },
    { lines: [{ ...april, ...recorded }, may, revenueLineOf("2027-06", { amount_minor: 1 })] },
    {
      lines: [
        { ...april, ...recorded },
        { ...may, amount_minor: 1 },
      ],
    },
    {
      lines: [
        { ...april, ...recorded },
        { ...may, month: "2027-06" },
      ],
    },
    { lines: [{ ...april, ...recorded }, may], total_minor: 2000000 },
    { lines: [{ ...april, ...recorded }, may], currency: "USD" },
    { lines: [{ ...april, ...recorded }, may], name: "Other" },
  ]) {
    expect(change(schedule, { ...record, ...extra })).toMatchObject(
      refused("invalid_revenue_schedule_transition"),
    )
  }
})

test("計上済みの月は、予定に戻すまで変えられない", () => {
  const first = { ...april, ...recorded }
  const schedule = opened({ lines: [first, may] })
  for (const lines of [
    [{ ...first, amount_minor: 1 }, may],
    [{ ...first, recorded_on: "2027-04-01" }, may],
    [april, may],
    [may],
    [{ ...first, month: "2027-03" }, may],
    // 直す版では、新しく計上済みにもしない。
    [first, revenueLineOf("2027-03", recorded), may],
  ]) {
    expect(change(schedule, { ...revised, lines })).toMatchObject(
      refused("revenue_schedule_recorded_month_fixed"),
    )
  }
  // 計上済みの額の意味が変わるので、通貨と税の扱いも変えない。
  for (const extra of [{ currency: "USD" }, { price_basis: "inclusive" as const }]) {
    expect(change(schedule, { ...revised, ...extra })).toMatchObject(
      refused("revenue_schedule_recorded_month_fixed"),
    )
  }

  const reopen = { change: { type: "reopened" }, reason: "Recorded by mistake" } as const
  expect(change(schedule, { ...reopen, lines: [april, may] })).toMatchObject({
    revision: 2,
    recordedMinor: 0,
  })
  for (const lines of [[first, may], [{ ...april, amount_minor: 1 }, may], [may]]) {
    expect(change(schedule, { ...reopen, lines })).toMatchObject(
      refused("invalid_revenue_schedule_transition"),
    )
  }
})

test("予定の月は、額も月も直せて、外すこともできる", () => {
  const first = { ...april, ...recorded }
  const schedule = opened({ lines: [first, may] })
  for (const lines of [
    [first],
    [first, { ...may, amount_minor: 1 }],
    [first, { ...may, month: "2027-03" }, revenueLineOf("2027-07", { amount_minor: 200000 })],
  ]) {
    expect(change(schedule, { ...revised, lines })).toMatchObject({ revision: 2 })
  }
  // 計上済みの月が無ければ、通貨と税の扱いも直せる。相手は名前と版だけを替えられる。
  const planned = opened()
  expect(
    change(planned, {
      ...revised,
      currency: "USD",
      price_basis: "inclusive",
      counterparty: { ...planned.version.counterparty, revision: 2, name: "Example Group" },
    }),
  ).toMatchObject({ revision: 2, version: { currency: "USD" } })
})

test("元の記録と相手は、最初の版から変えられない", () => {
  const schedule = opened()
  const line = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
  for (const [from, extra] of [
    [schedule, { basis: line }],
    [opened({ basis: line }), { basis: null }],
    [opened({ basis: line }), { basis: { ...line, line_number: 2 } }],
    [opened({ basis: line }), { basis: { type: "project" as const, id: line.id } }],
    [schedule, { counterparty: { ...schedule.version.counterparty, id: crypto.randomUUID() } }],
  ] as const) {
    expect(change(from, { ...revised, ...extra })).toMatchObject(
      refused("revenue_schedule_origin_fixed"),
    )
  }
  expect(change(schedule, { ...revised, expected_revision: 0 })).toMatchObject(
    refused("revenue_schedule_revision_conflict"),
  )
  expect(change(schedule, { change: { type: "planned" } })).toMatchObject(
    refused("invalid_revenue_schedule_transition"),
  )
})

test("計上した日は、記録する日より後にできない", () => {
  const lines = [{ ...april, ...recorded, recorded_on: "2027-05-01" }]
  expect(open({ lines })).toMatchObject(refused("revenue_schedule_recorded_in_future"))
  const schedule = opened({ lines: [april] })
  const record = { change: { type: "recorded" as const }, lines }
  expect(change(schedule, record)).toMatchObject(refused("revenue_schedule_recorded_in_future"))
  expect(change(schedule, record, "2027-05-01")).toMatchObject({ revision: 2 })
})
