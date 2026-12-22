import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import { expect, test } from "vitest"
import { DeleteBooking } from "@open-base/core/asset/booking/application/delete-booking"

type Result = Awaited<ReturnType<BookingRepository["delete"]>>

function fake(result: Result) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      delete: async (command: unknown, employeeId: string) => {
        calls.push({ command, employeeId })
        return result
      },
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("本人の予約を読んだ版で消し、本人のほかには無い予約として返す", async () => {
  const employee = crypto.randomUUID()
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(BookingRepository, deleted.repository),
    }).execute({
      ...command,
      employeeId: employee,
    }),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([{ command, employeeId: employee }])
  expect(
    await new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(
        BookingRepository,
        fake(new NotFoundError("catalog_record_unavailable")).repository,
      ),
    }).execute({
      ...command,
      employeeId: employee,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "booking_unavailable" })
  expect(
    await new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(
        BookingRepository,
        fake(new ConflictError("catalog_revision_conflict")).repository,
      ),
    }).execute({
      ...command,
      employeeId: employee,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "booking_revision_conflict" })
  await expect(
    new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(BookingRepository, deleted.repository),
    }).execute({
      ...command,
      expected_revision: 0,
      employeeId: employee,
    }),
  ).rejects.toThrow()
})
