import { z } from "zod"

type Props = Readonly<{ value: string }>

/** Roleの識別子。小文字のUUIDで、正規化しない。 */
export class IamRoleIdValue {
  private static readonly schema = z.uuid().lowercase().brand<"IamRoleId">()

  readonly value: string & z.core.$brand<"IamRoleId">

  constructor(props: Props) {
    this.value = IamRoleIdValue.schema.parse(props.value)
    Object.freeze(this)
  }

  static isValid(value: unknown): value is IamRoleIdValue["value"] {
    return IamRoleIdValue.schema.safeParse(value).success
  }
}
