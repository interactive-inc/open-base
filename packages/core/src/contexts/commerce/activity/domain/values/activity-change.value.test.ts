import { expect, test } from "vitest"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"

const props = {
  id: "00000000-0000-4000-8000-000000000001",
  expected_revision: 0,
  name: " 電話 ",
  channel: "call",
  status: "done",
  outcome: "connected",
  owner_employee_id: null,
  activity_on: "2026-01-01",
  starts_at: "2026-01-01T09:00:00+09:00",
  ends_at: "2026-01-01T00:30:00Z",
  location: null,
  references: [{ type: "person", id: "00000000-0000-4000-8000-000000000002" }],
  notes: "日程を確認\n",
} as const

test("活動の変更は時刻をUTCにそろえ、本文は書いたまま持ち、元の入力を変更しない", () => {
  const change = new ActivityChangeValue(props)
  expect(change).toEqual({
    ...props,
    name: "電話",
    starts_at: "2026-01-01T00:00:00.000Z",
    ends_at: "2026-01-01T00:30:00.000Z",
  })
  expect(change.revision).toBe(1)
  expect(props.name).toBe(" 電話 ")
  expect(Object.isFrozen(change)).toBe(true)
  expect(change.equals(new ActivityChangeValue(props))).toBe(true)
  expect(change.equals(new ActivityChangeValue({ ...props, notes: "" }))).toBe(false)
})

test("不正な番号と日、終わりが先の時刻、済みの電話でないものの結果を持つ変更を作れない", () => {
  for (const invalid of [
    { expected_revision: -1 },
    { activity_on: "2026-02-30" },
    { name: " " },
    { ends_at: "2025-12-31T23:59:59Z" },
    { starts_at: null },
    { channel: "email" },
    { status: "planned" },
  ] as const) {
    expect(() => new ActivityChangeValue({ ...props, ...invalid })).toThrow()
  }
})

test("相手か用件を一つ以上指し、同じ記録は一度だけ指す。従業員のIDだけはUUIDに限らない", () => {
  const person = props.references[0]
  const employee = { type: "employee", id: "employee:1" } as const
  expect(new ActivityChangeValue({ ...props, references: [person, employee] }).references).toEqual([
    person,
    employee,
  ])
  expect(
    new ActivityChangeValue({ ...props, owner_employee_id: "employee:1" }).owner_employee_id,
  ).toBe("employee:1")
  for (const references of [
    [],
    [employee],
    [person, person],
    [{ ...person, id: "person-1" }],
    [person, { ...employee, id: "employee 1" }],
  ]) {
    expect(() => new ActivityChangeValue({ ...props, references })).toThrow()
  }
})
