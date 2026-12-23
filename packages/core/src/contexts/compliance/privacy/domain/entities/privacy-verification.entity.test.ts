import { PrivacyVerificationValue } from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import {
  failureOf,
  now,
  requestOf,
  savedRequestOf,
  verificationOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

const record = (
  input: ReturnType<typeof verificationOf>,
  context: Parameters<typeof PrivacyVerificationEntity.record>[1],
) => PrivacyVerificationEntity.record(new PrivacyVerificationValue(input), context)

test("本人確認は人が終えていない請求に記録し、代理人の確認は代理人のいる請求に限る", () => {
  const context = {
    request: savedRequestOf(requestOf()),
    now,
    recordedByHuman: true,
  }
  const verification = verificationOf("dddddddd-dddd-4ddd-8ddd-000000000001")
  expect(record(verification, context)).toBeInstanceOf(PrivacyVerificationEntity)
  expect(failureOf(record(verification, { ...context, recordedByHuman: false }))).toEqual([
    ForbiddenError,
    "privacy_human_verification_required",
  ])
  expect(
    failureOf(
      record(verification, {
        ...context,
        request: savedRequestOf(requestOf({ status: "refused" })),
      }),
    ),
  ).toEqual([ConflictError, "privacy_request_closed"])
  expect(failureOf(record({ ...verification, subject: "agent" }, context))).toEqual([
    ConflictError,
    "privacy_agent_absent",
  ])
  expect(
    failureOf(record({ ...verification, verified_at: "2027-04-11T00:00:00.000Z" }, context)),
  ).toEqual([ConflictError, "privacy_verified_in_future"])
})
