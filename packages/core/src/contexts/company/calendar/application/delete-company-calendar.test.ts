import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteCompanyCalendar } from "@open-base/core/company/calendar/application/delete-company-calendar"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const deleted = { id: command.id, deleted_revisions: 2 }

const remove = (result: Awaited<ReturnType<CompanyCalendarRepository["delete"]>>) =>
  new DeleteCompanyCalendar(unitContext, {
    companyCalendarRepository: repositoryFake(CompanyCalendarRepository, {
      delete: async () => result,
    }),
  }).execute(command)

test("全ての版を消し、無い暦と古い版を符号で分ける", async () => {
  expect(await remove(deleted)).toEqual(deleted)
  expect(await remove(new NotFoundError("catalog_record_not_found"))).toMatchObject({
    code: "calendar_not_found",
  })
  expect(await remove(new ConflictError("catalog_revision_conflict"))).toMatchObject({
    code: "calendar_revision_conflict",
  })
})
