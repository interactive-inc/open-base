import { expect, test } from "vitest"
import { savePrivacyProvision } from "@open-base/core/compliance/privacy/application/save-privacy-provision"
import { guardOf } from "@open-base/core/compliance/privacy/application/application.test-support"
import type { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import { provisionOf, today } from "@open-base/core/compliance/privacy/domain/privacy.test-support"

test("記録の版は相手と本人を確かめ、計算した保存の期限を返す", async () => {
  const saved: PrivacyProvisionEntity[] = []
  const context = {
    provisions: {
      load: async () => ({ replay: null, latest: null }),
      save: async (provision: PrivacyProvisionEntity) => {
        saved.push(provision)
        return { id: provision.snapshot.id, revision: 1 }
      },
    },
  }
  const provision = provisionOf({
    recording_method: "contract",
    contract_reference: "Service agreement",
  })
  expect(
    await savePrivacyProvision(context, provision, "key", {
      today,
      checkReferences: async () => [guardOf("organization")],
    }),
  ).toEqual({ id: provision.id, revision: 1, retain_until: "2028-04-01" })
  expect(
    await savePrivacyProvision(context, provisionOf(), "key", {
      today,
      checkReferences: async () => "organization_not_found",
    }),
  ).toBe("organization_not_found")
  expect(saved).toHaveLength(1)
})
