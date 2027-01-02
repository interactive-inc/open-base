import { expect, test } from "vitest"
import { AttachmentRangeValue } from "@open-base/core/attachment/attachment/domain/values/attachment-range.value"

test.each([
  ["bytes=0-3", 0, 4, "bytes 0-3/10"],
  ["bytes=4-", 4, 6, "bytes 4-9/10"],
  ["bytes=0-", 0, 10, "bytes 0-9/10"],
  ["bytes=9-9", 9, 1, "bytes 9-9/10"],
  ["bytes=8-99", 8, 2, "bytes 8-9/10"],
  ["bytes=-3", 7, 3, "bytes 7-9/10"],
  ["bytes=-99", 0, 10, "bytes 0-9/10"],
  ["Bytes=1-2", 1, 2, "bytes 1-2/10"],
])("%s は、その範囲だけを指す", (requested, offset, length, contentRange) => {
  const range = AttachmentRangeValue.create({ requested, byteSize: 10 })

  expect(range).toMatchObject({ offset, length, isPartial: true, contentRange })
})

test.each([
  undefined,
  "",
  "bytes=-",
  "bytes=5-2",
  "bytes=0-1,4-5",
  "bytes=a-b",
  "bytes 0-3",
  "items=0-3",
])("%s は、範囲の指定が無いものとして全部を指す", (requested) => {
  expect(AttachmentRangeValue.create({ requested, byteSize: 10 })).toEqual(
    AttachmentRangeValue.whole(10),
  )
  expect(AttachmentRangeValue.whole(10)).toMatchObject({ offset: 0, length: 10, isPartial: false })
})

test.each(["bytes=10-", "bytes=10-20", "bytes=-0", "bytes=99999999999999999999-"])(
  "%s は、本体に重ならないので断る",
  (requested) => {
    expect(AttachmentRangeValue.create({ requested, byteSize: 10 })).toMatchObject({
      kind: "range_not_satisfiable",
    })
  },
)
