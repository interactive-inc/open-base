// 休憩の合計だけが分かる勤務から、送信前に確認する文を作る。
import { ShiftDurationValue } from "@open-base/core/attendance/shift/domain/values/shift-duration.value"

const minutes = new ShiftDurationValue({
  elapsedMs: 9 * 60 * 60000,
  breakMs: 30 * 60000,
}).wholeMinutes

if (minutes === null) {
  throw new Error("勤務時間を分単位で確認してください")
}

console.log(`本日の実働は${minutes}分です。`)
