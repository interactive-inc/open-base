type Props = Readonly<{ value: unknown }>

/** 台帳に残す属性が、正規化の前に満たす条件。属性の種類ごとの制約は台帳側で確かめる。 */
export class CompanyResourceJsonValue {
  readonly isValid: boolean

  constructor(props: Props) {
    this.isValid = this.withinLimits(props.value, 0)
    Object.freeze(this)
  }

  /** 深さと件数を限った JSON か。後で正規化して署名の元にするので、有限でない数も断る。 */
  private withinLimits(value: unknown, depth: number): boolean {
    if (depth > 20) {
      return false
    }

    if (value === null || typeof value === "boolean" || typeof value === "string") {
      return true
    }

    if (typeof value === "number") {
      return Number.isFinite(value)
    }

    if (Array.isArray(value)) {
      return value.length <= 1_000 && value.every((item) => this.withinLimits(item, depth + 1))
    }

    if (typeof value !== "object") {
      return false
    }

    const entries = Object.entries(value)

    return (
      entries.length <= 1_000 &&
      entries.every(
        (entry) =>
          entry[0].length >= 1 && entry[0].length <= 255 && this.withinLimits(entry[1], depth + 1),
      )
    )
  }
}
