import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordScreening } from "@open-base/core/external/screening/application/record-screening"
import { ScreeningEntity } from "@open-base/core/external/screening/domain/entities/screening.entity"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"

type Fields = ReturnType<typeof screeningOf>

function record(state: { latest?: Fields; replay?: Fields; hasPending?: boolean } = {}) {
  const saved: ScreeningEntity[] = []
  const entityOf = (fields: Fields | undefined) =>
    fields ? new ScreeningEntity({ version: new ScreeningChangeValue(fields) }) : null
  const screeningRepository = repositoryFake(ScreeningRepository, {
    load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
    hasPending: async () => state.hasPending ?? false,
    save: async (screening: ScreeningEntity) => {
      saved.push(screening)
      return { id: screening.id, revision: screening.revision }
    },
  })
  const useCase = new RecordScreening(unitContext, { screeningRepository })
  return {
    saved,
    execute: (fields: Fields, isSubjectKnown = true) =>
      useCase.execute({ ...fields, key: "key", today: "2027-04-10", isSubjectKnown }),
  }
}

test("依頼は、相手が記録されていて、結果を待つ依頼がほかに無いときだけ受ける", async () => {
  const request = screeningOf()
  const { saved, execute } = record()
  expect(await execute(request, false)).toMatchObject({
    constructor: NotFoundError,
    code: "screening_subject_not_found",
  })
  expect(await record({ hasPending: true }).execute(request)).toMatchObject({
    constructor: ConflictError,
    code: "screening_request_pending",
  })
  expect(saved).toEqual([])
  expect(await execute(request)).toEqual({ id: request.id, revision: 1 })
})

test("頼まれずに行った確認と、依頼への結果は、結果を待つ依頼があっても記録する", async () => {
  const unasked = screeningOf(cleared)
  expect(await record({ hasPending: true }).execute(unasked)).toEqual({
    id: unasked.id,
    revision: 1,
  })
  expect(await record().execute(unasked, false)).toMatchObject({
    code: "screening_subject_not_found",
  })

  // 相手は最初の版で確かめているので、後の版では確かめ直さない。
  const latest = screeningOf()
  const completed = { ...latest, ...cleared, expected_revision: 1 }
  expect(await record({ latest, hasPending: true }).execute(completed, false)).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(await record({ latest }).execute({ ...completed, expected_revision: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "screening_revision_conflict",
  })
  expect(
    await record({ latest }).execute({ ...completed, checked_on: "2027-04-11" }),
  ).toMatchObject({ constructor: ConflictError, code: "screening_checked_in_future" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = screeningOf()
  const { saved, execute } = record({ replay, hasPending: true })
  expect(await execute(replay, false)).toEqual({ id: replay.id, revision: 1 })
  expect(await execute({ ...replay, note: "Other" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})
