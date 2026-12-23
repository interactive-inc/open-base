import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"

test.each(["created", "updated", "unchanged"] as const)(
  "登録結果 %s の版と再送用の要約を保持する",
  (outcome) => {
    const receipt = new OrganizationRegistrationEntity({
      idempotencyKey: "key",
      requestDigest: "digest",
      organizationId: "target",
      revision: 3,
      outcome,
    })
    expect(receipt.idempotencyKey).toBe("key")
    expect(receipt.replay("digest")).toEqual({ id: "target", revision: 3, outcome })
    const idempotencyKeyReused = receipt.replay("other")
    expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
    expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  },
)
