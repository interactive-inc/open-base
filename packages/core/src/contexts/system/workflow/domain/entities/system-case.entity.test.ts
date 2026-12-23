import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { systemCaseIdSchema } from "@open-base/core/system/workflow/lib/system-case"
import { proposalDigestSchema } from "@open-base/core/system/workflow/lib/system-case-reference"
import { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"
import { describe, expect, test } from "vitest"

const CREATED_AT = new Date("2026-08-16T00:00:00.000Z")
const DIGEST = proposalDigestSchema.parse("a".repeat(64))
type SystemCaseInput = Parameters<typeof SystemCaseEntity.create>[0]

function caseInput(overrides: Partial<SystemCaseInput> = {}): SystemCaseInput {
  return {
    id: systemCaseIdSchema.parse(testLiteralId("case-1")),
    subject: { context: "expense", kind: "expense", id: "expense-1", version: "4" },
    proposalDigest: DIGEST,
    createdByAccountId: zAccountId.parse(testAccountId("account-1")),
    status: "pending",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function requireCase(input: SystemCaseInput): SystemCaseEntity {
  const systemCase = SystemCaseEntity.create(input)
  expect(systemCase).toBeInstanceOf(SystemCaseEntity)
  if (systemCase instanceof Error) {
    throw systemCase
  }

  return systemCase
}

describe("SystemCaseEntity", () => {
  test("対象参照とDateの可変参照を保持しない", () => {
    const subject = { context: "expense", kind: "expense", id: "expense-1", version: "1" }
    const createdAt = new Date(CREATED_AT)
    const systemCase = requireCase(caseInput({ subject, createdAt, updatedAt: createdAt }))

    subject.id = "changed"
    createdAt.setUTCFullYear(2030)
    systemCase.createdAt.setUTCFullYear(2031)

    expect(systemCase.subject.id).toBe("expense-1")
    expect(systemCase.createdAt).toEqual(CREATED_AT)
    expect(Object.isFrozen(systemCase.subject)).toBe(true)
    expect(Object.isFrozen(systemCase)).toBe(true)
  })
})
