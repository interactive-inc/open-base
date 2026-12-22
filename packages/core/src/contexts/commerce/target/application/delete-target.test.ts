import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import { DeleteTarget } from "@open-base/core/commerce/target/application/delete-target"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const id = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const command = { id, expected_revision: 2 }
const snapshots = fakeWriteEffect({ name: "snapshots" })

type Result = Awaited<ReturnType<TargetRepository["delete"]>>

function fake(result: Result = { id, deleted_revisions: 2 }) {
  const calls: unknown[] = []
  const context = {
    targetRepository: repositoryFake(TargetRepository, {
      delete: async (command: unknown, employee: string, dependents: readonly object[]) => {
        calls.push({ command, employee, dependents })
        return result
      },
    }),
    targetSnapshotRepository: repositoryFake(TargetSnapshotRepository, {
      prepareDeleteForTarget: (targetId: string) => {
        calls.push({ snapshotsOf: targetId })
        return snapshots
      },
    }),
  }
  return { context, calls }
}

test("目標を管理する人が、見込みの写しを同じバッチで消しながら目標を消す", async () => {
  const { context, calls } = fake()
  expect(await new DeleteTarget(unitContext, context).execute({ ...command, employeeId })).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(calls).toEqual([
    { snapshotsOf: id },
    { command, employee: employeeId, dependents: [snapshots] },
  ])
})

test("他の人の目標は無い目標、古い版は競合として返す", async () => {
  expectFailure(
    await new DeleteTarget(
      unitContext,
      fake(new NotFoundError("catalog_record_unavailable")).context,
    ).execute({
      ...command,
      employeeId,
    }),
    NotFoundError,
    "target_unavailable",
  )
  expectFailure(
    await new DeleteTarget(
      unitContext,
      fake(new ConflictError("catalog_revision_conflict")).context,
    ).execute({
      ...command,
      employeeId,
    }),
    ConflictError,
    "target_revision_conflict",
  )
})
