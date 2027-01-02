import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import type { VerifiedExternalAccount } from "@open-base/core/access/identity/domain/values/verified-external-account.value"
import { SystemIdentityLoginAdapter } from "@open-base/core/access/identity/infrastructure/adapters/system-identity-login.adapter"
import { VerifyExternalAccessTokenAdapter } from "@open-base/core/access/identity/infrastructure/adapters/verify-external-access-token.adapter"

type ExternalAccessTokenAccountResolution =
  | Readonly<{ kind: "not_external" }>
  | (Readonly<{ kind: "accepted" }> & VerifiedExternalAccount)
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable" }>

type OperationOptions = Parameters<VerifyExternalAccessTokenAdapter["verify"]>[0] &
  Readonly<{ env: SystemD1Context["env"] }>

/** 検証した外部の主体を、登録済みの有効なアカウントに結びつける。 */
export class ResolveExternalAccessTokenAccountAdapter {
  constructor(private readonly c: Context) {}
  async resolve(
    options: OperationOptions,
    input: {
      token: string
      now: Date
    },
  ): Promise<ExternalAccessTokenAccountResolution> {
    if (!VerifyExternalAccessTokenAdapter.recognizes(input.token)) {
      return { kind: "not_external" }
    }

    const verified = await new VerifyExternalAccessTokenAdapter(this.c).verify(options, input)

    if (verified.kind !== "verified") {
      return verified
    }

    try {
      const login = await new SystemIdentityLoginAdapter(this.c).find("oidc", verified.subject)

      if (login instanceof Error) {
        return { kind: "unavailable" }
      }

      if (login === null || login.account.status !== "active") {
        return { kind: "rejected" }
      }

      return {
        kind: "accepted",
        accountId: login.account.id,
        tokenVersion: login.account.tokenVersion,
        identityBindingId: login.identity.id,
        issuedAtMs: verified.issuedAtMs,
        expiresAtMs: verified.expiresAtMs,
      }
    } catch (caught) {
      return VerifyExternalAccessTokenAdapter.failure(options.purpose, caught)
    }
  }
}
