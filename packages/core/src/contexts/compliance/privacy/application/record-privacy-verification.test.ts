import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"
import { expect, test } from "vitest"
import { RecordPrivacyVerification } from "@open-base/core/compliance/privacy/application/record-privacy-verification"
import { guardOf, stateOf } from "@open-base/core/compliance/privacy/test/application.test-support"
import type { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import {
  now,
  requestOf,
  verificationOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("本人確認は読んだ請求の版を同じバッチで確かめ、同じ識別子の記録を二度足さない", async () => {
  const request = requestOf()
  const saved: Array<readonly object[]> = []
  const existing = verificationOf(request.id)
  const context = (found: typeof existing | null) => ({
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      readState: async () => stateOf(request),
      requireRevision: (_id: string, revision: number) => guardOf(`revision:${revision}`),
    }),
    verificationsRepository: repositoryFake(PrivacyVerificationRepository, {
      load: async () => ({ replay: null, existing: found }),
      save: async (
        verification: PrivacyVerificationEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push(references)
        return { id: verification.id, revision: 1 }
      },
    }),
  })
  const dependencies = { now, recordedByHuman: true }
  expect(
    await new RecordPrivacyVerification(unitContext, { ...context(null), ...dependencies }).execute(
      {
        ...existing,
        key: "key",
      },
    ),
  ).toEqual({
    id: existing.id,
    revision: 1,
  })
  expect(saved).toEqual([[guardOf("revision:1")]])
  expect(
    failureOf(
      await new RecordPrivacyVerification(unitContext, {
        ...context(existing),
        ...dependencies,
      }).execute({
        ...existing,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_verification_exists"])
  expect(
    failureOf(
      await new RecordPrivacyVerification(unitContext, {
        ...context(null),
        now,
        recordedByHuman: false,
      }).execute({ ...existing, key: "key" }),
    ),
  ).toEqual([ForbiddenError, "privacy_human_verification_required"])
})
