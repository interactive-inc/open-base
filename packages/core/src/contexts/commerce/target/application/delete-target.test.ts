import { expect, test } from "vitest"
import { deleteTarget } from "@open-base/core/commerce/target/application/delete-target"

const id = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const command = { id, expected_revision: 2 }
const snapshots = {} as D1PreparedStatement

type Result =
  | { id: string; deleted_revisions: number }
  | "catalog_record_unavailable"
  | "catalog_revision_conflict"

function fake(result: Result = { id, deleted_revisions: 2 }) {
  const calls: unknown[] = []
  const context = {
    targets: {
      delete: async (
        command: unknown,
        employee: string,
        dependents: readonly D1PreparedStatement[],
      ) => {
        calls.push({ command, employee, dependents })
        return result
      },
    },
    snapshots: {
      prepareDeleteForTarget: (targetId: string) => {
        calls.push({ snapshotsOf: targetId })
        return snapshots
      },
    },
  }
  return { context, calls }
}

test("目標を管理する人が、見込みの写しを同じバッチで消しながら目標を消す", async () => {
  const { context, calls } = fake()
  expect(await deleteTarget(context, command, employeeId)).toEqual({ id, deleted_revisions: 2 })
  expect(calls).toEqual([
    { snapshotsOf: id },
    { command, employee: employeeId, dependents: [snapshots] },
  ])
})

test("他の人の目標は無い目標、古い版は競合として返す", async () => {
  expect(await deleteTarget(fake("catalog_record_unavailable").context, command, employeeId)).toBe(
    "target_unavailable",
  )
  expect(await deleteTarget(fake("catalog_revision_conflict").context, command, employeeId)).toBe(
    "target_revision_conflict",
  )
})
