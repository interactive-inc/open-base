import { expect, test } from "vitest"
import { PrivateTextValue } from "@open-base/core/feedback/feedback/domain/values/private-text.value"

test("URL、メールアドレス、電話、区切った番号、10桁以上の数字を、全角で書いても見つける", () => {
  for (const text of [
    "See https://example.com/records?id=1",
    "www.example.com",
    "Ask you@example.com",
    "ｙｏｕ＠ｅｘａｍｐｌｅ．ｃｏｍ",
    "03-0000-0000に掛けた",
    "03‐0000‐0000",
    "番号は1234567890",
    "番号は1234 5678 9012",
    "１２３４５６７８９０１２",
  ]) {
    expect(PrivateTextValue.findIn(text), text).not.toBeNull()
  }
})

test("日付、件数、時刻、記録の識別子は断らない", () => {
  for (const text of [
    "2027-04-01 09:30の一覧が1,200件で止まる",
    "20270401に作った記録",
    "記録は 00000000-0000-4000-8000-123456789012",
    "MCPの @ を含む検索",
    "例外は apps/web/src/index.ts:120",
  ]) {
    expect(PrivateTextValue.findIn(text), text).toBeNull()
  }
})
