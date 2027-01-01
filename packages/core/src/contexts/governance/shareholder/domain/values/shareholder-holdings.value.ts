import { ConflictError } from "@open-base/core/lib/errors"
import type { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"

type Props = Readonly<{
  /** 記録した順に並べた異動。 */
  movements: readonly ShareholderMovementValue[]
  /** この日までの異動を当てる。null ならすべての異動を当てる。 */
  until: string | null
}>

/** 株主と種類ごとの持株。取得した日は、持株が無い状態から最後に増えた行の取得した日。 */
type Holding = Readonly<{
  shareholder_id: string
  class_id: string
  shares: number
  acquired_on: string | null
  certificates: Set<string>
}>

/** 異動を有効日の順（同じ有効日では記録した順）に当てた持株。持株の数は負にもなり、確かめるのは `ShareholderRegisterEntity`。 */
export class ShareholderHoldingsValue {
  private readonly movements
  private readonly holdings: ReadonlyMap<string, Holding>

  constructor(props: Props) {
    this.movements = props.movements
      .filter((movement) => props.until === null || movement.effective_on <= props.until)
      .toSorted((left, right) => left.effective_on.localeCompare(right.effective_on))

    const holdings = new Map<string, Holding>()

    // 減る行を先に当て、手放した株券の番号を外してから、増える行を当てる。
    for (const movement of this.movements) {
      for (const line of movement.lines.toSorted((left, right) => left.shares - right.shares)) {
        const key = this.keyOf(line)

        holdings.set(key, this.applied(holdings.get(key), line))
      }
    }

    this.holdings = holdings
    Object.freeze(this)
  }

  /** 持株のある組の一覧。 */
  list() {
    return [...this.holdings.values()]
      .filter((holding) => holding.shares > 0)
      .map((holding) => ({
        shareholder_id: holding.shareholder_id,
        class_id: holding.class_id,
        shares: holding.shares,
        acquired_on: holding.acquired_on,
        certificate_numbers: [...holding.certificates].toSorted(),
      }))
      .toSorted(
        (left, right) =>
          left.shareholder_id.localeCompare(right.shareholder_id) ||
          left.class_id.localeCompare(right.class_id),
      )
  }

  /** 一つの種類の持株の合計。 */
  heldShares(classId: string) {
    return [...this.holdings.values()]
      .filter((holding) => holding.class_id === classId)
      .reduce((sum, holding) => sum + holding.shares, 0)
  }

  /** 異動を当てた後の持株。 */
  after(movement: ShareholderMovementValue) {
    return new ShareholderHoldingsValue({ movements: [...this.movements, movement], until: null })
  }

  /** 異動が動かした持株のどれかが負か。 */
  isNegativeAfter(movement: ShareholderMovementValue) {
    return movement.lines.some((line) => (this.holdings.get(this.keyOf(line))?.shares ?? 0) < 0)
  }

  /** 当てられない株券の番号の理由。減る行はその株主が持つ番号に、増える行は誰も持っていない番号に限る。 */
  certificateFailure(movement: ShareholderMovementValue) {
    const issued = new Set(
      [...this.holdings.values()].flatMap((holding) =>
        [...holding.certificates].map((number) => `${holding.class_id}:${number}`),
      ),
    )

    for (const line of movement.lines.filter((item) => item.shares < 0)) {
      const holding = this.holdings.get(this.keyOf(line))
      const held = holding?.certificates

      if (line.certificate_numbers.some((number) => !held?.has(number))) {
        return new ConflictError("shareholder_certificate_not_held")
      }

      if (
        holding &&
        holding.shares + line.shares === 0 &&
        holding.certificates.size !== line.certificate_numbers.length
      ) {
        return new ConflictError("shareholder_certificate_remaining")
      }

      for (const number of line.certificate_numbers) {
        issued.delete(`${line.class_id}:${number}`)
      }
    }

    for (const line of movement.lines.filter((item) => item.shares > 0)) {
      for (const number of line.certificate_numbers) {
        const key = `${line.class_id}:${number}`

        if (issued.has(key)) {
          return new ConflictError("shareholder_certificate_duplicate")
        }

        issued.add(key)
      }
    }

    return null
  }

  private keyOf(line: Readonly<{ shareholder_id: string; class_id: string }>) {
    return `${line.shareholder_id}:${line.class_id}`
  }

  /** 一行を当てた持株。持株が無い状態から増えたときだけ取得した日を改め、無くなれば取得した日を消す。 */
  private applied(
    current: Holding | undefined,
    line: Readonly<{
      shareholder_id: string
      class_id: string
      shares: number
      acquired_on: string | null
      certificate_numbers: readonly string[]
    }>,
  ): Holding {
    const before = current?.shares ?? 0
    const shares = before + line.shares
    const certificates = current?.certificates ?? new Set<string>()

    if (line.shares < 0) {
      for (const number of line.certificate_numbers) {
        certificates.delete(number)
      }

      return {
        shareholder_id: line.shareholder_id,
        class_id: line.class_id,
        shares,
        acquired_on: shares <= 0 ? null : (current?.acquired_on ?? null),
        certificates,
      }
    }

    for (const number of line.certificate_numbers) {
      certificates.add(number)
    }

    return {
      shareholder_id: line.shareholder_id,
      class_id: line.class_id,
      shares,
      acquired_on: before <= 0 ? line.acquired_on : (current?.acquired_on ?? null),
      certificates,
    }
  }
}
