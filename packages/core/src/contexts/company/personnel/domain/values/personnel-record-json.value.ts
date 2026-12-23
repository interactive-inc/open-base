type Props = Readonly<{ record: unknown }>

/** 人事の記録の文字列。項目を並べた順が違っても、同じ内容なら同じ文字列にする。発令の指紋と保存する文に使う。 */
export class PersonnelRecordJsonValue {
  readonly text: string

  constructor(props: Props) {
    this.text = JSON.stringify(PersonnelRecordJsonValue.canonicalize(props.record))
    Object.freeze(this)
  }

  private static canonicalize(this: void, value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map(PersonnelRecordJsonValue.canonicalize)
    }

    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .sort((left, right) => left[0].localeCompare(right[0]))
          .map((entry) => [entry[0], PersonnelRecordJsonValue.canonicalize(entry[1])]),
      )
    }

    return value
  }
}
