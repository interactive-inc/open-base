import { ValidationError } from "@open-base/core/lib/errors"
import { NotificationMessageEntity } from "@open-base/core/messaging/notification/domain/entities/notification-message.entity"
import { expect, test } from "vitest"

const input = {
  recipientAccountIds: ["first"],
  kind: "system:security.alert",
  title: "Security setting changed",
  createdAt: new Date("2026-08-11T00:00:00.000Z"),
}

const create = (change: Partial<Parameters<typeof NotificationMessageEntity.create>[0]> = {}) => {
  let count = 0
  return NotificationMessageEntity.create({ ...input, ...change }, () => `id-${++count}`)
}

test("省いた項目を無いものとし、一人の宛先には通知と同じ識別子を使う", () => {
  const message = create()
  expect(message).toEqual(
    new NotificationMessageEntity({
      id: "id-1",
      kind: input.kind,
      title: input.title,
      body: null,
      source: null,
      action: null,
      resourceScope: null,
      priority: "normal",
      sender: null,
      publicationKey: null,
      recipients: [{ id: "id-1", accountId: "first" }],
      createdAt: input.createdAt,
    }),
  )
  expect(Object.isFrozen(message)).toBe(true)
})

test("宛先が二人以上なら、届け先ごとに別の識別子を使い、渡した順に並べる", () => {
  expect(create({ recipientAccountIds: ["second", "first"] })).toMatchObject({
    id: "id-1",
    recipients: [
      { id: "id-2", accountId: "second" },
      { id: "id-3", accountId: "first" },
    ],
  })
})

test("題名と本文と名前の長さは、絵文字を一文字として数える", () => {
  expect(
    create({
      title: "🙂".repeat(200),
      body: `${"🙂".repeat(19_997)}\r\n\t`,
      sender: { accountId: null, label: "🙂".repeat(512) },
    }),
  ).toBeInstanceOf(NotificationMessageEntity)
  expect(create({ title: "🙂".repeat(201) })).toBeInstanceOf(ValidationError)
  expect(create({ body: "x".repeat(20_001) })).toBeInstanceOf(ValidationError)
  expect(create({ sender: { accountId: null, label: "x".repeat(513) } })).toBeInstanceOf(
    ValidationError,
  )
})

test.each([
  ["名前空間の無い種類", { kind: "security_alert" }],
  ["大文字の名前空間", { kind: "System:security.alert" }],
  ["空白だけの題名", { title: "   " }],
  ["改行のある題名", { title: "line 1\nline 2" }],
  ["壊れた文字の題名", { title: "broken \ud83d" }],
  ["空白だけの本文", { body: "\n\t" }],
  ["空の本文", { body: "" }],
  ["制御文字のある本文", { body: "unsafe\u0000body" }],
  ["壊れた文字の本文", { body: "\ude42 broken" }],
  ["名前空間の無い参照", { source: { type: "account", id: "1" } }],
  ["空の参照", { source: { type: "system:account", id: "" } }],
  ["U+0000 のある参照", { source: { type: "system:account", id: "\u0000" } }],
  ["壊れた文字の参照", { action: { type: "system:account", id: "\ud83d" } }],
  ["空の範囲", { resourceScope: { type: "example:place", id: "" } }],
  ["空の送り主の名前", { sender: { accountId: "first", label: "" } }],
  ["空の公開の鍵", { publicationKey: "" }],
  ["長すぎる公開の鍵", { publicationKey: "x".repeat(513) }],
  ["不正な時刻", { createdAt: new Date(Number.NaN) }],
  ["宛先が無い", { recipientAccountIds: [] }],
  ["同じ宛先を二度書く", { recipientAccountIds: ["first", "first"] }],
])("保存できない通知を断る: %s", (_name, change) => {
  expect(create(change)).toMatchObject({ name: "ValidationError", code: "invalid_notification" })
})
