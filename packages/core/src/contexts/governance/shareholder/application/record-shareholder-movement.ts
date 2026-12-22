import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import type { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"

type Deps = Readonly<{
  movementsRepository: ShareholderMovementRepository
  classesRepository: ShareClassRepository
  shareholdersRepository: ShareholderRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  kind: "other" | "transfer" | "split" | "issuance" | "cancellation" | "consolidation"
  effective_on: string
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
  key: string
  today: string
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
  /** 株券発行会社か。 */
  certificatesIssued: boolean
}>

/**
 * 株式の異動を一件記録する。同じ冪等キーの再送は記録済みの異動を返し、内容が違えば拒否する。同じ識別子の異動は足さ
 * ない。記録済みの異動、種類、記載を読んで持株と種類の合計を確かめ、読んだ異動の数が保存の時にも変わっていないことを
 * 保存の側が同じバッチで確かめる。持株が負になる異動と種類の合計が合わない異動はtriggerも拒む。
 */
export class RecordShareholderMovement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "today", "decidedByHuman", "certificatesIssued"])
    const loaded = await this.deps.movementsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("shareholder_movement_exists")
    }

    const results = await Promise.all([
      this.deps.movementsRepository.readAll(),
      this.deps.classesRepository.readAll(),
      this.deps.shareholdersRepository.readAll(),
    ])

    const movements = results[0]
    const classes = results[1]
    const shareholders = results[2]

    const movement = ShareholderMovementEntity.record(command, {
      today: props.today,
      decidedByHuman: props.decidedByHuman,
      certificatesIssued: props.certificatesIssued,
      movements,
      classes,
      shareholders,
    })

    if (movement instanceof ApplicationError) {
      return movement
    }

    return this.deps.movementsRepository.save(movement, props.key)
  }
}
