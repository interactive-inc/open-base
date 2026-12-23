type Props = Readonly<{ value: "goals" | "evaluation" }>

/** 評価期間の中で承認を受ける二つの段階。段階ごとに、承認の完了を受け取る処理が違う。 */
export class ReviewPhaseValue {
  readonly value

  constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  /** 進む順に並べた全ての段階。 */
  static all(): ReviewPhaseValue[] {
    return [new ReviewPhaseValue({ value: "goals" }), new ReviewPhaseValue({ value: "evaluation" })]
  }

  /** この段階の承認が完了したときにSystemが呼ぶ処理の鍵。 */
  get completionOperationKey() {
    return this.value === "goals"
      ? "performance-review.goals.approve"
      : "performance-review.evaluation.approve"
  }
}
