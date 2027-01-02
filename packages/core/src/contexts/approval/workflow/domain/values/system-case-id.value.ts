import { z } from "zod"

type Props = Readonly<{ value: string }>

/** 案件の識別子。小文字のUUIDで、正規化しない。 */
export class SystemCaseIdValue {
  private static readonly schema = z.uuid().lowercase().brand<"SystemCaseId">()

  readonly value: string & z.core.$brand<"SystemCaseId">

  constructor(props: Props) {
    this.value = SystemCaseIdValue.schema.parse(props.value)
    Object.freeze(this)
  }

  static isValid(value: unknown): value is SystemCaseIdValue["value"] {
    return SystemCaseIdValue.schema.safeParse(value).success
  }
}
