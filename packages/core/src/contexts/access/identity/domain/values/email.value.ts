import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { InvalidEmailError } from "@open-base/core/access/identity/domain/errors"
import { z } from "zod"

type Props = Readonly<{ value: string }>

const schema = z.string().trim().toLowerCase().pipe(z.email())

/** 前後の空白を除き、小文字にそろえたメールアドレス。 */
export class EmailValue {
  readonly value: string

  private constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  static create(value: string): EmailValue | InvalidEmailError {
    const parsed = schema.safeParse(value)

    return parsed.success ? new EmailValue({ value: parsed.data }) : new InvalidEmailError()
  }

  /** 一括登録では SQLite の lower() と同じく、ASCII の大小だけを区別せずに重複を確かめる。 */
  static areDistinctAccounts(emails: readonly string[]): boolean {
    return hasUniqueKeys(emails, (email) =>
      email.replace(/[A-Z]/g, (character) => character.toLowerCase()),
    )
  }

  toString(): string {
    return this.value
  }
}
