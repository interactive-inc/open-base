import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1AuthorizationAdapter } from "@open-base/core/access/authorization/infrastructure/adapters/system-authorization.adapter"
import { ResolveBearerAccount } from "@open-base/core/access/identity/interface/queries/resolve-bearer-account"
import type { VerifiedExternalAccount } from "@open-base/core/access/identity/domain/values/verified-external-account.value"
import type { SystemReadAuthentication } from "@open-base/core/access/identity/domain/values/system-read-authentication.value"

type BearerPrincipalResolution =
  | Readonly<{
      kind: "authorized"
      accountId: AccountIdValue["value"]
      tokenVersion: number
      readAuthentication: SystemReadAuthentication
      /** Systemが発行したaccess tokenで認証したときだけ持つ。 */
      systemAccessToken:
        | Readonly<{
            sub: AccountIdValue["value"]
            ver: number
            issuedAtMs: number
            machineCredentialId?: string
          }>
        | undefined
      permissionKeys: ReadonlySet<string>
      scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
      roleKeys: ReadonlyArray<string>
    }>
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable"; stage: "authentication" | "authorization" }>

type Credential =
  | Readonly<{
      /** compositionが検証したセッションのうち、Accountの現在状態と照合する項目。 */
      signedInSession: Readonly<{
        accountId: string
        accountTokenVersion: number
        createdAt: Date
        expiresAt: Date
      }>
    }>
  | Readonly<{ token: string }>
  | Readonly<{ serviceBindingAccount: VerifiedExternalAccount }>

type Props = Readonly<{
  env: Parameters<ResolveBearerAccount["resolve"]>[0]["env"]
  credential: Credential
  now: Date
}>

/**
 * Bearerを外部access tokenまたはSystem sessionとして検証し、主体と現在のglobal権限を返す。
 * Service Binding RPCが検証済みの主体を渡したときは、tokenを読まずに同じ照合だけを通す。
 * 拒否理由は返さず、Account状態の推測を防ぐ。HTTP middlewareへの注入は呼び出し側が行う。
 */
export class ResolveBearerPrincipal {
  constructor(
    private readonly c: Context,
    /** 本人確認を通した後、権限の根拠を読み取る前に、導入先が所属を最新にする。 */
    private readonly beforeAuthorization?: (accountId: AccountIdValue["value"]) => Promise<void>,
  ) {
    Object.freeze(this)
  }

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

    await this.beforeAuthorization?.(account.accountId)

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
