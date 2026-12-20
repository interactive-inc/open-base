import { expect, test } from "vitest"
import { recordPrivacyVerification } from "@open-base/core/compliance/privacy/application/record-privacy-verification"
import {
  guardOf,
  stateOf,
} from "@open-base/core/compliance/privacy/application/application.test-support"
import type { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import {
  now,
  requestOf,
  verificationOf,
} from "@open-base/core/compliance/privacy/domain/privacy.test-support"

test("本人確認は読んだ請求の版を同じバッチで確かめ、同じ識別子の記録を二度足さない", async () => {
  const request = requestOf()
  const saved: Array<readonly D1PreparedStatement[]> = []
  const existing = verificationOf(request.id)
  const context = (found: typeof existing | null) => ({
    requests: {
      readState: async () => stateOf(request),
      requireRevision: (_id: string, revision: number) => guardOf(`revision:${revision}`),
    },
    verifications: {
      load: async () => ({ replay: null, existing: found }),
      save: async (
        verification: PrivacyVerificationEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push(references)
        return { id: verification.snapshot.id, revision: 1 }
      },
    },
  })
  const preparation = { now, recordedByHuman: true }
  expect(await recordPrivacyVerification(context(null), existing, "key", preparation)).toEqual({
    id: existing.id,
    revision: 1,
  })
  expect(saved).toEqual([[guardOf("revision:1")]])
  expect(await recordPrivacyVerification(context(existing), existing, "key", preparation)).toBe(
    "privacy_verification_exists",
  )
  expect(
    await recordPrivacyVerification(context(null), existing, "key", {
      now,
      recordedByHuman: false,
    }),
  ).toBe("privacy_human_verification_required")
})
