import { expect, test } from "vitest"
import { saveTargetProbability } from "@open-base/core/commerce/target/application/save-target-probability"
import type {
  TargetProbabilityEntity,
  TargetProbabilityRecord,
} from "@open-base/core/commerce/target/domain/entities/target-probability.entity"

const command: TargetProbabilityRecord = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "define",
  reason: "Sales plan",
}

function fake(state: { replay?: TargetProbabilityRecord; latest?: TargetProbabilityRecord }) {
  const saved: TargetProbabilityEntity[] = []
  return {
    saved,
    context: {
      probabilities: {
        load: async () => ({
          replay: state.replay ? { record: state.replay, revision: 1 } : null,
          latest: state.latest ?? null,
        }),
        save: async (probability: TargetProbabilityEntity) => {
          saved.push(probability)
          return { id: probability.record.id, revision: probability.record.expected_revision + 1 }
        },
      },
    },
  }
}

test("確度を定義し、古い版を前提にした改定と冪等キーの使い回しを拒否する", async () => {
  const fresh = fake({})
  expect(await saveTargetProbability(fresh.context, command, crypto.randomUUID())).toEqual({
    id: command.id,
    revision: 1,
  })
  const stale = fake({ latest: command })
  expect(await saveTargetProbability(stale.context, command, crypto.randomUUID())).toBe(
    "target_probability_revision_conflict",
  )
  const replay = fake({ replay: command })
  expect(await saveTargetProbability(replay.context, command, crypto.randomUUID())).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveTargetProbability(
      replay.context,
      { ...command, rates: { ...command.rates, lead: 20 } },
      crypto.randomUUID(),
    ),
  ).toBe("idempotency_key_reused")
  expect([...stale.saved, ...replay.saved]).toEqual([])
})
