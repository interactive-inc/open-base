/** 評価の変更の記録に残す、再送を見分ける鍵と操作の内容。 */
export type ReviewCommand = Readonly<{
  idempotencyKey: string
  digest: string
  reason: string
  operation: string
  detail: unknown
}>
