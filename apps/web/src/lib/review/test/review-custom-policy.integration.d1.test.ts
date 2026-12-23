import { expect, test } from "vitest"
import { rejects } from "node:assert/strict"
import { z } from "zod"
import { reviewHttpFixture } from "@/lib/review/test/review-http.test-support"

const decision = z.object({
  revision: z.number(),
  decision_target: z.object({
    proposal_version: z.number(),
    proposal_digest: z.string(),
    task_key: z.string(),
    task_round: z.number(),
  }),
})

test("独自の尺度と区分配分で作成・提出・承認し、制度と集計結果を履歴に保つ", async () => {
  const fixture = await reviewHttpFixture()
  /** 評価のAPIを、画面からサインインした人として呼ぶ。 */
  const read = async (actor: number, path: string) =>
    (await fixture.call(actor, `/talent/reviews/${path}`)).json()
  const write = (actor: number, path: string, body: unknown, key: string = crypto.randomUUID()) =>
    fixture.call(actor, `/talent/reviews/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body),
    })
  const cycleId = crypto.randomUUID()
  const sheetId = crypto.randomUUID()
  const policy = {
    version: 1,
    scale: [
      { value: 1, label: "改善" },
      { value: 3, label: "標準" },
      { value: 7, label: "期待超過" },
    ],
    sections: [
      { key: "mbo", name: "目標", weight: 70 },
      { key: "behavior", name: "行動", weight: 30 },
    ],
  }
  const period = {
    id: cycleId,
    name: "上期",
    starts_on: "2026-04-01",
    ends_on: "2026-09-30",
    evaluation_policy: policy,
    goal_workflow: fixture.workflow,
    evaluation_workflow: fixture.workflow,
    reason: "制度を固定",
  }
  const key = crypto.randomUUID()
  const created = await write(0, "cycles", period, key)
  expect(created.status).toBe(201)
  const createdCycle = await created.json()
  expect(createdCycle).toMatchObject({ evaluation_policy: policy })
  expect(await (await write(0, "cycles", period, key)).json()).toEqual(createdCycle)
  const behavior = {
    id: crypto.randomUUID(),
    title: "行動目標",
    success_criteria: "確認可能な行動",
    weight: 100,
    section_key: "behavior",
  }
  const sheet = {
    id: sheetId,
    cycle_id: cycleId,
    goals: [fixture.goal, behavior],
    reason: "目標を設定",
  }
  expect((await write(0, "sheets", sheet)).status).toBe(201)
  await rejects(
    fixture.database
      .prepare(
        "UPDATE review_sheets SET revision = revision + 1, snapshot_json = json_set(snapshot_json, '$.revision', revision + 1, '$.evaluation_policy.sections[0].weight', 60) WHERE id = ?",
      )
      .bind(sheetId)
      .run(),
    /review_sheet_revision_conflict/,
  )
  const submit = { expected_revision: 1, reason: "目標を提出" }
  expect(
    (await write(0, `sheets/${sheetId}/commands`, { operation: "submit_goals", ...submit })).status,
  ).toBe(200)
  const firstTarget = decision.parse(await read(1, `sheets/${sheetId}`))
  expect(
    (
      await write(1, `sheets/${sheetId}/commands`, {
        operation: "decide",
        action: "approve",
        expected_revision: firstTarget.revision,
        target: firstTarget.decision_target,
        reason: "目標を確認",
      })
    ).status,
  ).toBe(200)
  const finalTarget = decision.parse(await read(0, `sheets/${sheetId}`))
  expect(
    (
      await write(2, `sheets/${sheetId}/commands`, {
        operation: "decide",
        action: "approve",
        expected_revision: finalTarget.revision,
        target: finalTarget.decision_target,
        reason: "目標を確認",
      })
    ).status,
  ).toBe(200)
  const assessments = [
    { goal_id: fixture.goal.id, score: 7, actual: "実績", comment: "根拠" },
    { goal_id: behavior.id, score: 3, actual: "行動の実績", comment: "根拠" },
  ]
  const invalid = {
    expected_revision: 4,
    reason: "自己評価",
    assessments: assessments.map((value) => ({ ...value, score: 5 })),
  }
  expect(
    (await write(0, `sheets/${sheetId}/commands`, { operation: "self_evaluate", ...invalid }))
      .status,
  ).toBe(422)
  const self = { expected_revision: 4, reason: "自己評価", assessments }
  expect(
    (await write(0, `sheets/${sheetId}/commands`, { operation: "self_evaluate", ...self })).status,
  ).toBe(200)
  expect(await read(0, `sheets/${sheetId}`)).toMatchObject({
    revision: 5,
    self_evaluation_summary: { weighted_score: 5.8, normalized_score: 80 },
  })
  const evaluation = { expected_revision: 5, reason: "評価を提出" }
  expect(
    (
      await write(0, `sheets/${sheetId}/commands`, {
        operation: "submit_evaluation",
        ...evaluation,
      })
    ).status,
  ).toBe(200)
  const rated = [
    { goal_id: fixture.goal.id, score: 3, comment: "確認した根拠" },
    { goal_id: behavior.id, score: 7, comment: "確認した根拠" },
  ]
  const target = decision.parse(await read(1, `sheets/${sheetId}`))
  expect(
    (
      await write(1, `sheets/${sheetId}/commands`, {
        operation: "decide",
        action: "approve",
        expected_revision: target.revision,
        target: target.decision_target,
        reason: "評価を確認",
        assessments: rated,
      })
    ).status,
  ).toBe(200)
  const last = decision.parse(await read(0, `sheets/${sheetId}`))
  expect(
    (
      await write(2, `sheets/${sheetId}/commands`, {
        operation: "decide",
        action: "approve",
        expected_revision: last.revision,
        target: last.decision_target,
        reason: "評価を確定",
        assessments: rated,
      })
    ).status,
  ).toBe(200)
  const history = z
    .object({ data: z.array(z.unknown()) })
    .parse(await read(0, `sheets/${sheetId}/history`))
  expect(history.data).toHaveLength(8)
  expect(history.data.at(-1)).toMatchObject({
    snapshot: { status: "finalized", evaluation_policy: policy },
    detail: { evaluation_summary: { weighted_score: 4.2, normalized_score: 53.33 } },
  })
})
