import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DevelopmentChangeValue } from "@open-base/core/talent/development/domain/values/development-change.value"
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
    const command = new DevelopmentChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      kind: props.kind,
      action: props.action,
      on: props.on,
      expires_on: props.expires_on,
      evidence: props.evidence,
      level: props.level,
      reason: props.reason,
    })

    const loaded = await this.deps.developmentRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_development_revision")
    }

    const development = loaded.latest
      ? loaded.latest.change(command, props.employeeId, props.today)
      : DevelopmentEntity.open(command, props.employeeId, props.today)

    if (development instanceof ApplicationError) {
      return development
    }

    return this.deps.developmentRepository.save(development, props.key)
  }
}
