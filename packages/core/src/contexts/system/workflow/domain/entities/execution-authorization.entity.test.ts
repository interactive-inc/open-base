import { ExecutionGrantValue } from "@open-base/core/system/workflow/domain/values/execution-grant.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import { describe, expect, test } from "vitest"

const GRANTED_AT = new Date("2026-08-16T00:00:00.000Z")
const EXPIRES_AT = new Date("2026-08-16T00:05:00.000Z")
const DIGEST = new ProposalDigestValue({ value: "a".repeat(64) }).value
const OTHER_DIGEST = new ProposalDigestValue({ value: "b".repeat(64) }).value

function authorizationInput(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    id: testLiteralId("authorization-1"),
    caseId: testLiteralId("case-1"),
    operationKey: "apply-approved-change",
    proposalDigest: DIGEST,
    grantedToAccountId: testAccountId("service-account-1"),
    grantedAt: GRANTED_AT,
    expiresAt: EXPIRES_AT,
    ...overrides,
  }
}

function requireGrant(input: unknown): ExecutionGrantValue {
  const grant = ExecutionGrantValue.create(input)
  expect(grant).toBeInstanceOf(ExecutionGrantValue)
  if (grant instanceof Error) {
    throw grant
  }

  return grant
}

describe("ExecutionAuthorizationEntity", () => {
  test("承認済みdigestへ期限内に一度だけ使用できる", () => {
    const authorization = ExecutionAuthorizationEntity.create(requireGrant(authorizationInput()))
    const used = authorization.use(DIGEST, new Date(GRANTED_AT.getTime() + 1))
    expect(used).toBeInstanceOf(ExecutionAuthorizationEntity)
    if (used instanceof Error) {
      throw used
    }

    expect(used.use(DIGEST, new Date(GRANTED_AT.getTime() + 2))).toBeInstanceOf(
      InvalidSystemWorkflowError,
    )
  })

  test("digest差替えと期限切れ実行を拒否する", () => {
    const authorization = ExecutionAuthorizationEntity.create(requireGrant(authorizationInput()))
    const mismatch = authorization.use(OTHER_DIGEST, GRANTED_AT)
    const expired = authorization.use(DIGEST, EXPIRES_AT)

    expect(mismatch).toBeInstanceOf(InvalidSystemWorkflowError)
    expect(mismatch instanceof InvalidSystemWorkflowError ? mismatch.reason : null).toBe(
      "proposal_digest_mismatch",
    )
    expect(expired).toBeInstanceOf(InvalidSystemWorkflowError)
    expect(expired instanceof InvalidSystemWorkflowError ? expired.reason : null).toBe(
      "authorization_expired",
    )
  })
})

test("別業務へ渡した実行許可は再検証し、元の許可を変更しない", () => {
  const grant = requireGrant(authorizationInput())
  expect("use" in grant).toBe(false)
  expect(Object.isFrozen(grant)).toBe(true)
  const now = new Date(GRANTED_AT.getTime() + 1)
  grant.expiresAt.setTime(0)
  const authorization = ExecutionAuthorizationEntity.create(grant)
  expect(authorization.use(OTHER_DIGEST, now)).toBeInstanceOf(Error)
  expect(authorization.use(DIGEST, EXPIRES_AT)).toBeInstanceOf(Error)
  expect(ExecutionGrantValue.create(authorizationInput({ operationKey: "" }))).toBeInstanceOf(Error)
  expect(ExecutionGrantValue.create(authorizationInput({ expiresAt: GRANTED_AT }))).toBeInstanceOf(
    Error,
  )
  const consumed = authorization.use(DIGEST, now)
  if (consumed instanceof Error) {
    throw consumed
  }
  expect(authorization.usedAt).toBeNull()
  expect(consumed.usedAt).toEqual(now)
  expect(consumed.use(DIGEST, now)).toBeInstanceOf(Error)
})
