import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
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

type Result = Awaited<ReturnType<TargetRepository["delete"]>>

function fake(result: Result = { id, deleted_revisions: 2 }) {
  const calls: unknown[] = []
  const context = {
    targetRepository: repositoryFake(TargetRepository, {
      delete: async (command: unknown, employee: string) => {
        calls.push({ command, employee })
        return result
      },
    }),
  }
  return { context, calls }
}

test("目標を閲覧する従業員を添えて目標を消す", async () => {
  const { context, calls } = fake()
  expect(await new DeleteTarget(unitContext, context).execute({ ...command, employeeId })).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(calls).toEqual([{ command, employee: employeeId }])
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
