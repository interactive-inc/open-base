import { EmailValue } from "@open-base/core/system/identity/domain/values/identity/email.value"
import { z } from "zod"

export type IdentitySubject = z.infer<typeof identitySubjectSchema>

/**
 * Identity providerが発行する不透明な主体識別子。
 * 値を正規化せず、比較時は大文字小文字を区別する。
 */
export const identitySubjectSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x20-\x7e]+$/)
  .brand<"IdentitySubject">()

/** パスワード認証のメールは正規化し、外部発行者の識別子はそのまま検証する。 */
export function restoreIdentitySubject(value: unknown, source: "email" | "issuer") {
  const parsed =
    source === "email"
      ? EmailValue.schema.pipe(z.string().max(254)).pipe(identitySubjectSchema).safeParse(value)
      : identitySubjectSchema.safeParse(value)
  return parsed.success ? parsed.data : parsed.error
}
