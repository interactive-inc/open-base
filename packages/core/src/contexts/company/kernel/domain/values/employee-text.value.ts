type EmployeeTextField = "officialName" | "employeeCode" | "email" | "phone"

type Props = Readonly<{ field: EmployeeTextField; value: string | null }>

/** 従業員の氏名、従業員コード、連絡先の一つ。保存方式や入口によらず同じ制約を守る。 */
export class EmployeeTextValue {
  private static readonly MAX_LENGTHS: Readonly<Record<EmployeeTextField, number>> = {
    officialName: 200,
    employeeCode: 64,
    email: 320,
    phone: 64,
  }

  readonly field: EmployeeTextField
  readonly value: string | null

  constructor(props: Props) {
    this.field = props.field
    this.value = props.value
    Object.freeze(this)
  }

  /** 値が無いか、前後に空白が無く、項目ごとの長さに収まり、制御文字を含まないか。空文字は値が無いことに使わない。 */
  get isCanonical(): boolean {
    if (this.value === null) {
      return true
    }

    if (
      this.value.length < 1 ||
      this.value.length > EmployeeTextValue.MAX_LENGTHS[this.field] ||
      this.value.trim() !== this.value
    ) {
      return false
    }

    for (const character of this.value) {
      const codePoint = character.codePointAt(0)

      if (codePoint !== undefined && (codePoint <= 0x1f || codePoint === 0x7f)) {
        return false
      }
    }

    return true
  }
}
