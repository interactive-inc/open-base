type Props = Readonly<{
  mode: "any" | "all" | "minimum"
  minimum: number | null
}>

/** 一つの段の承認に必要な人数。期限を過ぎてから参加できる人を当てにして段を開かない。 */
export class CompanyProcedureQuorumValue {
  readonly mode
  readonly minimum

  constructor(props: Props) {
    this.mode = props.mode
    this.minimum = props.minimum
    Object.freeze(this)
  }

  /** 通常候補だけで成立しないときは null。候補の資格と重複は数える前に確認する。 */
  requiredFor(candidateCount: number): number | null {
    if (!Number.isSafeInteger(candidateCount) || candidateCount < 1) {
      return null
    }

    if (this.mode === "all") {
      return candidateCount
    }

    if (this.mode === "any") {
      return 1
    }

    return this.mode === "minimum" &&
      this.minimum !== null &&
      Number.isSafeInteger(this.minimum) &&
      this.minimum > 0 &&
      this.minimum <= candidateCount
      ? this.minimum
      : null
  }
}
