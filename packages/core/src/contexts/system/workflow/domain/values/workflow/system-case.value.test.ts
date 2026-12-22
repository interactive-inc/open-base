import {
  createSystemCaseId,
  systemCaseIdSchema,
} from "@open-base/core/system/workflow/lib/cases/system-case"
import { describe, expect, test } from "vitest"

describe("SystemCaseId", () => {
  test("新規IDをUUIDとして生成し、SystemCaseIdへbrandする", () => {
    const systemCaseId = createSystemCaseId(crypto.randomUUID())

    expect(systemCaseIdSchema.safeParse(systemCaseId).success).toBe(true)
    expect(systemCaseId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })
})
