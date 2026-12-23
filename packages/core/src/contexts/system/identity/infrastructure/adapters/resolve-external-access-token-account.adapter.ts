import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { ExternalAccessTokenVerificationKeyAdapter } from "@open-base/core/system/identity/infrastructure/adapters/external-access-token-verification-key.adapter"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import type { VerifiedExternalAccount } from "@open-base/core/system/identity/domain/values/verified-external-account.value"
import { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-identity-login.adapter"
import { decodeProtectedHeader, errors, jwtVerify, type JWTPayload } from "jose"
import { z } from "zod"

type Bindings = SystemD1Context["env"] &
  Readonly<{
    IDENTITY_JWKS?: string
    IDENTITY_ISSUER?: string
    IDENTITY_AUDIENCE?: string
    IDENTITY_ACCESS_TOKEN_ISSUER?: string
    IDENTITY_ACCESS_TOKEN_AUDIENCE?: string
    /** Service Binding RPC入口だけが受理するaud。未設定ならRPC入口は全て拒否する。 */
    SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE?: string
  }>

/**
 * 外部access tokenを受け取る入口。HTTP APIの `api` と、同じaccountのWorkerから
 * Service Binding RPCで呼ばれる `service_binding` は、audと必須claimを分けて検証する。
 */
type ExternalAccessTokenPurpose = "api" | "service_binding"

const serviceBindingClaimsSchema = z.object({
  sub: z.string(),
  client_id: z.string().min(1).max(200),
  scope: z.string().min(1).max(2_000),
  iat: z.number().int(),
  exp: z.number().int(),
  jti: z.string().min(1).max(512),
})

const apiClaimsSchema = serviceBindingClaimsSchema.extend({
  email: z.string().email().max(254),
  email_verified: z.literal(true),
  name: z.string().min(1).max(200),
})

type ExternalAccessTokenAccountResolution =
  | Readonly<{ kind: "not_external" }>
  | (Readonly<{ kind: "accepted" }> & VerifiedExternalAccount)
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable" }>

type Acceptance = Readonly<{
  issuer: string
  audience: string
  /** もう一方の入口のaud。tokenのaudに含まれていれば拒否する。 */
  foreignAudience: string | null
  claimsSchema: z.ZodType<z.output<typeof serviceBindingClaimsSchema>>
  /** trueなら、audは単一値でなければならない。 */
  singleAudience: boolean
  /** trueなら、委任・交換を表す `act` claimを持つtokenを拒否する。 */
  rejectsActor: boolean
  /** trueなら、検証鍵の取得失敗をtokenの拒否ではなくunavailableとして返す。 */
  reportsKeyFetchFailure: boolean
}>

function hasExternalAccessTokenHeader(token: string): boolean {
  try {
    const header = decodeProtectedHeader(token)

    return header.alg === "EdDSA" && header.typ === "at+jwt"
  } catch {
    return false
  }
}

function configured(value: string | undefined): string | null {
  return value !== undefined && value.length > 0 ? value : null
}

function readAcceptance(env: Bindings, purpose: ExternalAccessTokenPurpose): Acceptance | null {
  const issuer = configured(env.IDENTITY_ACCESS_TOKEN_ISSUER ?? env.IDENTITY_ISSUER)
  const apiAudience = configured(env.IDENTITY_ACCESS_TOKEN_AUDIENCE)
  const serviceBindingAudience = configured(env.SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE)
  if (issuer === null) {
    return null
  }
  // 二つの入口が同じaudを共有すると、片方向けのtokenがもう片方でも通る。設定誤りとして両方で拒否する。
  if (apiAudience !== null && apiAudience === serviceBindingAudience) {
    return null
  }

  if (purpose === "api") {
    if (apiAudience === null) {
      return null
    }
    return {
      issuer,
      audience: apiAudience,
      foreignAudience: serviceBindingAudience,
      claimsSchema: apiClaimsSchema,
      singleAudience: false,
      rejectsActor: false,
      reportsKeyFetchFailure: false,
    }
  }

  // 外部IdPのログイン用tokenと同じaudなら、ログイン用tokenをRPCへ流用できる。設定誤りとして拒否する。
  if (
    serviceBindingAudience === null ||
    serviceBindingAudience === configured(env.IDENTITY_AUDIENCE)
  ) {
    return null
  }
  return {
    issuer,
    audience: serviceBindingAudience,
    foreignAudience: apiAudience,
    claimsSchema: serviceBindingClaimsSchema,
    singleAudience: true,
    rejectsActor: true,
    reportsKeyFetchFailure: true,
  }
}

function hasAcceptableAudience(payload: JWTPayload, acceptance: Acceptance): boolean {
  const audiences = typeof payload.aud === "string" ? [payload.aud] : (payload.aud ?? [])
  if (acceptance.foreignAudience !== null && audiences.includes(acceptance.foreignAudience)) {
    return false
  }

  return !acceptance.singleAudience || audiences.length === 1
}

/** remote JWKSの取得失敗か。署名・claimの不正はjoseの個別errorになり、ここには含めない。 */
function isKeyFetchFailure(caught: unknown): boolean {
  return (
    !(caught instanceof errors.JOSEError) ||
    caught instanceof errors.JWKSTimeout ||
    caught instanceof errors.JWKSInvalid ||
    caught.code === "ERR_JOSE_GENERIC"
  )
}

/** 外部IdPのaccess tokenを、入口ごとのaudと必須claimで検証して既存のSystem Accountへ解決する。 */
type OperationOptions = Readonly<{ env: Bindings; purpose: ExternalAccessTokenPurpose }>
export class ResolveExternalAccessTokenAccountAdapter {
  constructor(private readonly c: Context) {}
  async resolve(
    options: OperationOptions,
    input: {
      token: string
      now: Date
    },
  ): Promise<ExternalAccessTokenAccountResolution> {
    const props = { ...input, env: options.env }

    if (!hasExternalAccessTokenHeader(props.token)) {
      return { kind: "not_external" }
    }

    const acceptance = readAcceptance(props.env, options.purpose)

    if (acceptance === null) {
      return { kind: "rejected" }
    }

    const verificationKey = await new ExternalAccessTokenVerificationKeyAdapter(this.c).resolve({
      issuer: acceptance.issuer,
      jwks: props.env.IDENTITY_JWKS,
    })

    if (verificationKey instanceof Error) {
      return { kind: "unavailable" }
    }

    try {
      const verified = await jwtVerify(props.token, verificationKey, {
        algorithms: ["EdDSA"],
        issuer: acceptance.issuer,
        audience: acceptance.audience,
        typ: "at+jwt",
        requiredClaims: ["sub", "iat", "exp", "jti", "client_id", "scope"],
        currentDate: props.now,
        clockTolerance: 5,
      })

      if (!hasAcceptableAudience(verified.payload, acceptance)) {
        return { kind: "rejected" }
      }

      if (acceptance.rejectsActor && verified.payload.act !== undefined) {
        return { kind: "rejected" }
      }

      const claims = acceptance.claimsSchema.safeParse(verified.payload)

      if (!claims.success || claims.data.exp <= claims.data.iat) {
        return { kind: "rejected" }
      }

      const subject = IdentitySubjectValue.create(claims.data.sub)

      if (subject instanceof Error) {
        return { kind: "rejected" }
      }

      const login = await new SystemIdentityLoginAdapter(this.c).find("oidc", subject.value)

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
        issuedAtMs: claims.data.iat * 1000,
        expiresAtMs: claims.data.exp * 1000,
      }
    } catch (caught) {
      if (acceptance.reportsKeyFetchFailure && isKeyFetchFailure(caught)) {
        return { kind: "unavailable" }
      }

      return { kind: "rejected" }
    }
  }
}
