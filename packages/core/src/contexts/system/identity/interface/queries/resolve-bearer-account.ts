import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResolveExternalAccessTokenAccountAdapter } from "@open-base/core/system/identity/infrastructure/adapters/resolve-external-access-token-account.adapter"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import type { VerifiedExternalAccount } from "@open-base/core/system/identity/domain/values/verified-external-account.value"
import { SystemAccessTokenSecretValue } from "@open-base/core/system/identity/domain/values/system-access-token-secret.value"
import { ReadAccessTokenState } from "@open-base/core/system/identity/interface/queries/read-access-token-state"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

type Bindings = Parameters<ResolveExternalAccessTokenAccountAdapter["resolve"]>[0]["env"] &
  Readonly<{ JWT_SECRET?: string }>

/** 製品のcompositionが検証したサインイン済みセッションのうち、Accountの現在状態と照合する項目。 */
type SignedInSession = Readonly<{
  accountId: string
  accountTokenVersion: number
  createdAt: Date
  expiresAt: Date
}>

type BearerAccountResolution =
  | Readonly<{
      kind: "accepted"
      accountId: AccountIdValue["value"]
      tokenVersion: number
      readAuthentication: SystemReadAuthentication
      /** このリポジトリが発行したtokenで来たときだけ持つ、署名を検証済みのclaim。 */
      systemAccessToken?: Readonly<{
        sub: AccountIdValue["value"]
        ver: number
        issuedAtMs: number
        machineCredentialId?: string
      }>
    }>
  | Readonly<{ kind: "rejected"; reason: string }>
  | Readonly<{ kind: "unavailable" }>

/** Bearerを外部access tokenまたは従来System sessionとしてAccountへ解決する。 */
type OperationOptions = Readonly<{ env: Bindings }>
export class ResolveBearerAccount {
  constructor(private readonly c: Context) {}

  async resolve(
    options: OperationOptions,
    input: { token: string; now: Date },
  ): Promise<BearerAccountResolution> {
    const external = await new ResolveExternalAccessTokenAccountAdapter(this.c).resolve(
      {
        env: options.env,
        purpose: "api",
      },
      input,
    )

    if (external.kind === "accepted") {
      return await this.resolveVerifiedExternal({ external, now: input.now })
    }

    if (external.kind === "rejected") {
      return { kind: "rejected", reason: "invalid token" }
    }

    if (external.kind === "unavailable") {
      return { kind: "unavailable" }
    }

    return await this.resolveSystemSession({ ...input, env: options.env })
  }

  /**
   * 製品のcompositionが検証したサインイン済みセッションを、Accountの現在状態と照合する。
   * セッション作成時のtoken版が現在の値と違えば、Accountの停止や失効の後のセッションとして拒否する。
   */
  async resolveSignedIn(
    input: Readonly<{ session: SignedInSession; now: Date }>,
  ): Promise<BearerAccountResolution> {
    if (!AccountIdValue.isValid(input.session.accountId)) {
      return { kind: "rejected", reason: "invalid session" }
    }

    if (
      !Number.isSafeInteger(input.session.expiresAt.getTime()) ||
      !Number.isSafeInteger(input.session.createdAt.getTime()) ||
      input.session.createdAt.getTime() > input.now.getTime() ||
      input.session.expiresAt.getTime() <= input.now.getTime()
    ) {
      return { kind: "rejected", reason: "session expired" }
    }

    const authentication = await new ReadAccessTokenState(this.c).resolve({
      accountId: input.session.accountId,
      tokenVersion: input.session.accountTokenVersion,
      issuedAtMs: input.session.createdAt.getTime(),
      sessionFamilyId: null,
      at: input.now,
    })

    if (authentication instanceof Error) {
      return { kind: "unavailable" }
    }

    if (authentication.kind === "rejected") {
      return { kind: "rejected", reason: "invalid session" }
    }

    return {
      kind: "accepted",
      accountId: input.session.accountId,
      tokenVersion: authentication.account.tokenVersion,
      readAuthentication: {
        accountId: input.session.accountId,
        tokenVersion: authentication.account.tokenVersion,
        issuedAtMs: input.session.createdAt.getTime(),
        expiresAtMs: input.session.expiresAt.getTime(),
        machineCredentialId: null,
        identityBindingId: null,
        sessionFamilyId: null,
      },
    }
  }

  /**
   * 検証済みの外部access tokenの主体を、Accountの現在状態と照合して認証結果にする。
   * HTTPのBearerとService Binding RPCが同じ照合を通るよう、ここだけで組み立てる。
   */
  async resolveVerifiedExternal(
    input: Readonly<{ external: VerifiedExternalAccount; now: Date }>,
  ): Promise<BearerAccountResolution> {
    if (!AccountIdValue.isValid(input.external.accountId)) {
      return { kind: "rejected", reason: "invalid token" }
    }

    const authentication = await new ReadAccessTokenState(this.c).resolve({
      accountId: input.external.accountId,
      tokenVersion: input.external.tokenVersion,
      issuedAtMs: 0,
      sessionFamilyId: null,
      at: input.now,
    })

    if (authentication instanceof Error) {
      return { kind: "unavailable" }
    }

    if (authentication.kind === "rejected") {
      return { kind: "rejected", reason: "invalid token" }
    }

    return {
      kind: "accepted",
      accountId: input.external.accountId,
      tokenVersion: input.external.tokenVersion,
      readAuthentication: {
        accountId: input.external.accountId,
        tokenVersion: input.external.tokenVersion,
        issuedAtMs: input.external.issuedAtMs,
        expiresAtMs: input.external.expiresAtMs,
        machineCredentialId: null,
        identityBindingId: input.external.identityBindingId,
        sessionFamilyId: null,
      },
    }
  }

  /** このリポジトリが発行したaccess tokenを検証し、Accountの現在状態と照合する。 */
  private async resolveSystemSession(props: {
    token: string
    env: Bindings
    now: Date
  }): Promise<BearerAccountResolution> {
    const secret = SystemAccessTokenSecretValue.create(props.env.JWT_SECRET ?? "")

    if (!(secret instanceof SystemAccessTokenSecretValue)) {
      return { kind: "unavailable" }
    }

    const claims = await new SystemAccessTokenAdapter(this.c).verify({
      token: props.token,
      secret: secret.toString(),
      now: new Date(this.c.var.wallTime()),
    })

    if (claims instanceof Error) {
      return { kind: "rejected", reason: "invalid token" }
    }

    const authentication = await new ReadAccessTokenState(this.c).resolve({
      accountId: claims.sub,
      tokenVersion: claims.ver,
      issuedAtMs: claims.issuedAtMs,
      machineCredentialId: claims.machineCredentialId,
      sessionFamilyId: claims.sid ?? null,
      at: props.now,
    })

    if (authentication instanceof Error) {
      return { kind: "unavailable" }
    }

    if (authentication.kind === "accepted") {
      return {
        kind: "accepted",
        accountId: claims.sub,
        tokenVersion: authentication.account.tokenVersion,
        systemAccessToken: claims,
        readAuthentication: {
          accountId: claims.sub,
          tokenVersion: authentication.account.tokenVersion,
          issuedAtMs: claims.issuedAtMs,
          expiresAtMs: claims.exp * 1000,
          machineCredentialId: claims.machineCredentialId ?? null,
          identityBindingId: null,
          sessionFamilyId: claims.sid ?? null,
          machinePrincipalKind: authentication.machine?.kind ?? null,
        },
      }
    }

    if (authentication.reason === "invalid_account_token_version") {
      return { kind: "unavailable" }
    }

    if (authentication.reason === "account_not_found") {
      return { kind: "rejected", reason: "account not found" }
    }

    if (authentication.reason === "account_inactive") {
      return { kind: "rejected", reason: "account is not active" }
    }

    if (authentication.reason === "token_version_mismatch") {
      return { kind: "rejected", reason: "token has been revoked" }
    }

    return { kind: "rejected", reason: "invalid token" }
  }
}
