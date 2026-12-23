type Props = Readonly<{ valid_from: string; valid_until: string | null }>

/** 勘定科目と補助科目の有効期間。`valid_until` はその日から使えない日で、期間に含まない。 */
export class JournalValidityValue {
  readonly valid_from
  readonly valid_until

  constructor(props: Props) {
    this.valid_from = props.valid_from
    this.valid_until = props.valid_until

    if (!JournalValidityValue.isValid(props)) {
      throw new Error("invalid validity")
    }

    Object.freeze(this)
  }

  static isValid(this: void, props: Props) {
    return props.valid_until === null || props.valid_from < props.valid_until
  }

  includes(date: string) {
    return this.valid_from <= date && (this.valid_until === null || date < this.valid_until)
  }
}
