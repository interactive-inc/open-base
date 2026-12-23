import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccessTokenSecretValue } from "@open-base/core/system/identity/domain/values/system-access-token-secret.value"
import { jwtVerify, SignJWT } from "jose"
import { z } from "zod"

const TOKEN_TYPE = "at+jwt"
const ISSUER = "urn:system:account"
const AUDIENCE = "urn:system:api"
const MAX_AGE_SECONDS = 60 * 60

const claimsSchema = z
  .object({
    sub: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    ver: z.number().int().nonnegative(),
    purpose: z.literal("api-session"),
    iss: z.literal(ISSUER),
    aud: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
    jti: z.string().min(1),
    iat: z.number().int().nonnegative(),
    issuedAtMs: z.number().int().nonnegative(),
    sid: z
      .string()
      .regex(/^\S{1,255}$/)
      .optional(),
    machineCredentialId: z
      .string()
      .regex(/^\S{1,255}$/)
      .optional(),
    exp: z.number().int().positive(),
  })
  .strict()
  .refine(
    (claims) => claims.sid === undefined || claims.machineCredentialId === undefined,
    "session-bound tokens cannot carry a machine credential",
  )

type IssueProps = Readonly<{
  accountId: AccountIdValue["value"]
  tokenVersion: number
  sessionFamilyId?: string
  machineCredentialId?: string
  secret: string
  now: Date
}>

type VerifyProps = Readonly<{ token: string; secret: string; now: Date }>

/** 製品名を含まない固定の発行者と宛先で、Accountだけを主体にするSystem access tokenを署名し検証する。 */
export class SystemAccessTokenAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async issue(props: IssueProps): Promise<string | Error> {
    const configurationError = this.configurationError(props)

    if (configurationError !== null) {
      return configurationError
    }

    const issuedAt = Math.floor(props.now.getTime() / 1_000)

    const claims = claimsSchema.safeParse({
      sub: props.accountId,
      ver: props.tokenVersion,
      purpose: "api-session",
      iss: ISSUER,
      aud: AUDIENCE,
      jti: crypto.randomUUID(),
      iat: issuedAt,
      issuedAtMs: props.now.getTime(),
      ...(props.sessionFamilyId === undefined ? {} : { sid: props.sessionFamilyId }),
      ...(props.machineCredentialId === undefined
        ? {}
        : { machineCredentialId: props.machineCredentialId }),
      exp: issuedAt + MAX_AGE_SECONDS,
    })

    if (!claims.success) {
      return new Error("System access token claims are invalid")
    }

    try {
      return await new SignJWT(claims.data)
        .setProtectedHeader({ alg: "HS256", typ: TOKEN_TYPE })
        .sign(new TextEncoder().encode(props.secret))
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to create System access token")
    }
  }

  async verify(props: VerifyProps): Promise<z.output<typeof claimsSchema> | Error> {
    const configurationError = this.configurationError(props)

    if (configurationError !== null) {
      return configurationError
    }

    try {
      const verified = await jwtVerify(props.token, new TextEncoder().encode(props.secret), {
        algorithms: ["HS256"],
        typ: TOKEN_TYPE,
        issuer: ISSUER,
        audience: AUDIENCE,
        maxTokenAge: MAX_AGE_SECONDS,
        currentDate: props.now,
      })

      const claims = claimsSchema.safeParse(verified.payload)

      if (!claims.success) {
        return new Error("System access token claims are invalid")
      }

      if (
        claims.data.exp - claims.data.iat > MAX_AGE_SECONDS ||
        Math.floor(claims.data.issuedAtMs / 1_000) !== claims.data.iat
      ) {
        return new Error("System access token does not match the required profile")
      }

      return claims.data
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to verify System access token")
    }
  }

  private configurationError(props: Readonly<{ secret: string; now: Date }>): Error | null {
    if (!Number.isSafeInteger(props.now.getTime())) {
      return new Error("System access token time is invalid")
    }

    const secret = SystemAccessTokenSecretValue.create(props.secret)

    return secret instanceof Error ? secret : null
  }
}
