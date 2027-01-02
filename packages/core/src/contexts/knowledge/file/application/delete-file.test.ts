import { sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteFile } from "@open-base/core/knowledge/file/application/delete-file"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

/** 隠す案件が無い会社。 */
const hiddenProjectIds = () => sql`SELECT NULL WHERE 0`

const command = { id: crypto.randomUUID(), expected_revision: 2 }

const remove = (result: Awaited<ReturnType<FileRepository["delete"]>>) => {
  const checked: ReadonlyArray<string>[] = []
  const deleteFile = new DeleteFile(unitContext, {
    fileRepository: repositoryFake(FileRepository, {
      delete: async (_command: unknown, writableTypes: ReadonlyArray<string>) => {
        checked.push(writableTypes)
        return result
      },
    }),
  })
  return {
    checked,
    run: () => deleteFile.execute({ ...command, writableTypes: ["opportunity"], hiddenProjectIds }),
  }
}

test("入口が確かめた種類を渡して消し、無いファイルと古い版を符号で分ける", async () => {
  const deleted = { id: command.id, deleted_revisions: 2 }
  const { checked, run } = remove(deleted)
  expect(await run()).toEqual(deleted)
  expect(checked).toEqual([["opportunity"]])
  expect(await remove(new NotFoundError("catalog_record_not_found")).run()).toMatchObject({
    constructor: NotFoundError,
    code: "file_not_found",
  })
  expect(await remove(new ConflictError("catalog_revision_conflict")).run()).toMatchObject({
    constructor: ConflictError,
    code: "file_revision_conflict",
  })
})
