// 休憩の合計だけが分かる勤務から、送信前に確認するメッセージを作る。
import { ShiftDurationValue } from "@open-base/core/attendance/shift/domain/values/shift-duration.value"
import { MessageContentValue } from "@open-base/core/chat/conversations/domain/values/message-content.value"

const minutes = new ShiftDurationValue({
  elapsedMs: 9 * 60 * 60000,
  breakMs: 30 * 60000,
}).wholeMinutes

if (minutes === null) {
  throw new Error("勤務時間を分単位で確認してください")
}

const body = `本日の実働は${minutes}分です。`

const content = new MessageContentValue({
  body,
  quoteMessageId: null,
  attachmentIds: [],
  mentionUserIds: [],
  notificationRecipientIds: [],
})

if (content.invalidField !== null) {
  throw new Error(`入力を確認してください（${content.invalidField}）`)
}

console.log(body)
