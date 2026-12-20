import { expect, test } from "vitest"
import { deleteBooking } from "@open-base/core/asset/booking/application/delete-booking"

type Result = Awaited<ReturnType<Parameters<typeof deleteBooking>[0]["delete"]>>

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
  expect(await deleteBooking(deleted.repository, command, employee)).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([{ command, employeeId: employee }])
  expect(
    await deleteBooking(fake("catalog_record_unavailable").repository, command, employee),
  ).toBe("booking_unavailable")
  expect(await deleteBooking(fake("catalog_revision_conflict").repository, command, employee)).toBe(
    "booking_revision_conflict",
  )
  await expect(
    deleteBooking(deleted.repository, { ...command, expected_revision: 0 }, employee),
  ).rejects.toThrow()
})
