import { identityProviderSchema } from "@open-base/core/system/identity/domain/schemas/identity/identity-provider.schema"
import { describe, expect, test } from "vitest"

describe("identityProviderSchema", () => {
  test("Systemが明示実装するproviderだけを受理する", () => {
    for (const provider of ["password", "passkey", "google", "github", "oidc"]) {
      expect(String(identityProviderSchema.parse(provider))).toBe(provider)
    }
  })

  test.each(["", "PASSWORD", "saml", "oidc:tenant-a"])("未知providerを拒否する", (provider) => {
    expect(identityProviderSchema.safeParse(provider).success).toBe(false)
  })
})
