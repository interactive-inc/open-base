import { expect, test } from "vitest"
import {
  SYSTEM_AUDIT_ACTION_LABELS,
  SYSTEM_AUDIT_ACTIONS,
} from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"

test("操作の一覧の全項目に日本語の表示名がある", () => {
  const actions = Object.values(SYSTEM_AUDIT_ACTIONS)
  expect(new Set(Object.keys(SYSTEM_AUDIT_ACTION_LABELS))).toEqual(new Set(actions))
  expect(new Set(actions).size).toBe(actions.length)
  for (const action of actions) {
    const label = SYSTEM_AUDIT_ACTION_LABELS[action]
    expect(label).toMatch(/[ぁ-んァ-ヶ一-龯]/)
    expect(label).not.toMatch(/[a-zA-Z]/)
  }
})
