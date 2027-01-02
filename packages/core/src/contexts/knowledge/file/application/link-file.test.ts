import { sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { LinkFile } from "@open-base/core/knowledge/file/application/link-file"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

/** 隠す案件が無い会社。 */
const hiddenProjectIds = () => sql`SELECT NULL WHERE 0`

const file_id = crypto.randomUUID()
const saved = { type: "opportunity", id: crypto.randomUUID() }
const other = { type: "lead", id: crypto.randomUUID() }

function link(links: ReadonlyArray<typeof saved>) {
  const added: FileLinkValue[] = []
  const linkFile = new LinkFile(unitContext, {
    fileRepository: repositoryFake(FileRepository, {
      links: async () => links.map((props) => new FileLinkValue(props)),
      link: async (id: string, value: FileLinkValue) => {
        added.push(value)
        return { id, link: value }
      },
    }),
  })
  return { added, linkFile }
}

test("別の記録にも付け、もう付いていれば何もせずに同じ答えを返す", async () => {
  const { added, linkFile } = link([saved])
  expect(
    await linkFile.execute({ file_id, ...other, isRecordKnown: true, hiddenProjectIds }),
  ).toEqual({
    id: file_id,
    link: other,
  })
  expect(added).toEqual([other])
  expect(
    await linkFile.execute({ file_id, ...saved, isRecordKnown: false, hiddenProjectIds }),
  ).toEqual({
    id: file_id,
    link: saved,
  })
  expect(added).toHaveLength(1)
})

test("無いファイルと、無い記録には付けない", async () => {
  const { added, linkFile } = link([saved])
  expect(
    await linkFile.execute({ file_id, ...other, isRecordKnown: false, hiddenProjectIds }),
  ).toMatchObject({
    constructor: NotFoundError,
    code: "file_linked_record_not_found",
  })
  expect(added).toEqual([])
  expect(
    await link([]).linkFile.execute({ file_id, ...other, isRecordKnown: true, hiddenProjectIds }),
  ).toMatchObject({ constructor: NotFoundError, code: "file_not_found" })
})
