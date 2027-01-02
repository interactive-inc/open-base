/** 貸方に残高が出る科目。製品の試算表は、科目の区分に合わせて正の数で返す。 */
const CREDIT = new Set(["169", "200", "210", "220", "240", "250", "300", "310", "400", "710"])

/**
 * 筋書きの出来事だけから数えた、あるべき帳簿。製品の答えを読まず、筋書きが知っている額だけを足す。製品と同じ計算を
 * 使うと、同じ間違いを二度して一致してしまう。
 */
export class ExpectedBooks {
  private readonly moves: { on: string; code: string; amount: number }[] = []

  /** 一つの出来事を、科目ごとに借方を正、貸方を負で足す。合計が0にならなければ筋書きの誤り。 */
  add(on: string, amounts: Readonly<Record<string, number>>) {
    const total = Object.values(amounts).reduce((sum, amount) => sum + amount, 0)

    if (total !== 0) {
      throw new Error(`筋書きの貸借が合いません ${on} ${JSON.stringify(amounts)}`)
    }

    for (const [code, amount] of Object.entries(amounts)) {
      this.moves.push({ on, code, amount })
    }
  }

  codes() {
    return [...new Set(this.moves.map((move) => move.code))].toSorted()
  }

  /** その日の終わりの残高。試算表と同じ向きの正の数にする。 */
  balance(code: string, through: string, from = "0000-00-00") {
    const sum = this.moves
      .filter((move) => move.code === code && move.on >= from && move.on <= through)
      .reduce((total, move) => total + move.amount, 0)

    return sum === 0 ? 0 : CREDIT.has(code) ? -sum : sum
  }
}
