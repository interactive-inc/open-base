import { ConflictError } from "@open-base/core/lib/errors"
import type { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { DevelopmentEntity } from "@open-base/core/talent/development/domain/entities/development.entity"

type Deps = Readonly<{
  developmentRepository: DevelopmentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kind: "skill" | "qualification" | "training"
  action: "record" | "amend" | "withdraw" | "enroll" | "complete"
  on: string
  expires_on: string | null
  evidence: string | null
  level: number | null
  reason?: string | undefined
  key: string
  employeeId: string
  today: string
}>

export class RecordDevelopment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.developmentRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    if (replay)
      return sameJson(replay.snapshot.command, omitKeys(props, ["key", "employeeId", "today"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("stale_development_revision")
    const references: WriteEffect[] = []
    const entity = DevelopmentEntity.change(
      previous,
      omitKeys(props, ["key", "employeeId", "today"]),
      props.employeeId,
      props.today,
    )
    return entity
      ? this.deps.developmentRepository.save(entity, props.key, references)
      : new ConflictError("invalid_development_transition")
  }
}
