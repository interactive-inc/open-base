type Props = Readonly<{
  /** 配列をたどらない、添字だけ、数字の名前を持つ項目の順。 */
  arrayAccess: "none" | "index" | "numeric_property"
  /** 入れ子を含む値を比べる場合の等しさ。省略時は値をそのまま比べる。 */
  equals?: (actual: unknown, expected: unknown) => boolean
}>

type Operator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "exists"

/** 手続きの条件を読む決まり。値の欠落を不成立にするか、判断できないとして止めるかは手続きが決める。 */
export class CompanyProcedureConditionsValue {
  private readonly props: Props

  constructor(props: Props) {
    this.props = Object.freeze({ ...props })
    Object.freeze(this)
  }

  /** 自分で持つ項目だけを読む。継承した値と、読み出しに処理を伴う項目はたどらない。 */
  read(value: unknown, path: string): unknown {
    let current = value

    for (const segment of path.split(".")) {
      if (typeof current !== "object" || current === null) {
        return undefined
      }

      if (Array.isArray(current)) {
        if (this.props.arrayAccess === "none" || !/^\d+$/.test(segment)) {
          return undefined
        }

        if (
          this.props.arrayAccess === "index" &&
          ((segment.length > 1 && segment.startsWith("0")) || Number(segment) >= current.length)
        ) {
          return undefined
        }
      }

      const descriptor = Object.getOwnPropertyDescriptor(current, segment)

      if (descriptor === undefined || !("value" in descriptor)) {
        return undefined
      }

      current = descriptor.value
    }

    return current
  }

  /** 比較できない型の組み合わせは null とし、比較が偽だった場合と区別する。 */
  compare(actual: unknown, operator: Operator, expected: unknown): boolean | null {
    const equals = this.props.equals

    if (operator === "exists") {
      return actual !== undefined && actual !== null
    }

    if (operator === "eq" || operator === "neq") {
      const match = equals === undefined ? actual === expected : equals(actual, expected)

      return operator === "eq" ? match : !match
    }

    if (operator === "in") {
      if (!Array.isArray(expected)) {
        return null
      }

      return equals === undefined
        ? expected.includes(actual)
        : expected.some((candidate) => equals(actual, candidate))
    }

    if (typeof actual !== "number" || typeof expected !== "number") {
      return null
    }

    if (operator === "gt") {
      return actual > expected
    }

    if (operator === "gte") {
      return actual >= expected
    }

    if (operator === "lt") {
      return actual < expected
    }

    return actual <= expected
  }

  /** 条件の無い段は必ず通る。全件なら偽が一つ、いずれかなら真が一つあれば、残りが未確定でも決まる。 */
  applies(mode: "all" | "any", answers: readonly (boolean | null)[]): boolean | null {
    if (answers.length === 0) {
      return true
    }

    const decisive = mode === "any"

    if (answers.includes(decisive)) {
      return decisive
    }

    return answers.includes(null) ? null : !decisive
  }
}
