import { z } from "zod"

type Props = Readonly<{ value: string }>

/** Accountの識別子。小文字のUUIDで、正規化しない。等しいかどうかは文字列の値だけで決まる。 */
export class AccountIdValue {
  private static readonly schema = z.uuid().lowercase().brand<"AccountId">()

  readonly value: string & z.core.$brand<"AccountId">

  constructor(props: Props) {
    this.value = AccountIdValue.schema.parse(props.value)
    Object.freeze(this)
  }

  static isValid(value: unknown): value is AccountIdValue["value"] {
    return AccountIdValue.schema.safeParse(value).success
  }
}
