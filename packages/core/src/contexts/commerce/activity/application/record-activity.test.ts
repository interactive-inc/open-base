import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordActivity } from "@open-base/core/commerce/activity/application/record-activity"
import type { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

const props = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "First call",
  channel: "call",
  status: "planned",
  outcome: null,
  owner_employee_id: crypto.randomUUID(),
  activity_on: "2027-01-10",
  starts_at: null,
  ends_at: null,
  location: null,
  references: [{ type: "person", id: crypto.randomUUID() }],
  notes: "",
  key: "first",
  today: "2027-01-08",
  isOwnerActive: true,
  areReferencesKnown: true,
  cancelledOpportunityIds: [],
} as const

/** 今の行だけを持つ。最後の依頼の冪等キーだけを覚えている。 */
function useCase() {
  const saved: Array<{ activity: ActivityEntity; key: string }> = []
  const record = new RecordActivity(unitContext, {
    activityRepository: repositoryFake(ActivityRepository, {
      load: async (_id: string, key: string) => {
        const latest = saved.at(-1)
        return latest === undefined
          ? { replay: null, latest: null }
          : { replay: latest.key === key ? latest.activity : null, latest: latest.activity }
      },
      save: async (activity: ActivityEntity, key: string) => {
        saved.push({ activity, key })
        return { id: activity.id, revision: activity.revision }
      },
    }),
  })
  return { record, saved }
}

test("予定を済みに直し、どの向きにも戻せる。済みの日は今日より後にできない", async () => {
  const { record } = useCase()
  expect(await record.execute(props)).toEqual({ id: props.id, revision: 1 })

  const done = { ...props, status: "done", outcome: "absent", key: "second" } as const
  expect(await record.execute({ ...done, expected_revision: 1 })).toMatchObject({
    constructor: UnprocessableError,
    code: "activity_done_after_today",
  })
  expect(
    await record.execute({ ...done, expected_revision: 1, activity_on: "2027-01-08" }),
  ).toEqual({ id: props.id, revision: 2 })
  expect(await record.execute({ ...props, expected_revision: 2, key: "third" })).toEqual({
    id: props.id,
    revision: 3,
  })
})

test("読んだ番号が古ければ断り、消した活動を直す依頼で作り直さない", async () => {
  const { record, saved } = useCase()
  expect(await record.execute({ ...props, expected_revision: 1 })).toMatchObject({
    constructor: NotFoundError,
    code: "activity_not_found",
  })
  await record.execute(props)
  for (const expected_revision of [0, 2]) {
    expect(await record.execute({ ...props, expected_revision, key: "other" })).toMatchObject({
      constructor: ConflictError,
      code: "activity_revision_conflict",
    })
  }
  expect(saved).toHaveLength(1)
})

test("最後の依頼の再送は、指す記録や担当が変わった後も同じ答えを返し、内容が違えば断る", async () => {
  const { record, saved } = useCase()
  const later = { ...props, isOwnerActive: false, areReferencesKnown: false }
  await record.execute(props)
  expect(await record.execute(later)).toEqual({ id: props.id, revision: 1 })
  expect(await record.execute({ ...later, notes: "Other" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toHaveLength(1)
})

test("在籍していない人を新しい担当にせず、担当が退職した活動はそのまま直せる", async () => {
  const { record } = useCase()
  expect(await record.execute({ ...props, isOwnerActive: false })).toMatchObject({
    constructor: ConflictError,
    code: "activity_owner_unavailable",
  })
  await record.execute(props)
  const change = { ...props, expected_revision: 1, key: "second", isOwnerActive: false }
  expect(await record.execute({ ...change, owner_employee_id: crypto.randomUUID() })).toMatchObject(
    { code: "activity_owner_unavailable" },
  )
  expect(await record.execute({ ...change, name: "Renamed" })).toEqual({
    id: props.id,
    revision: 2,
  })
})

test("指す記録が一つでも無ければ保存しない", async () => {
  const { record, saved } = useCase()
  expect(await record.execute({ ...props, areReferencesKnown: false })).toMatchObject({
    constructor: ConflictError,
    code: "activity_reference_unavailable",
  })
  expect(saved).toEqual([])
})

test("取り消した商談は新しく指せず、前から指す活動は直せる", async () => {
  const { record, saved } = useCase()
  const opportunity = { type: "opportunity", id: crypto.randomUUID() } as const
  const pointing = { ...props, references: [opportunity] }
  const cancelledOpportunityIds = [opportunity.id]
  expect(await record.execute({ ...pointing, cancelledOpportunityIds })).toMatchObject({
    constructor: ConflictError,
    code: "activity_opportunity_cancelled",
  })
  expect(saved).toEqual([])
  await record.execute(pointing)
  const change = { ...pointing, cancelledOpportunityIds, expected_revision: 1, key: "second" }
  expect(await record.execute({ ...change, name: "Renamed" })).toEqual({
    id: props.id,
    revision: 2,
  })
})
