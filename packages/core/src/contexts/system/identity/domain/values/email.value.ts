import { InvalidEmailError } from "@open-base/core/system/identity/domain/errors"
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

  toString(): string {
    return this.value
  }
}
