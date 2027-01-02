import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordFeedbackLabel } from "@open-base/core/feedback/feedback/application/record-feedback-label"
import { FeedbackLabelEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-label.entity"
import { FeedbackLabelChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-label-change.value"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import { labelOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

type Fields = ReturnType<typeof labelOf>

function setup(state: { latest?: Fields; replay?: Fields; isNameTaken?: boolean } = {}) {
  const saved: FeedbackLabelEntity[] = []
  const entityOf = (fields?: Fields) =>
    fields ? new FeedbackLabelEntity({ version: new FeedbackLabelChangeValue(fields) }) : null
  const recordFeedbackLabel = new RecordFeedbackLabel(unitContext, {
    labelRepository: repositoryFake(FeedbackLabelRepository, {
      load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
      isNameTaken: async () => state.isNameTaken ?? false,
      save: async (label: FeedbackLabelEntity) => {
        saved.push(label)
        return { id: label.id, revision: label.revision }
      },
    }),
  })
  return {
    saved,
    execute: (fields: Fields) => recordFeedbackLabel.execute({ ...fields, key: "key" }),
  }
}

const label = labelOf()
const renamed = { ...label, expected_revision: 1, name: "Export" }

test("作って名前を変え、古い版と、ほかのラベルの名前は保存しない", async () => {
  expect(await setup().execute(label)).toEqual({ id: label.id, revision: 1 })
  expect(await setup({ latest: label }).execute(renamed)).toEqual({ id: label.id, revision: 2 })
  for (const [state, fields, code] of [
    [{}, renamed, "feedback_label_revision_conflict"],
    [{ latest: renamed }, renamed, "feedback_label_revision_conflict"],
    [{ isNameTaken: true }, label, "feedback_label_name_taken"],
  ] as const) {
    const { saved, execute } = setup(state)
    expect(await execute(fields)).toMatchObject({ constructor: ConflictError, code })
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は保存した版を返し、名前が違えば断る", async () => {
  const { saved, execute } = setup({ replay: label, latest: renamed })
  expect(await execute(label)).toEqual({ id: label.id, revision: 1 })
  expect(await execute({ ...label, name: "Other" })).toMatchObject({
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})
