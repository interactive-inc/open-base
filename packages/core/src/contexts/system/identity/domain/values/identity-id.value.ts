import { z } from "zod"

type Props = Readonly<{ value: string }>

/** Identityの識別子。小文字のUUIDで、正規化しない。 */
export class IdentityIdValue {
  private static readonly schema = z.uuid().lowercase().brand<"IdentityId">()

  readonly value: string & z.core.$brand<"IdentityId">

  constructor(props: Props) {
    this.value = IdentityIdValue.schema.parse(props.value)
    Object.freeze(this)
  }

  static isValid(value: unknown): value is IdentityIdValue["value"] {
    return IdentityIdValue.schema.safeParse(value).success
  }
}
