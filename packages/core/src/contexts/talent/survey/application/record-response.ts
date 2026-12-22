import { ConflictError } from "@open-base/core/lib/errors"
import type { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { ResponseEntity } from "@open-base/core/talent/survey/domain/entities/response.entity"

type Deps = Readonly<{
  responseRepository: ResponseRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  survey_id: string
  survey_revision: number
  action: "amend" | "withdraw" | "submit"
  answers: string[]
  reason?: string | undefined
  key: string
  employeeId: string
}>

export class RecordResponse {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.responseRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay
    if (replay)
      return sameJson(replay.snapshot.command, omitKeys(props, ["key", "employeeId"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("stale_response_revision")
    const references: WriteEffect[] = []
    const entity = ResponseEntity.change(
      previous,
      omitKeys(props, ["key", "employeeId"]),
      props.employeeId,
    )
    return entity
      ? this.deps.responseRepository.save(entity, props.key, references)
      : new ConflictError("invalid_response_transition")
  }
}
