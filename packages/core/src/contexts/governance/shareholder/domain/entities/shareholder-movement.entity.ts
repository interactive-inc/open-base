import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import {
  ShareholderMovementValue,
  type ShareholderMovementCommand,
  type ShareholderMovementKind,
  type ShareholderMovementLine,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import {
  shareholderRegisterRules,
  type StoredShareClass,
  type StoredShareholder,
  type StoredShareholderMovement,
} from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"

/** 異動を記録するときに読む、記録済みの名簿と要求の主体。 */
type ShareholderMovementContext = Readonly<{
  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 株券発行会社か。配備の設定で決める。 */
  certificatesIssued: boolean
  movements: readonly StoredShareholderMovement[]
  classes: ReadonlyMap<string, readonly StoredShareClass[]>
  shareholders: ReadonlyMap<string, readonly StoredShareholder[]>
}>

/** 異動の種類ごとの行の形。株式の数の増減の向きと、種類の数を確かめる。 */
function fitsKind(kind: ShareholderMovementKind, lines: readonly ShareholderMovementLine[]) {
  const increases = lines.filter((line) => line.shares > 0)
  const decreases = lines.filter((line) => line.shares < 0)
  const classes = new Set(lines.map((line) => line.class_id))
  switch (kind) {
    case "transfer":
      return (
        increases.length > 0 &&
        decreases.length > 0 &&
        [...classes].every(
          (classId) =>
            lines
              .filter((line) => line.class_id === classId)
              .reduce((sum, line) => sum + line.shares, 0) === 0,
        )
      )
    case "issuance":
      return decreases.length === 0
    case "cancellation":
      return increases.length === 0
    case "split":
      return decreases.length === 0 && classes.size === 1
    case "consolidation":
      return increases.length === 0 && classes.size === 1
    case "other":
      return true
  }
}

type Props = Readonly<{
  id: string
  kind: "other" | "transfer" | "issuance" | "cancellation" | "split" | "consolidation"
  effectiveOn: string
  lines: {
    shareholder_id: string
    class_id: string
    shares: number
    acquired_on: string | null
    certificate_numbers: string[]
  }[]
  evidence: (
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "document"; description: string }
  )[]
  decision: { decided_on: string; decided_by: string; reference: string } | null
  note: string | null
  recordedCount: number
}>

/**
 * 株式の異動の記録。人が本人のセッションで記録する。有効日は今日より後にも、記録済みの異動の最後の有効日より前にも
 * しない。行の株主と種類は有効日に記載と版があるものに限る。当てた後に、どの株主の持株も負にならず、触れた種類の持株の
 * 合計が有効日の発行済みの総数と一致することを確かめる。株券発行会社では、増える行の株券の番号は誰も持っていない
 * 番号に、減る行の番号はその株主が持つ番号に限る。譲渡の承認や名義書換の可否は判定せず、決めたことの記録だけを持つ。
 */
export class ShareholderMovementEntity {
  readonly id
  readonly kind
  readonly effectiveOn
  readonly lines
  readonly evidence
  readonly decision
  readonly note
  /** 確かめたときに記録済みだった異動の数。保存の時に増えていれば、確かめた持株が古い。 */
  readonly recordedCount

  private constructor(props: Props) {
    this.id = props.id
    this.kind = props.kind
    this.effectiveOn = props.effectiveOn
    this.lines = props.lines
    this.evidence = props.evidence
    this.decision = props.decision
    this.note = props.note
    this.recordedCount = props.recordedCount
    Object.freeze(this)
  }

  static record(
    input: ShareholderMovementCommand,
    context: ShareholderMovementContext,
  ): ShareholderMovementEntity | ApplicationError {
    const next = new ShareholderMovementValue(input)

    if (!context.decidedByHuman) {
      return new ForbiddenError("shareholder_human_decision_required")
    }

    if (next.effective_on > context.today) {
      return new ConflictError("shareholder_movement_in_future")
    }

    const latest = shareholderRegisterRules.orderMovements(context.movements).at(-1)

    if (latest && next.effective_on < latest.effective_on) {
      return new ConflictError("shareholder_movement_out_of_order")
    }

    if (!fitsKind(next.kind, next.lines)) {
      return new ConflictError("shareholder_movement_kind_invalid")
    }

    for (const line of next.lines) {
      const versions = context.shareholders.get(line.shareholder_id)

      if (!versions?.length) {
        return new NotFoundError("shareholder_not_found")
      }

      if (!shareholderRegisterRules.versionOn(versions, next.effective_on)) {
        return new ConflictError("shareholder_not_effective")
      }

      const classes = context.classes.get(line.class_id)

      if (!classes?.length) {
        return new NotFoundError("shareholder_class_not_found")
      }

      if (!shareholderRegisterRules.versionOn(classes, next.effective_on)) {
        return new ConflictError("shareholder_class_not_effective")
      }
    }

    const certificates = next.lines.flatMap((line) => line.certificate_numbers)

    if (!context.certificatesIssued && certificates.length > 0) {
      return new ConflictError("shareholder_certificates_not_issued")
    }

    const holdings = shareholderRegisterRules.holdingsOn(context.movements, null)
    const issuedNumbers = new Set<string>()

    for (const entry of holdings) {
      for (const number of entry[1].certificates) {
        issuedNumbers.add(`${entry[0].split(":")[1]}:${number}`)
      }
    }

    for (const line of next.lines.filter((item) => item.shares < 0)) {
      const held = holdings.get(
        shareholderRegisterRules.holdingKey(line.shareholder_id, line.class_id),
      )?.certificates

      if (line.certificate_numbers.some((number) => !held?.has(number))) {
        return new ConflictError("shareholder_certificate_not_held")
      }

      for (const number of line.certificate_numbers) {
        issuedNumbers.delete(`${line.class_id}:${number}`)
      }
    }

    for (const line of next.lines.filter((item) => item.shares > 0)) {
      for (const number of line.certificate_numbers) {
        const key = `${line.class_id}:${number}`

        if (issuedNumbers.has(key)) {
          return new ConflictError("shareholder_certificate_duplicate")
        }

        issuedNumbers.add(key)
      }
    }

    shareholderRegisterRules.applyMovement(holdings, next)

    for (const line of next.lines) {
      if (
        (holdings.get(shareholderRegisterRules.holdingKey(line.shareholder_id, line.class_id))
          ?.shares ?? 0) < 0
      ) {
        return new ConflictError("shareholder_holding_negative")
      }
    }

    const held = shareholderRegisterRules.heldSharesByClass(holdings)

    for (const classId of new Set(next.lines.map((line) => line.class_id))) {
      const version = shareholderRegisterRules.versionOn(
        context.classes.get(classId) ?? [],
        next.effective_on,
      )

      if (version?.issued_shares !== held.get(classId)) {
        return new ConflictError("shareholder_class_total_mismatch")
      }
    }

    return new ShareholderMovementEntity({
      id: next.id,
      kind: next.kind,
      effectiveOn: next.effective_on,
      lines: next.lines,
      evidence: next.evidence,
      decision: next.decision,
      note: next.note,
      recordedCount: context.movements.length,
    })
  }
}
