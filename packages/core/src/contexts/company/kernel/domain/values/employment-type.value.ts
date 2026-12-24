type Props = Readonly<{ type: string }>

/** 雇用の形態。正社員、契約社員、短時間勤務、業務委託の四つ。 */
export class EmploymentTypeValue {
  static readonly types = ["FULL_TIME", "CONTRACT", "PART_TIME", "CONTRACTOR"] as const

  readonly type: (typeof EmploymentTypeValue.types)[number]

  constructor(props: Props) {
    if (!EmploymentTypeValue.isType(props.type)) {
      throw new Error("invalid employment type")
    }

    this.type = props.type
    Object.freeze(this)
  }

  static isType(value: unknown): value is EmploymentTypeValue["type"] {
    return EmploymentTypeValue.types.some((type) => type === value)
  }
}
