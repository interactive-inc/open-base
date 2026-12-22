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
      delete: async (command: unknown) => {
        calls.push(command)
        return result
      },
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("予約を読んだ版で消し、無い予約と古い版を断る", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(BookingRepository, deleted.repository),
    }).execute({
      ...command,
    }),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([command])
  expect(
    await new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(
        BookingRepository,
        fake(new NotFoundError("catalog_record_unavailable")).repository,
      ),
    }).execute({
      ...command,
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
    }),
  ).toMatchObject({ constructor: ConflictError, code: "booking_revision_conflict" })
  await expect(
    new DeleteBooking(unitContext, {
      bookingRepository: repositoryFake(BookingRepository, deleted.repository),
    }).execute({
      ...command,
      expected_revision: 0,
    }),
  ).rejects.toThrow()
})
