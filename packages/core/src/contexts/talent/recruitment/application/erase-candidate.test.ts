import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { CandidateErasureRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/candidate-erasure.repository"
import { expect, test } from "vitest"
import { EraseCandidate } from "@open-base/core/talent/recruitment/application/erase-candidate"
import type {
  CandidateErasureEntity,
  ErasureTarget,
} from "@open-base/core/talent/recruitment/domain/entities/candidate-erasure.entity"

const candidate_id = crypto.randomUUID()
const target: ErasureTarget = {
  id: crypto.randomUUID(),
  revision: 2,
  status: "withdrawn",
  erase_due_on: "2026-12-01",
}
const record = {
  candidate_id,
  basis: "retention_expired",
  erased_at: "2026-12-02T00:00:00.000Z",
  application_ids: [target.id],
}

function fake(state: {
  replay?: typeof record
  erased?: typeof record
  targets?: ErasureTarget[]
}) {
  const saved: CandidateErasureEntity[] = []
  return {
    saved,
    context: {
      candidateErasureRepository: repositoryFake(CandidateErasureRepository, {
        load: async () => ({
          replay: state.replay ?? null,
          erased: state.erased ?? null,
          targets: state.targets ?? [target],
        }),
        save: async (entity: CandidateErasureEntity) => {
          saved.push(entity)
          return { ...record, application_ids: entity.applicationIds }
        },
      }),
    },
  }
}

test("期限を過ぎた候補者を消去し、再送は記録済みの消去を返す", async () => {
  const command = { candidate_id, basis: "retention_expired" } as const
  const first = fake({})
  expect(
    await new EraseCandidate(unitContext, first.context).execute({
      ...command,
      key: "key",
      today: "2026-12-02",
    }),
  ).toEqual(record)
  expect(first.saved).toHaveLength(1)
  const replay = fake({ replay: record })
  expect(
    await new EraseCandidate(unitContext, replay.context).execute({
      ...command,
      key: "key",
      today: "2026-12-02",
    }),
  ).toEqual(record)
  expect(
    await new EraseCandidate(unitContext, replay.context).execute({
      ...command,
      basis: "candidate_request",
      key: "key",
      today: "2026-12-02",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replay.saved).toEqual([])
})

test("消去済みの候補者と、期限前の候補者は消さない", async () => {
  const command = { candidate_id, basis: "retention_expired" } as const
  expect(
    await new EraseCandidate(unitContext, fake({ erased: record }).context).execute({
      ...command,
      key: "other",
      today: "2026-12-02",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_candidate_erased" })
  expect(
    await new EraseCandidate(
      unitContext,
      fake({ targets: [{ ...target, erase_due_on: "2026-12-03" }] }).context,
    ).execute({ ...command, key: "other", today: "2026-12-02" }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_erasure_not_due" })
})
