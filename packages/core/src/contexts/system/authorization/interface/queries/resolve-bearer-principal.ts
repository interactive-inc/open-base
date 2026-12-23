import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"
import type {
  SystemExternalIdentityContext,
  SystemJwtSecretContext,
} from "@open-base/core/system/identity/interface/ports/system-context"
import {
  ResolveBearerAccount,
  type VerifiedExternalAccessTokenAccount,
} from "@open-base/core/system/identity/interface/queries/resolve-bearer-account"
import type { AccessTokenClaims } from "@open-base/core/system/identity/lib/access-token-claims"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/system-read-authentication"

type BearerPrincipalResolution =
  | Readonly<{
      kind: "authorized"
      accountId: AccountId
      tokenVersion: number
      readAuthentication: SystemReadAuthentication
      /** Systemが発行したaccess tokenで認証したときだけ持つ。 */
      systemAccessToken: AccessTokenClaims | undefined
      permissionKeys: ReadonlySet<string>
      scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
      roleKeys: ReadonlyArray<string>
    }>
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable"; stage: "authentication" | "authorization" }>

type Credential =
  | Readonly<{
      signedInSession: Parameters<ResolveBearerAccount["resolveSignedIn"]>[0]["session"]
    }>
  | Readonly<{ token: string }>
  | Readonly<{ serviceBindingAccount: VerifiedExternalAccessTokenAccount }>

type Props = Readonly<{
  env: (SystemD1Context & SystemExternalIdentityContext & SystemJwtSecretContext)["env"]
  credential: Credential
  now: Date
}>

/**
 * Bearerを外部access tokenまたはSystem sessionとして検証し、主体と現在のglobal権限を返す。
 * Service Binding RPCが検証済みの主体を渡したときは、tokenを読まずに同じ照合だけを通す。
 * 拒否理由は返さず、Account状態の推測を防ぐ。HTTP middlewareへの注入は呼び出し側が行う。
 */
export class ResolveBearerPrincipal {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<BearerPrincipalResolution> {
    if (!Number.isSafeInteger(props.now.getTime())) {
      return { kind: "unavailable", stage: "authorization" }
    }

    const account = await this.resolveAccount(props)

    if (account.kind === "unavailable") {
      return { kind: "unavailable", stage: "authentication" }
    }

    if (account.kind === "rejected") {
      return { kind: "rejected" }
    }

    const authorization = await new SystemD1AuthorizationAdapter(this.c).resolveForAccount({
      accountId: account.accountId,
      resource: null,
      at: props.now,
    })

    if (authorization instanceof Error) {
      return { kind: "unavailable", stage: "authorization" }
    }

    if (authorization === null) {
      return { kind: "rejected" }
    }

    return {
      kind: "authorized",
      accountId: account.accountId,
      tokenVersion: account.tokenVersion,
      readAuthentication: account.readAuthentication,
      systemAccessToken: account.systemAccessToken,
      permissionKeys: authorization.permissionKeys,
      scopedPermissionKeys: authorization.scopedPermissionKeys,
      roleKeys: authorization.roleKeys,
    }
  }

  private resolveAccount(props: Props) {
    const accounts = new ResolveBearerAccount(this.c)

    if ("token" in props.credential) {
      return accounts.resolve({ env: props.env }, { token: props.credential.token, now: props.now })
    }

    if ("signedInSession" in props.credential) {
      return accounts.resolveSignedIn({ session: props.credential.signedInSession, now: props.now })
    }

    return accounts.resolveVerifiedExternal({
      external: props.credential.serviceBindingAccount,
      now: props.now,
    })
  }
}
