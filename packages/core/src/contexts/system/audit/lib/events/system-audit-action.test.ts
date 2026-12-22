import { expect, test } from "vitest"
import {
  SYSTEM_AUDIT_ACTIONS,
  SYSTEM_AUDIT_ACTION_LABELS,
} from "@open-base/core/system/audit/lib/events/system-audit-action"

test("全ての監査操作に重複しない識別子と表示名を持つ", () => {
  const actions = Object.values(SYSTEM_AUDIT_ACTIONS)
  expect(new Set(actions).size).toBe(actions.length)
  for (const action of actions) {
    expect(SYSTEM_AUDIT_ACTION_LABELS[action]).toBeTruthy()
  }
})
