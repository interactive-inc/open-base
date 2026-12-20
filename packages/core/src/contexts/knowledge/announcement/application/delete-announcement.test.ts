import { expect, test } from "vitest"
import { deleteAnnouncement } from "@open-base/core/knowledge/announcement/application/delete-announcement"

const id = crypto.randomUUID()
const acknowledgments = {} as D1PreparedStatement
const reminders = {} as D1PreparedStatement

function fake(
  result:
    | { id: string; deleted_revisions: number }
    | "catalog_record_unavailable"
    | "catalog_revision_conflict",
) {
  const calls: Array<{ command: unknown; dependents: readonly unknown[] }> = []
  const store = {
    announcements: {
      delete: async (command: unknown, dependents: readonly D1PreparedStatement[]) => {
        calls.push({ command, dependents })
        return result
      },
    },
    acknowledgments: { prepareDelete: () => acknowledgments },
    reminders: { prepareDelete: () => reminders },
  }
  return { store, calls }
}

test("確認と通知の記録を同じバッチで消してから告知を全ての版ごと消す", async () => {
  const { store, calls } = fake({ id, deleted_revisions: 3 })
  expect(await deleteAnnouncement(store, { id, expected_revision: 3 })).toEqual({
    id,
    deleted_revisions: 3,
  })
  expect(calls).toEqual([
    { command: { id, expected_revision: 3 }, dependents: [acknowledgments, reminders] },
  ])
})

test("無い告知と再送は404、読んだ後に版が足されていれば競合にする", async () => {
  expect(
    await deleteAnnouncement(fake("catalog_record_unavailable").store, {
      id,
      expected_revision: 1,
    }),
  ).toBe("announcement_not_found")
  expect(
    await deleteAnnouncement(fake("catalog_revision_conflict").store, {
      id,
      expected_revision: 1,
    }),
  ).toBe("announcement_revision_conflict")
})
