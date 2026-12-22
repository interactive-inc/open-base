import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import {
  now,
  verificationOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("本人確認は人が終えていない請求に記録し、代理人の確認は代理人のいる請求に限る", () => {
  const context = {
    requestRevision: 1,
    status: "received" as const,
    hasAgent: false,
    now,
    recordedByHuman: true,
  }
  const verification = verificationOf("dddddddd-dddd-4ddd-8ddd-000000000001")
  expect(PrivacyVerificationEntity.record(verification, context)).toBeInstanceOf(
    PrivacyVerificationEntity,
  )
  expect(
    failureOf(
      PrivacyVerificationEntity.record(verification, { ...context, recordedByHuman: false }),
    ),
  ).toEqual([ForbiddenError, "privacy_human_verification_required"])
  expect(
    failureOf(PrivacyVerificationEntity.record(verification, { ...context, status: "refused" })),
  ).toEqual([ConflictError, "privacy_request_closed"])
  expect(
    failureOf(PrivacyVerificationEntity.record({ ...verification, subject: "agent" }, context)),
  ).toEqual([ConflictError, "privacy_agent_absent"])
  expect(
    failureOf(
      PrivacyVerificationEntity.record(
        { ...verification, verified_at: "2027-04-11T00:00:00.000Z" },
        context,
      ),
    ),
  ).toEqual([ConflictError, "privacy_verified_in_future"])
})
