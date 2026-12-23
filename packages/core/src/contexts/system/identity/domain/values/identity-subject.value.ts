import { EmailValue } from "@open-base/core/system/identity/domain/values/email.value"
import { z } from "zod"

const schema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x20-\x7e]+$/)
  .brand<"IdentitySubject">()

type Props = Readonly<{ value: z.output<typeof schema> }>

/**
 * Identity providerが発行する不透明な主体識別子。
 * 値を正規化せず、比較時は大文字小文字を区別する。
 */
export class IdentitySubjectValue {
  readonly value

  private constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  /** 外部発行者の識別子は、発行された文字列のまま検証する。 */
  static create(value: unknown): IdentitySubjectValue | Error {
    const parsed = schema.safeParse(value)

    return parsed.success ? new IdentitySubjectValue({ value: parsed.data }) : parsed.error
  }

  /** パスワード認証のメールは、正規化した値を主体の識別子にする。 */
  static fromEmail(value: string): IdentitySubjectValue | Error {
    const email = EmailValue.create(value)

    if (email instanceof Error) {
      return email
    }

    // メールとして届けられる長さは、識別子の上限より短い。
    if (email.value.length > 254) {
      return new Error("identity subject email is too long")
    }

    return IdentitySubjectValue.create(email.value)
  }
}
