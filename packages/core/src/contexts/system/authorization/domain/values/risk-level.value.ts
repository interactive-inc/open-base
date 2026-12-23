type Name = "low" | "medium" | "high" | "critical"

type Props = Readonly<{ name: Name }>

/**
 * 誤ったときの影響の大きさ。`.docs/features/system/risk-levels.md` の低、中、高、重大に対応する。
 * 統制は下の段階のものをすべて含むため、順序に意味がある。
 */
export class RiskLevelValue {
  /** 影響の小さい順。label は機能文書の Front Matter の `risk` に書く名前。 */
  private static readonly LEVELS: ReadonlyArray<Readonly<{ name: Name; label: string }>> = [
    { name: "low", label: "低" },
    { name: "medium", label: "中" },
    { name: "high", label: "高" },
    { name: "critical", label: "重大" },
  ]

  readonly name

  constructor(props: Props) {
    this.name = props.name
    Object.freeze(this)
  }

  static fromLabel(label: string): RiskLevelValue | null {
    const level = RiskLevelValue.LEVELS.find((candidate) => candidate.label === label)

    return level === undefined ? null : new RiskLevelValue({ name: level.name })
  }

  get label(): string {
    return RiskLevelValue.LEVELS[this.rank]?.label ?? ""
  }

  isAtLeast(floor: Name): boolean {
    return this.rank >= new RiskLevelValue({ name: floor }).rank
  }

  private get rank(): number {
    return RiskLevelValue.LEVELS.findIndex((candidate) => candidate.name === this.name)
  }
}
