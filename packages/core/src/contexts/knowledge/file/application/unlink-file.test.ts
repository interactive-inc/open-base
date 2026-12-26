import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { UnlinkFile } from "@open-base/core/knowledge/file/application/unlink-file"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

const file_id = crypto.randomUUID()
const saved = { type: "opportunity", id: crypto.randomUUID() }
const other = { type: "lead", id: crypto.randomUUID() }

function unlink(links: ReadonlyArray<typeof saved>) {
  const removed: FileLinkValue[] = []
  const unlinkFile = new UnlinkFile(unitContext, {
    fileRepository: repositoryFake(FileRepository, {
      links: async () => links.map((props) => new FileLinkValue(props)),
      unlink: async (id: string, value: FileLinkValue) => {
        removed.push(value)
        return { id, link: value }
      },
    }),
  })
  return { removed, unlinkFile }
}

test("ほかの付け先が残るときだけ外し、もう外れていれば何もせずに同じ答えを返す", async () => {
  const { removed, unlinkFile } = unlink([saved, other])
  const answer = { id: file_id, link: other }
  expect(await unlinkFile.execute({ file_id, ...other })).toEqual(answer)
  expect(removed).toEqual([other])
  const last = unlink([saved])
  expect(await last.unlinkFile.execute({ file_id, ...other })).toEqual(answer)
  expect(await last.unlinkFile.execute({ file_id, ...saved })).toMatchObject({
    constructor: ConflictError,
    code: "file_last_link",
  })
  expect(last.removed).toEqual([])
})

test("無いファイルは、無いファイルとして答える", async () => {
  expect(await unlink([]).unlinkFile.execute({ file_id, ...saved })).toMatchObject({
    constructor: NotFoundError,
    code: "file_not_found",
  })
})
