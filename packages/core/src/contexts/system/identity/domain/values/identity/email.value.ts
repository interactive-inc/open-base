import { InvalidEmailError } from "@open-base/core/system/identity/domain/errors"
import { z } from "zod"

type Props = Readonly<{ value: string }>

export class EmailValue {
  static readonly schema = z.preprocess(
    (value) => (typeof value === "string" ? EmailValue.normalizeEmail(value) : value),
    z.email(),
  )
  readonly value: string

  private static normalizeEmail(value: string): string {
    return value.trim().toLowerCase()
  }

  private constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  static create(value: string): EmailValue | InvalidEmailError {
    const parsed = EmailValue.schema.safeParse(value)

    return parsed.success ? new EmailValue({ value: parsed.data }) : new InvalidEmailError()
  }

  toString(): string {
    return this.value
  }
}
