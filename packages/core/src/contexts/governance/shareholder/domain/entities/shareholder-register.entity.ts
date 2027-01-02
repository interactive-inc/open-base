import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { groupBy } from "@open-base/core/lib/utils"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import type { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import { ShareholderHoldingsValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-holdings.value"
import type { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"

type Props = Readonly<{
  /** すべての種類のすべての版。 */
  classes: readonly ShareClassEntity[]
  /** すべての記載のすべての版。 */
  shareholders: readonly ShareholderEntity[]
  /** 記録した順に並べたすべての異動。 */
  movements: readonly ShareholderMovementEntity[]
}>

/** 異動を記録するときの、会社の今日と要求の主体。 */
type ShareholderMovementContext = Readonly<{
  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 株券発行会社か。配備の設定で決める。 */
  certificatesIssued: boolean
}>

/** 記録済みの種類、記載、異動をすべて持つ株主名簿。持株と、ある日に有効な版をここで求める。 */
export class ShareholderRegisterEntity {
  readonly movements
  private readonly classes
  private readonly shareholders

  constructor(props: Props) {
    this.classes = this.grouped(props.classes)
    this.shareholders = this.grouped(props.shareholders)
    this.movements = props.movements
    Object.freeze(this)
  }

  /** その日に有効な種類の版。 */
  shareClassOn(id: string, date: string) {
    return this.versionOn(this.classes.get(id) ?? [], date)
  }

  /** その日に有効な記載の版。 */
  shareholderOn(id: string, date: string) {
    return this.versionOn(this.shareholders.get(id) ?? [], date)
  }

  /** その日までの異動を当てた持株。日付が null ならすべての異動を当てる。 */
  holdingsOn(date: string | null) {
    return new ShareholderHoldingsValue({
      movements: this.movements.map((movement) => movement.version),
      until: date,
    })
  }

  /**
   * ある日の株主名簿。種類はその日に有効な版の発行済みの総数と、その日までの異動を当てた持株の合計を並べ、一致しなければ
   * `balanced` を false にする。株主はその日に持株のある人だけを、その日に有効な記載の版で返す。
   */
  on(date: string) {
    const holdings = this.holdingsOn(date)

    const classes = [...this.classes.keys()]
      .toSorted((left, right) => left.localeCompare(right))
      .flatMap((id) => {
        const version = this.shareClassOn(id, date)

        if (!version) {
          return []
        }

        const held = holdings.heldShares(id)

        return [
          {
            id,
            revision: version.revision,
            name: version.version.name,
            issued_shares: version.version.issued_shares,
            held_shares: held,
            difference_shares: version.version.issued_shares - held,
            balanced: held === version.version.issued_shares,
          },
        ]
      })

    const listed = groupBy(holdings.list(), (holding) => holding.shareholder_id)

    const entries = [...listed].flatMap((entry) => {
      const shareholder =
        this.shareholderOn(entry[0], date) ?? this.shareholders.get(entry[0])?.[0] ?? null

      return shareholder ? [{ shareholder, holdings: entry[1] }] : []
    })

    return { as_of: date, balanced: classes.every((item) => item.balanced), classes, entries }
  }

  /**
   * 異動を記録する。人が本人のセッションで記録する。有効日は今日より後にも、記録済みの異動の最後の有効日より前にも
   * しない。行の株主と種類は有効日に記載と版があるものに限る。当てた後に、どの株主の持株も負にならず、触れた種類の持株の
   * 合計が有効日の発行済みの総数と一致することを確かめる。株券発行会社では、増える行の株券の番号は誰も持っていない
   * 番号に、減る行の番号はその株主が持つ番号に限る。
   */
  record(
    command: ShareholderMovementValue,
    context: ShareholderMovementContext,
  ): ShareholderMovementEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("shareholder_human_decision_required")
    }

    if (command.effective_on > context.today) {
      return new ConflictError("shareholder_movement_in_future")
    }

    if (this.movements.some((movement) => command.effective_on < movement.version.effective_on)) {
      return new ConflictError("shareholder_movement_out_of_order")
    }

    if (!command.hasLinesOfKind()) {
      return new ConflictError("shareholder_movement_kind_invalid")
    }

    const missing = this.missingReference(command)

    if (missing) {
      return missing
    }

    if (
      !context.certificatesIssued &&
      command.lines.some((line) => line.certificate_numbers.length > 0)
    ) {
      return new ConflictError("shareholder_certificates_not_issued")
    }

    const before = this.holdingsOn(null)
    const failure = before.certificateFailure(command)

    if (failure) {
      return failure
    }

    const holdings = before.after(command)

    if (holdings.isNegativeAfter(command)) {
      return new ConflictError("shareholder_holding_negative")
    }

    for (const classId of command.classIds) {
      const version = this.shareClassOn(classId, command.effective_on)

      if (version?.version.issued_shares !== holdings.heldShares(classId)) {
        return new ConflictError("shareholder_class_total_mismatch")
      }
    }

    return new ShareholderMovementEntity({ version: command })
  }

  /** 行の株主か種類が無いか、有効日に有効な版が無い理由。 */
  private missingReference(command: ShareholderMovementValue) {
    for (const line of command.lines) {
      if (!this.shareholders.has(line.shareholder_id)) {
        return new NotFoundError("shareholder_not_found")
      }

      if (!this.shareholderOn(line.shareholder_id, command.effective_on)) {
        return new ConflictError("shareholder_not_effective")
      }

      if (!this.classes.has(line.class_id)) {
        return new NotFoundError("shareholder_class_not_found")
      }

      if (!this.shareClassOn(line.class_id, command.effective_on)) {
        return new ConflictError("shareholder_class_not_effective")
      }
    }

    return null
  }

  /** 版を記録ごとにまとめ、版の番号の昇順に並べる。 */
  private grouped<T extends Readonly<{ id: string; revision: number }>>(versions: readonly T[]) {
    return groupBy(
      versions.toSorted((left, right) => left.revision - right.revision),
      (version) => version.id,
    )
  }

  /**
   * ある日に有効な版。有効日は前の版より前にならないので、各版は次の版の有効日の前日まで有効になる。同じ有効日の版が
   * 続くときは後の版を当てる。
   */
  private versionOn<T extends Readonly<{ version: Readonly<{ effective_on: string }> }>>(
    versions: readonly T[],
    date: string,
  ) {
    return (
      versions.find((version, index) =>
        new HalfOpenPeriod({
          startsOn: version.version.effective_on,
          endsOn: versions[index + 1]?.version.effective_on ?? null,
        }).containsDate(date),
      ) ?? null
    )
  }
}
