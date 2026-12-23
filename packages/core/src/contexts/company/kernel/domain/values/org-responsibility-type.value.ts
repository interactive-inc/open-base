import type { $brand } from "zod"

type Props = Readonly<{ type: string }>

/** 組織の責任の種類を表す識別子。画面に出す名前ではなく、変わらない大文字の符号で持つ。 */
export class OrgResponsibilityTypeValue {
  private static readonly PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/

  readonly type: string & $brand<"OrgResponsibilityType">

  constructor(props: Props) {
    if (!OrgResponsibilityTypeValue.isValid(props.type)) {
      throw new Error("invalid organization responsibility type")
    }

    this.type = props.type
    Object.freeze(this)
  }

  static isValid(this: void, value: string): value is OrgResponsibilityTypeValue["type"] {
    return OrgResponsibilityTypeValue.PATTERN.test(value)
  }
}
