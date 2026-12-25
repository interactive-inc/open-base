import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordRevenueSchedule } from "@open-base/core/accounting/revenue/application/record-revenue-schedule"
import { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import { RevenueScheduleRepository } from "@open-base/core/accounting/revenue/infrastructure/repositories/revenue-schedule.repository"
import {
  recorded,
  revenueLineOf,
  revenueScheduleOf,
} from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"

type Fields = ReturnType<typeof revenueScheduleOf>

type Props = Parameters<RecordRevenueSchedule["execute"]>[0]

type Basis = NonNullable<Fields["basis"]>

const scheduleOf = (fields: Fields) =>
  new RevenueScheduleEntity({ version: new RevenueScheduleChangeValue(fields) })

function record(
  state: { latest?: Fields; replay?: Fields; isBasisTaken?: boolean; isRevenueHeld?: boolean } = {},
) {
  const saved: { revision: number; sameSales: readonly Basis[] }[] = []
  const revenueScheduleRepository = repositoryFake(RevenueScheduleRepository, {
    load: async () => ({
      replay: state.replay ? scheduleOf(state.replay) : null,
      latest: state.latest ? scheduleOf(state.latest) : null,
    }),
    isBasisTaken: async () => state.isBasisTaken ?? false,
    isRevenueHeld: async (bases: readonly Basis[]) =>
      bases.length > 0 && (state.isRevenueHeld ?? false),
    save: async (schedule: RevenueScheduleEntity, _key: string, sameSales: readonly Basis[]) => {
      saved.push({ revision: schedule.revision, sameSales })
      return { id: schedule.id, revision: schedule.revision }
    },
  })
  const useCase = new RecordRevenueSchedule(unitContext, { revenueScheduleRepository })
  return {
    saved,
    execute: (fields: Fields, extra: Partial<Props> = {}) =>
      useCase.execute({
        ...fields,
        key: "key",
        today: "2027-04-30",
        isCounterpartyCurrent: true,
        isBasisUsable: true,
        sameSales: [],
        ...extra,
      }),
  }
}

const refused = (code: string) => ({ constructor: ConflictError, code })

const line = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
const project = { type: "project" as const, id: crypto.randomUUID() }

test("最初の版は、相手の名前が最新で、元の記録が使えるときだけ受ける", async () => {
  const schedule = revenueScheduleOf({ basis: line })
  const { saved, execute } = record()
  expect(await execute(schedule)).toEqual({ id: schedule.id, revision: 1 })
  expect(await execute(schedule, { isCounterpartyCurrent: false })).toMatchObject(
    refused("revenue_schedule_counterparty_outdated"),
  )
  expect(await execute(schedule, { isBasisUsable: false })).toMatchObject(
    refused("revenue_schedule_basis_unavailable"),
  )
  // 計上そのものの誤りは、参照先の誤りより先に答える。
  expect(
    await execute({ ...schedule, total_minor: 1 }, { isCounterpartyCurrent: false }),
  ).toMatchObject(refused("revenue_schedule_total_exceeded"))
  expect(saved).toHaveLength(1)
})

test("元の記録に計上があるか、同じ売上をほかの計上が持てば断り、保存と同時にも確かめさせる", async () => {
  const schedule = revenueScheduleOf({ basis: line })
  const sameSales = [project]
  const { saved, execute } = record()
  expect(await execute(schedule, { sameSales })).toMatchObject({ revision: 1 })
  expect(saved).toEqual([{ revision: 1, sameSales }])

  expect(await record({ isBasisTaken: true }).execute(schedule)).toMatchObject(
    refused("revenue_schedule_basis_taken"),
  )
  const held = record({ isRevenueHeld: true })
  expect(await held.execute(schedule, { sameSales })).toMatchObject(
    refused("revenue_schedule_sale_taken"),
  )
  expect(held.saved).toEqual([])
})

test("総額が0の計上は売上を持たず、持つようになる版で確かめる", async () => {
  const sameSales = [project]
  const released = revenueScheduleOf({ basis: line, total_minor: 0, lines: [] })
  const first = record({ isRevenueHeld: true })
  expect(await first.execute(released, { sameSales })).toMatchObject({ revision: 1 })
  expect(first.saved).toEqual([{ revision: 1, sameSales: [] }])

  const revised = { expected_revision: 1, change: { type: "revised" as const } }
  const back = { ...released, ...revised, total_minor: 1 }
  const { saved, execute } = record({ latest: released })
  expect(await execute(back, { sameSales })).toMatchObject({ revision: 2 })
  expect(saved).toEqual([{ revision: 2, sameSales }])
  expect(
    await record({ latest: released, isRevenueHeld: true }).execute(back, { sameSales }),
  ).toMatchObject(refused("revenue_schedule_sale_taken"))

  // 売上を持ち続ける版と、手放す版は、確かめ直さない。
  const latest = { ...released, total_minor: 1 }
  for (const total_minor of [2, 0]) {
    const next = record({ latest, isRevenueHeld: true })
    expect(await next.execute({ ...back, total_minor }, { sameSales })).toMatchObject({
      revision: 2,
    })
    expect(next.saved).toEqual([{ revision: 2, sameSales: [] }])
  }
})

test("後の版では元の記録を確かめ直さず、相手は名前か版を替えるときだけ確かめる", async () => {
  const latest = revenueScheduleOf({ basis: line, lines: [revenueLineOf("2027-04")] })
  const next = { ...latest, expected_revision: 1, reason: "Next" }
  const gone = { isCounterpartyCurrent: false, isBasisUsable: false }
  const { saved, execute } = record({ latest, isBasisTaken: true })
  expect(
    await execute(
      { ...next, change: { type: "recorded" }, lines: [revenueLineOf("2027-04", recorded)] },
      gone,
    ),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(await execute({ ...next, change: { type: "revised" } }, gone)).toMatchObject({
    revision: 2,
  })
  expect(saved).toHaveLength(2)

  const renamed = {
    ...next,
    change: { type: "revised" as const },
    counterparty: { ...latest.counterparty, revision: 2, name: "Example Group" },
  }
  expect(await execute(renamed, gone)).toMatchObject(
    refused("revenue_schedule_counterparty_outdated"),
  )
  expect(await execute(renamed)).toMatchObject({ revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = revenueScheduleOf({ basis: line })
  const { saved, execute } = record({
    replay,
    latest: { ...replay, expected_revision: 4 },
    isRevenueHeld: true,
  })
  expect(await execute(replay, { isCounterpartyCurrent: false })).toEqual({
    id: replay.id,
    revision: 1,
  })
  // 月の並び順だけが違う要求は、同じ内容とみなす。
  expect(await execute({ ...replay, lines: replay.lines.toReversed() })).toEqual({
    id: replay.id,
    revision: 1,
  })
  expect(await execute({ ...replay, total_minor: 1000001 })).toMatchObject(
    refused("idempotency_key_reused"),
  )
  expect(saved).toEqual([])
})
