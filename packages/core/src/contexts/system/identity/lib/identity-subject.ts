import { EmailValue } from "@open-base/core/system/identity/domain/values/email.value"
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
export function restoreIdentitySubject(value: string, source: "email" | "issuer") {
  if (source === "issuer") {
    const subject = identitySubjectSchema.safeParse(value)
    return subject.success ? subject.data : subject.error
  }
  const email = EmailValue.create(value)
  if (email instanceof Error) {
    return email
  }
  const subject = z.string().max(254).pipe(identitySubjectSchema).safeParse(email.toString())
  return subject.success ? subject.data : subject.error
}
