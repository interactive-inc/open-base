import { z } from "zod"

/** 既存の本人との対応を明示したアプリだけを信頼する。鍵の参照先や秘密鍵は受け取らない。 */
export const applicationAccessSchema = z.strictObject({
  issuer: z
    .string()
    .max(512)
    .url()
    .refine((text) => {
      const url = URL.parse(text)
      return (
        url !== null &&
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        text === text.trim()
      )
    }),
  audience: z.string().trim().min(1).max(256),
  public_key: z.strictObject({
    kty: z.literal("OKP"),
    crv: z.literal("Ed25519"),
    x: z.string().regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/),
    kid: z.string().trim().min(1).max(100),
    alg: z.literal("EdDSA").optional(),
    use: z.literal("sig").optional(),
  }),
  operations: z
    .array(z.enum(["whoami", "permissions:read"]))
    .min(1)
    .max(2)
    .refine((items) => new Set(items).size === items.length),
  identity_binding_ids: z
    .array(z.uuid().lowercase())
    .min(1)
    .max(200)
    .refine((items) => new Set(items).size === items.length),
})
