import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"
import { expect, test } from "vitest"
import { RecordPrivacyVerification } from "@open-base/core/compliance/privacy/application/record-privacy-verification"
import { stateOf } from "@open-base/core/compliance/privacy/test/application.test-support"
import type { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import {
  failureOf,
  now,
  requestOf,
  savedVerificationOf,
  verificationOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("本人確認は読んだ請求の版を付けて足し、同じ識別子の記録を二度足さない", async () => {
  const request = requestOf()
  const saved: { requestId: string; requestRevision: number }[] = []
  const existing = verificationOf(request.id)
  const context = (found: typeof existing | null) => ({
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      readState: async () => stateOf(request),
    }),
    verificationsRepository: repositoryFake(PrivacyVerificationRepository, {
      load: async () => ({ replay: null, existing: found ? savedVerificationOf(found) : null }),
      save: async (
        verification: PrivacyVerificationEntity,
        _key: string,
        requestRevision: number,
      ) => {
        saved.push({ requestId: verification.requestId, requestRevision })
        return { id: verification.id, revision: 1 }
      },
    }),
  })
  const execution = { now, recordedByHuman: true }
  expect(
    await new RecordPrivacyVerification(unitContext, context(null)).execute({
      ...existing,
      ...execution,
      key: "key",
    }),
  ).toEqual({
    id: existing.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ requestId: request.id, requestRevision: 1 })
  expect(
    failureOf(
      await new RecordPrivacyVerification(unitContext, {
        ...context(existing),
      }).execute({
        ...existing,
        ...execution,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_verification_exists"])
  expect(
    failureOf(
      await new RecordPrivacyVerification(unitContext, {
        ...context(null),
      }).execute({ ...existing, now, recordedByHuman: false, key: "key" }),
    ),
  ).toEqual([ForbiddenError, "privacy_human_verification_required"])
})
