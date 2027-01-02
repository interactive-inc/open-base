import { z } from "zod"

type Props = Readonly<{ value: string }>

/** 再設定トークンのSHA-256。トークンそのものは保存しない。 */
export class PasswordResetTokenHashValue {
  private static readonly schema = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .brand<"PasswordResetTokenHash">()

  readonly value: string & z.core.$brand<"PasswordResetTokenHash">

  constructor(props: Props) {
    this.value = PasswordResetTokenHashValue.schema.parse(props.value)
    Object.freeze(this)
  }
}
