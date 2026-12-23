/**
 * 担当者の判定（`requireWhistleblowingHandler`）が返した担当者。`employeeId` は外された通報を除くのに使う従業員、
 * `kinds` は受け持つ種類、`today` は監査に残す会社の日。資格と指定と除外を確かめる文は、認可済みの主体が持つ。
 */
export type WhistleblowingHandler = Readonly<{
  employeeId: string
  kinds: ReadonlyArray<string>
  today: string
}>
