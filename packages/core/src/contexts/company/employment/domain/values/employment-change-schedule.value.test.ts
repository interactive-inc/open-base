import { expect, test } from "vitest"
import { EmploymentChangeScheduleValue } from "@open-base/core/company/employment/domain/values/employment-change-schedule.value"
import { EmploymentStatusPeriodsValue } from "@open-base/core/company/employment/domain/values/employment-status-periods.value"

const employment = { startsOn: "2026-02-01", endsOn: "2026-05-01", isVoid: false }
const active = { startsOn: "2026-02-01", endsOn: "2026-03-01", status: "active" } as const
const leave = { startsOn: "2026-03-01", endsOn: "2026-05-01", status: "leave" } as const

test("開始前の取消、休職、途中の属性変更、退職の境界を一つずつ扱う", () => {
  const before = { effectiveFrom: "2026-01-01", effectiveTo: null }
  const later = { effectiveFrom: "2026-04-01", effectiveTo: null }
  const schedule = EmploymentChangeScheduleValue.create({
    employment,
    versions: [later, before],
    statuses: [leave, active],
  })

  expect(
    schedule?.entries.map((entry) => [
      entry.effectiveFrom,
      entry.effectiveTo,
      entry.state,
      entry.status,
      entry.current,
    ]),
  ).toEqual([
    ["2026-01-01", "2026-02-01", "void", "TERMINATED", before],
    ["2026-02-01", "2026-03-01", "active", "ACTIVE", before],
    ["2026-03-01", "2026-04-01", "active", "ON_LEAVE", before],
    ["2026-04-01", "2026-05-01", "active", "ON_LEAVE", later],
    ["2026-05-01", null, "active", "TERMINATED", later],
  ])
})

test("重なりと空白を断り、雇用の取消だけなら在籍状態を求めない", () => {
  for (const statuses of [
    [active, active, leave],
    [active],
    [leave],
    [active, { ...leave, startsOn: "2026-02-28" }],
  ]) {
    expect(EmploymentChangeScheduleValue.create({ employment, versions: [], statuses })).toBeNull()
  }
  const cancelled = EmploymentChangeScheduleValue.create({
    employment: { ...employment, isVoid: true },
    versions: [],
    statuses: [],
  })
  expect(cancelled?.entries.map((e) => e.state)).toEqual(["void", "void"])
})

test("隣接する在籍をつないでも、訂正元には取消直後の最初の有効な版を使う", () => {
  const periods = EmploymentStatusPeriodsValue.create<string>([
    { revision: 1, state: "void", effectiveFrom: "2026-01-01", effectiveTo: null, attributes: {} },
    {
      revision: 4,
      state: "active",
      effectiveFrom: "2026-02-01",
      effectiveTo: null,
      attributes: { status: "ACTIVE" },
    },
    {
      revision: 2,
      state: "active",
      effectiveFrom: "2026-03-01",
      effectiveTo: null,
      attributes: { status: "ACTIVE" },
    },
    {
      revision: 3,
      state: "active",
      effectiveFrom: "2026-04-01",
      effectiveTo: null,
      attributes: { status: "ON_LEAVE" },
    },
  ])
  if (periods instanceof Error) {
    throw periods
  }
  expect(periods.startTarget(4)).toEqual({
    startsOn: "2026-02-01",
    correctsRevision: 4,
    latestRevision: 4,
  })
  expect(periods.moveStart("2026-02-01")).toBeNull()
  expect(periods.moveStart("2026-04-01")).toBeNull()
  expect(periods.moveStart("2026-03-15")).toEqual([
    { startsOn: "2026-03-15", endsOn: "2026-04-01", status: "active" },
    { startsOn: "2026-04-01", endsOn: null, status: "leave" },
  ])
  expect(periods.periods[0]?.startsOn).toBe("2026-02-01")
})

test("変更日ごとに全ての版を読み直さない", () => {
  let accesses = 0
  const versions = Array.from({ length: 240 }, (_, i) => ({
    get effectiveFrom() {
      accesses++
      return new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
    },
    effectiveTo: null,
  }))
  const schedule = EmploymentChangeScheduleValue.create<string, (typeof versions)[number]>({
    employment: { startsOn: "2026-01-01", endsOn: null, isVoid: false },
    versions,
    statuses: [{ startsOn: "2026-01-01", endsOn: null, status: "active" }],
  })
  expect(schedule?.entries).toHaveLength(versions.length)
  expect(accesses).toBeLessThanOrEqual(versions.length * 3)
})
