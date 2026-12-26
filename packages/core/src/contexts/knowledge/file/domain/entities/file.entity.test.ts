import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { FileEntity } from "@open-base/core/knowledge/file/domain/entities/file.entity"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { attachmentOf, fileOf, nextOf } from "@open-base/core/knowledge/file/test/file.test-support"

const conflict = { constructor: ConflictError, code: "file_revision_conflict" }

test("差し替えた版だけが新しい添付を持ち、題名だけを直した版は持たない", () => {
  const first = fileOf()
  const opened = FileEntity.open(new FileChangeValue(first))
  expect(opened).toMatchObject({ id: first.id, revision: 1, isAttachmentAdded: true })
  const saved = new FileEntity({ version: new FileChangeValue(first), isAttachmentAdded: false })
  expect(saved.change(new FileChangeValue(nextOf(first, { name: "Renamed" })))).toMatchObject({
    revision: 2,
    isAttachmentAdded: false,
  })
  expect(saved.change(new FileChangeValue(nextOf(first, attachmentOf("b"))))).toMatchObject({
    revision: 2,
    isAttachmentAdded: true,
  })
})

test("無いファイルの次の版と、読んだ後に進んだ版は断る", () => {
  const first = fileOf()
  const second = nextOf(first)
  expect(FileEntity.open(new FileChangeValue(second))).toMatchObject(conflict)
  const saved = new FileEntity({ version: new FileChangeValue(second), isAttachmentAdded: false })
  expect(saved.change(new FileChangeValue(second))).toMatchObject(conflict)
  expect(saved.change(new FileChangeValue(first))).toMatchObject(conflict)
})
