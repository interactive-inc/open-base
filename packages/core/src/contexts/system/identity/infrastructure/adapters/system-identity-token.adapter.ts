import type { Context } from "@open-base/core/lib/database/execution-context"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import { jwtVerify, type JWTVerifyGetKey } from "jose"
import { z } from "zod"

const claimsSchema = z.object({
  sub: z.string(),
  email: z.string().min(1).max(254),
  email_verified: z.boolean(),
  name: z.string().min(1).max(200),
  iat: z.number(),
  /** 利用者が認証した時刻。再認証の新しさはこの値で判定する。 */
  auth_time: z.number().optional(),
  exp: z.number(),
  jti: z.string().min(1),
})

type SystemIdentityTokenClaims = Omit<z.infer<typeof claimsSchema>, "sub"> &
  Readonly<{ sub: IdentitySubjectValue["value"] }>

type VerifyProps = Readonly<{
  token: string
  verificationKey: JWTVerifyGetKey
  issuer: string
  audience: string
  /**
   * ログインに使わせないaud。同じ発行者が別の入口向けに発行したtokenを、
   * audの一つにでも含むならSystem Sessionへ交換させない。未設定・空なら何も除かない。
   */
  excludedAudience: string | undefined
  now: Date
}>

/** 外部Identity tokenの署名・issuer・audience・期限・claimsを検証する。 */
export class SystemIdentityTokenAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(
    props: VerifyProps,
  ): Promise<SystemIdentityTokenClaims | Readonly<{ reason: "invalid_token" }>> {
    try {
      const verified = await jwtVerify(props.token, props.verificationKey, {
        algorithms: ["EdDSA"],
        issuer: props.issuer,
        audience: props.audience,
        currentDate: props.now,
      })

      const audiences =
        typeof verified.payload.aud === "string" ? [verified.payload.aud] : verified.payload.aud

      if (
        props.excludedAudience !== undefined &&
        props.excludedAudience.length > 0 &&
        audiences?.includes(props.excludedAudience) === true
      ) {
        return { reason: "invalid_token" }
      }

      const claims = claimsSchema.safeParse(verified.payload)

      if (!claims.success) {
        return { reason: "invalid_token" }
      }

      const subject = IdentitySubjectValue.create(claims.data.sub)

      return subject instanceof Error
        ? { reason: "invalid_token" }
        : { ...claims.data, sub: subject.value }
    } catch {
      return { reason: "invalid_token" }
    }
  }
}
