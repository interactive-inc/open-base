import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import type { SystemSignedInSession } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import {
  ResolveExternalAccessTokenAccountAdapter,
  type ExternalAccessTokenAccountResolution,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/resolve-external-access-token-account.adapter"
import type {
  SystemExternalIdentityContext,
  SystemJwtSecretContext,
} from "@open-base/core/system/identity/interface/ports/system-context"
import type { AccessTokenClaims } from "@open-base/core/system/identity/lib/authentication/access-token-claims"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemAccessTokenSecretValue } from "@open-base/core/system/identity/domain/values/auth/system-access-token-secret.value"
import { ReadAccessTokenState } from "@open-base/core/system/identity/interface/queries/read-access-token-state"
import { AccessTokenService } from "@open-base/core/system/identity/lib/auth/access-token-service"
import { SYSTEM_ACCESS_TOKEN_PROFILE } from "@open-base/core/system/identity/lib/auth/system-access-token-profile"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"

type Bindings = (SystemD1Context & SystemExternalIdentityContext & SystemJwtSecretContext)["env"]

type BearerAccountResolution =
  | Readonly<{
      kind: "accepted"
      accountId: ReturnType<typeof zAccountId.parse>
      tokenVersion: number
      readAuthentication: SystemReadAuthentication
      systemAccessToken?: AccessTokenClaims
    }>
  | Readonly<{ kind: "rejected"; reason: string }>
  | Readonly<{ kind: "unavailable" }>

async function resolveSystemSession(
  c: Context,
  props: {
    token: string
    env: Bindings
    now: Date
  },
): Promise<BearerAccountResolution> {
  const secret = SystemAccessTokenSecretValue.create(props.env.JWT_SECRET ?? "")
  if (!(secret instanceof SystemAccessTokenSecretValue)) {
    return { kind: "unavailable" }
  }

  const claims = await new AccessTokenService({ profile: SYSTEM_ACCESS_TOKEN_PROFILE }).verify(
    props.token,
    secret.toString(),
    new Date(c.var.wallTime()),
  )
  if (claims instanceof Error) {
    return { kind: "rejected", reason: "invalid token" }
  }

  const accountId = zAccountId.safeParse(claims.sub)
  if (!accountId.success) {
    return { kind: "rejected", reason: "invalid token" }
  }

  const authentication = await new ReadAccessTokenState(c).resolve({
    accountId: accountId.data,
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
      accountId: accountId.data,
      tokenVersion: authentication.account.tokenVersion,
      systemAccessToken: claims,
      readAuthentication: {
        accountId: accountId.data,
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

/** 署名とIdentity bindingを検証済みの外部access tokenの主体。 */
export type VerifiedExternalAccessTokenAccount = Extract<
  ExternalAccessTokenAccountResolution,
  Readonly<{ kind: "accepted" }>
>

/** Bearerを外部access tokenまたは従来System sessionとしてAccountへ解決する。 */
type OperationOptions = Readonly<{ env: Bindings }>
export class ResolveBearerAccountAdapter {
  constructor(private readonly c: Context) {}

  forIdentity(options: OperationOptions) {
    return Object.freeze({
      resolve: this.resolve.bind(this, options),
      resolveSignedIn: this.resolveSignedIn.bind(this),
      resolveVerifiedExternal: this.resolveVerifiedExternal.bind(this),
    })
  }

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

    return await resolveSystemSession(this.c, { ...input, env: options.env })
  }

  /**
   * 製品のcompositionが検証したサインイン済みセッションを、Accountの現在状態と照合する。
   * セッション作成時のtoken版が現在の値と違えば、Accountの停止や失効の後のセッションとして拒否する。
   */
  async resolveSignedIn(
    input: Readonly<{ session: SystemSignedInSession; now: Date }>,
  ): Promise<BearerAccountResolution> {
    const session = input.session
    const accountId = zAccountId.safeParse(session.accountId)

    if (!accountId.success) {
      return { kind: "rejected", reason: "invalid session" }
    }

    if (
      !Number.isSafeInteger(session.expiresAt.getTime()) ||
      !Number.isSafeInteger(session.createdAt.getTime()) ||
      session.createdAt.getTime() > input.now.getTime() ||
      session.expiresAt.getTime() <= input.now.getTime()
    ) {
      return { kind: "rejected", reason: "session expired" }
    }

    const authentication = await new ReadAccessTokenState(this.c).resolve({
      accountId: accountId.data,
      tokenVersion: session.accountTokenVersion,
      issuedAtMs: session.createdAt.getTime(),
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
      accountId: accountId.data,
      tokenVersion: authentication.account.tokenVersion,
      readAuthentication: {
        accountId: accountId.data,
        tokenVersion: authentication.account.tokenVersion,
        issuedAtMs: session.createdAt.getTime(),
        expiresAtMs: session.expiresAt.getTime(),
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
    input: Readonly<{ external: VerifiedExternalAccessTokenAccount; now: Date }>,
  ): Promise<BearerAccountResolution> {
    const external = input.external
    const accountId = zAccountId.safeParse(external.accountId)

    if (!accountId.success) {
      return { kind: "rejected", reason: "invalid token" }
    }

    const authentication = await new ReadAccessTokenState(this.c).resolve({
      accountId: accountId.data,
      tokenVersion: external.tokenVersion,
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
      accountId: accountId.data,
      tokenVersion: external.tokenVersion,
      readAuthentication: {
        accountId: accountId.data,
        tokenVersion: external.tokenVersion,
        issuedAtMs: external.issuedAtMs,
        expiresAtMs: external.expiresAtMs,
        machineCredentialId: null,
        identityBindingId: external.identityBindingId,
        sessionFamilyId: null,
      },
    }
  }
}
