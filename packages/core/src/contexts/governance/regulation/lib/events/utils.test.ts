import { expect, test } from "vitest"
import { sameEvent } from "@open-base/core/governance/regulation/lib/events/utils"

const event = {
  id: "id",
  regulation_id: "rule",
  revision: 2,
  kind: "notified",
  occurred_on: "2026-01-01",
  method: "posting",
  note: null,
  employee_id: null,
  retracts_id: null,
  recorded_at: "2026-01-01T00:00:00Z",
} as const

test("周知の再送では対象、版、日付、方法とメモを照合する", () => {
  const command = {
    kind: event.kind,
    revision: event.revision,
    occurred_on: event.occurred_on,
    method: event.method,
    note: null,
  }
  expect(sameEvent(event, command, "rule")).toBe(true)
  expect(sameEvent(event, command, "other")).toBe(false)
  expect(sameEvent(event, { ...command, revision: 1 }, "rule")).toBe(false)
  expect(sameEvent(event, { ...command, occurred_on: "2026-01-02" }, "rule")).toBe(false)
  expect(sameEvent(event, { ...command, method: "delivery" }, "rule")).toBe(false)
  expect(sameEvent(event, { ...command, note: "訂正" }, "rule")).toBe(false)
})
test("通知では保存時に決まる日付を照合しない", () => {
  expect(
    sameEvent(
      { ...event, kind: "reminded", method: null },
      { kind: "reminded", revision: 2, note: null },
      "rule",
    ),
  ).toBe(true)
})
test("取消の再送では取り消す記録を照合する", () => {
  const stored = {
    ...event,
    kind: "retracted",
    retracts_id: "original",
    method: null,
    note: "訂正",
  } as const
  const command = { kind: "retracted", event_id: "original", note: "訂正" } as const
  expect(sameEvent(stored, command, "rule")).toBe(true)
  expect(sameEvent(stored, { ...command, event_id: "other" }, "rule")).toBe(false)
})
