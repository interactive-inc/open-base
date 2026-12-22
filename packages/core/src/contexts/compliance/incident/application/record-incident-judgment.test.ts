import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import type { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { expect, test } from "vitest"
import { RecordIncidentJudgment } from "@open-base/core/compliance/incident/application/record-incident-judgment"
import {
  guardOf,
  incidentsOf,
} from "@open-base/core/compliance/incident/test/application.test-support"
import type { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import {
  incidentOf,
  judgmentOf,
  now,
  failureOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

const incident = incidentOf()

function fake(
  state: {
    incident?: IncidentChange | null
    latest?: IncidentJudgmentChange
    replay?: { snapshot: IncidentJudgmentChange; revision: number }
  } = {},
) {
  const saved: Array<{
    judgment: IncidentJudgmentEntity
    references: readonly object[]
  }> = []
  const context = {
    incidentsRepository: repositoryFake(
      IncidentRepository,
      incidentsOf(state.incident === undefined ? incident : state.incident),
    ),
    judgmentsRepository: repositoryFake(IncidentJudgmentRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        judgment: IncidentJudgmentEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ judgment, references })
        return {
          id: judgment.incidentId,
          revision: judgment.baseRevision + 1,
        }
      },
    }),
  }
  return { context, saved }
}

const human = { now, decidedByHuman: true }

test("判定は使った事故の版が保存の時にも最新であることを同じバッチで確かめる", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordIncidentJudgment(unitContext, context).execute({
      ...judgmentOf(incident.id),
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: incident.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${incident.id}:1`)])
})

test("人の本人でなければ、事故が無ければ、理由の無い変更なら記録しない", async () => {
  expect(
    failureOf(
      await new RecordIncidentJudgment(unitContext, fake().context).execute({
        ...judgmentOf(incident.id),
        key: "key",
        now,
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "incident_human_decision_required"])
  expect(
    failureOf(
      await new RecordIncidentJudgment(unitContext, fake({ incident: null }).context).execute({
        ...judgmentOf(incident.id),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([NotFoundError, "incident_not_found"])
  const first = judgmentOf(incident.id)
  expect(
    failureOf(
      await new RecordIncidentJudgment(unitContext, fake({ latest: first }).context).execute({
        ...judgmentOf(incident.id, { expected_revision: 1, result: "reportable" }),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "incident_judgment_reason_required"])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const first = judgmentOf(incident.id)
  const { context } = fake({ replay: { snapshot: first, revision: 1 } })
  expect(
    await new RecordIncidentJudgment(unitContext, context).execute({
      ...first,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: incident.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new RecordIncidentJudgment(unitContext, context).execute({
        ...first,
        result: "reportable",
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})
