import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { expect, test } from "vitest"
import { RecordTargetProbability } from "@open-base/core/commerce/target/application/record-target-probability"
import type { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"

type TargetProbabilitySnapshot = ReturnType<typeof TargetProbabilityRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const command: TargetProbabilitySnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "define",
  reason: "Sales plan",
}

function fake(state: { replay?: TargetProbabilitySnapshot; latest?: TargetProbabilitySnapshot }) {
  const saved: TargetProbabilityEntity[] = []
  return {
    saved,
    context: {
      targetProbabilityRepository: repositoryFake(TargetProbabilityRepository, {
        load: async () => ({
          replay: state.replay ? { record: state.replay, revision: 1 } : null,
          latest: state.latest ?? null,
        }),
        save: async (probability: TargetProbabilityEntity) => {
          saved.push(probability)
          return { id: probability.id, revision: probability.expectedRevision + 1 }
        },
      }),
    },
  }
}

test("確度を定義し、古い版を前提にした改定と冪等キーの使い回しを拒否する", async () => {
  const fresh = fake({})
  expect(
    await new RecordTargetProbability(unitContext, fresh.context).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  const stale = fake({ latest: command })
  expectFailure(
    await new RecordTargetProbability(unitContext, stale.context).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_probability_revision_conflict",
  )
  const replay = fake({ replay: command })
  expect(
    await new RecordTargetProbability(unitContext, replay.context).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expectFailure(
    await new RecordTargetProbability(unitContext, replay.context).execute({
      ...command,
      rates: { ...command.rates, lead: 20 },
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect([...stale.saved, ...replay.saved]).toEqual([])
})
