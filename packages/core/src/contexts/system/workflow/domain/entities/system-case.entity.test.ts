import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"
import { describe, expect, test } from "vitest"

const CREATED_AT = new Date("2026-08-16T00:00:00.000Z")
const DIGEST = new ProposalDigestValue({ value: "a".repeat(64) }).value
type SystemCaseInput = Parameters<typeof SystemCaseEntity.create>[0]

function caseInput(overrides: Partial<SystemCaseInput> = {}): SystemCaseInput {
  return {
    id: testLiteralId("case-1"),
    subject: { context: "expense", kind: "expense", id: "expense-1", version: "4" },
    proposalDigest: DIGEST,
    createdByAccountId: new AccountIdValue({ value: testAccountId("account-1") }).value,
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

  test("案件識別子は UUID のみを受け付ける", () => {
    const id = crypto.randomUUID()

    expect(requireCase(caseInput({ id })).id).toBe(id)
    expect(SystemCaseEntity.create(caseInput({ id: "unknown" }))).toBeInstanceOf(Error)
  })
})
