import { expect, test } from "vitest"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ChangeCompanyCalendar } from "@open-base/core/company/calendar/application/change-company-calendar"
import { CompanyCalendarEntity } from "@open-base/core/company/calendar/domain/entities/company-calendar.entity"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"

const key = crypto.randomUUID()
const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  year: 2027,
  closed_weekdays: [0, 6],
  days: [{ date: "2027-01-01", kind: "closed" as const, name: "New year holiday" }],
}
const saved = new CompanyCalendarEntity({ version: new CompanyCalendarChangeValue(command) })

/** 保存済みの状態を渡し、保存しようとした版を `saves` に残す。 */
function change(
  stored: Readonly<{
    replay?: CompanyCalendarEntity
    latest?: CompanyCalendarEntity
    isYearTaken?: boolean
  }> = {},
) {
  const saves: CompanyCalendarEntity[] = []
  const useCase = new ChangeCompanyCalendar(unitContext, {
    companyCalendarRepository: repositoryFake(CompanyCalendarRepository, {
      load: async () => ({ replay: stored.replay ?? null, latest: stored.latest ?? null }),
      isYearTaken: async () => stored.isYearTaken ?? false,
      save: async (calendar) => {
        saves.push(calendar)
        return { id: calendar.id, revision: calendar.revision }
      },
    }),
  })
  return { saves, execute: useCase.execute.bind(useCase) }
}

test("最初の版と次の版を保存する", async () => {
  const opened = change()
  expect(await opened.execute({ ...command, key })).toEqual({ id: command.id, revision: 1 })
  const amended = change({ latest: saved })
  expect(await amended.execute({ ...command, expected_revision: 1, days: [], key })).toEqual({
    id: command.id,
    revision: 2,
  })
  expect([...opened.saves, ...amended.saves].map((calendar) => calendar.version.days)).toEqual([
    command.days,
    [],
  ])
})

test("同じ依頼の再送は保存済みの版を返し、内容が違えば断る", async () => {
  // 登録した後に次の版が足されていても、再送には最初の答えを返す。
  const replayed = change({ replay: saved, latest: saved, isYearTaken: true })
  expect(await replayed.execute({ ...command, key })).toEqual({ id: command.id, revision: 1 })
  expect(await replayed.execute({ ...command, closed_weekdays: [0], key })).toMatchObject({
    code: "idempotency_key_reused",
  })
  expect(replayed.saves).toEqual([])
})

test("別の暦がある年と、読んでから変わった暦には保存しない", async () => {
  const taken = change({ isYearTaken: true })
  expect(await taken.execute({ ...command, key })).toMatchObject({ code: "calendar_year_taken" })
  const stale = change({ latest: saved })
  expect(await stale.execute({ ...command, key })).toMatchObject({
    code: "calendar_revision_conflict",
  })
  expect([...taken.saves, ...stale.saves]).toEqual([])
})
