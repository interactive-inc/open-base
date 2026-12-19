import { expect, test } from "vitest"
import { toLifecycleStatus } from "@open-base/core/company/workforce/lib/workforce/to-lifecycle-status"

test("Workforceの在籍状態をlifecycleの公開語彙へ変換する", () => {
  expect(toLifecycleStatus("PRE_HIRE")).toBe("prehire")
  expect(toLifecycleStatus("ACTIVE")).toBe("active")
  expect(toLifecycleStatus("ON_LEAVE")).toBe("leave")
  expect(toLifecycleStatus("TERMINATED")).toBe("retired")
})
