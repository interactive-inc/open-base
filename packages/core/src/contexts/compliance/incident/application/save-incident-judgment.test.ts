import { expect, test } from "vitest"
import { saveIncidentJudgment } from "@open-base/core/compliance/incident/application/save-incident-judgment"
import {
  guardOf,
  incidentsOf,
} from "@open-base/core/compliance/incident/application/application.test-support"
import type { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import type {
  IncidentCommand,
  IncidentJudgmentCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import {
  incidentOf,
  judgmentOf,
  now,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const incident = incidentOf()

function fake(
  state: {
    incident?: IncidentCommand | null
    latest?: IncidentJudgmentCommand
    replay?: { snapshot: IncidentJudgmentCommand; revision: number }
  } = {},
) {
  const saved: Array<{
    judgment: IncidentJudgmentEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const context = {
    incidents: incidentsOf(state.incident === undefined ? incident : state.incident),
    judgments: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        judgment: IncidentJudgmentEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ judgment, references })
        return {
          id: judgment.snapshot.incident_id,
          revision: judgment.snapshot.expected_revision + 1,
        }
      },
    },
  }
  return { context, saved }
}

const human = { now, decidedByHuman: true }

test("判定は使った事故の版が保存の時にも最新であることを同じバッチで確かめる", async () => {
  const { context, saved } = fake()
  expect(await saveIncidentJudgment(context, judgmentOf(incident.id), "key", human)).toEqual({
    id: incident.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${incident.id}:1`)])
})

test("人の本人でなければ、事故が無ければ、理由の無い変更なら記録しない", async () => {
  expect(
    await saveIncidentJudgment(fake().context, judgmentOf(incident.id), "key", {
      now,
      decidedByHuman: false,
    }),
  ).toBe("incident_human_decision_required")
  expect(
    await saveIncidentJudgment(
      fake({ incident: null }).context,
      judgmentOf(incident.id),
      "key",
      human,
    ),
  ).toBe("incident_not_found")
  const first = judgmentOf(incident.id)
  expect(
    await saveIncidentJudgment(
      fake({ latest: first }).context,
      judgmentOf(incident.id, { expected_revision: 1, result: "reportable" }),
      "key",
      human,
    ),
  ).toBe("incident_judgment_reason_required")
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const first = judgmentOf(incident.id)
  const { context } = fake({ replay: { snapshot: first, revision: 1 } })
  expect(await saveIncidentJudgment(context, first, "key", human)).toEqual({
    id: incident.id,
    revision: 1,
  })
  expect(
    await saveIncidentJudgment(context, { ...first, result: "reportable" }, "key", human),
  ).toBe("idempotency_key_reused")
})
