import { sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordFile } from "@open-base/core/knowledge/file/application/record-file"
import { FileEntity } from "@open-base/core/knowledge/file/domain/entities/file.entity"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import { fileOf, nextOf } from "@open-base/core/knowledge/file/test/file.test-support"

/** 隠す案件が無い会社。 */
const hiddenProjectIds = () => sql`SELECT NULL WHERE 0`

type Fields = ReturnType<typeof fileOf>

function record(state: { latest?: Fields; replay?: Fields } = {}) {
  const saved: FileEntity[] = []
  const entityOf = (fields: Fields | undefined) =>
    fields
      ? new FileEntity({ version: new FileChangeValue(fields), isAttachmentAdded: false })
      : null
  const recordFile = new RecordFile(unitContext, {
    fileRepository: repositoryFake(FileRepository, {
      load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
      save: async (file: FileEntity) => {
        saved.push(file)
        return { id: file.id, revision: file.revision }
      },
    }),
  })
  return {
    saved,
    execute: (fields: Fields, areLinkedRecordsKnown = true) =>
      recordFile.execute({ ...fields, key: "key", areLinkedRecordsKnown, hiddenProjectIds }),
  }
}

test("付ける記録が全てあるときだけ、最初の版を保存する", async () => {
  const file = fileOf()
  const { saved, execute } = record()
  expect(await execute(file, false)).toMatchObject({
    constructor: NotFoundError,
    code: "file_linked_record_not_found",
  })
  expect(saved).toEqual([])
  expect(await execute(file)).toEqual({ id: file.id, revision: 1 })
})

test("読んだ版が最新でなければ、保存せずに断る", async () => {
  const latest = fileOf()
  const { saved, execute } = record({ latest })
  expect(await execute(nextOf(nextOf(latest)))).toMatchObject({
    constructor: ConflictError,
    code: "file_revision_conflict",
  })
  expect(saved).toEqual([])
  expect(await execute(nextOf(latest))).toEqual({ id: latest.id, revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、題名か付け先が違えば断る", async () => {
  const replay = fileOf()
  const { saved, execute } = record({ replay, latest: nextOf(replay) })
  expect(await execute(replay, false)).toEqual({ id: replay.id, revision: 1 })
  for (const changed of [
    { ...replay, name: "Other" },
    { ...replay, links: [...replay.links, { type: "lead", id: crypto.randomUUID() }] },
  ]) {
    expect(await execute(changed)).toMatchObject({
      constructor: ConflictError,
      code: "idempotency_key_reused",
    })
  }
  expect(saved).toEqual([])
})
