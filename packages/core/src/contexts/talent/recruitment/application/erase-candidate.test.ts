import { expect, test } from "vitest"
import { eraseCandidate } from "@open-base/core/talent/recruitment/application/erase-candidate"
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
      today: "2026-12-02",
      repository: {
        load: async () => ({
          replay: state.replay ?? null,
          erased: state.erased ?? null,
          targets: state.targets ?? [target],
        }),
        save: async (entity: CandidateErasureEntity) => {
          saved.push(entity)
          return { ...record, application_ids: entity.applicationIds }
        },
      },
    },
  }
}

test("期限を過ぎた候補者を消去し、再送は記録済みの消去を返す", async () => {
  const command = { candidate_id, basis: "retention_expired" } as const
  const first = fake({})
  expect(await eraseCandidate(first.context, command, "key")).toEqual(record)
  expect(first.saved).toHaveLength(1)
  const replay = fake({ replay: record })
  expect(await eraseCandidate(replay.context, command, "key")).toEqual(record)
  expect(
    await eraseCandidate(replay.context, { ...command, basis: "candidate_request" }, "key"),
  ).toBe("idempotency_key_reused")
  expect(replay.saved).toEqual([])
})

test("消去済みの候補者と、期限前の候補者は消さない", async () => {
  const command = { candidate_id, basis: "retention_expired" } as const
  expect(await eraseCandidate(fake({ erased: record }).context, command, "other")).toBe(
    "recruitment_candidate_erased",
  )
  expect(
    await eraseCandidate(
      fake({ targets: [{ ...target, erase_due_on: "2026-12-03" }] }).context,
      command,
      "other",
    ),
  ).toBe("recruitment_erasure_not_due")
})
