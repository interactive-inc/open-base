type State = (typeof states)[number]

type Props = Readonly<{ value: State }>

const states = ["pending", "clean", "infected", "failed", "unscanned"] as const

/**
 * 添付の内容の検査（マルウェアの検査）の状態。
 * pending は検査の結果を待つ。clean は検査で問題が無かった。infected は検査で有害と判定された。
 * failed は検査を実行できなかった。unscanned は配備が検査を構成しないと明示した設定の下で預かった。
 */
export class AttachmentScanStateValue {
  readonly value: State

  constructor(props: Props) {
    this.value = props.value

    Object.freeze(this)
  }

  static isValid(value: string): value is State {
    return states.some((state) => state === value)
  }

  /** 取り出しと証拠としての紐付けを許すのは clean と unscanned だけで、ほかは拒否する。 */
  get isAccepted(): boolean {
    return this.value === "clean" || this.value === "unscanned"
  }

  /**
   * pending から結果へ進み、failed と unscanned は検査をやり直すときだけ pending へ戻る。
   * clean と infected は変えない。
   */
  canTransitionTo(to: State): boolean {
    if (this.value === "pending") {
      return to !== "pending"
    }

    if (this.value === "failed" || this.value === "unscanned") {
      return to === "pending"
    }

    return false
  }
}
