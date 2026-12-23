/**
 * 有効期間の終わりが始まりより後で、読む人と出典が重ならないか。要約、決定の記録、推論による資料は出典を持つ。
 */
function isWellFormedContent(
  this: void,
  value: {
    kind: string
    origin: string
    effective_from: string
    effective_until: string | null
    readers: readonly string[]
    sources: ReadonlyArray<{ id: string }>
  },
) {
  return (
    (!value.effective_until || value.effective_until > value.effective_from) &&
    new Set(value.readers).size === value.readers.length &&
    new Set(value.sources.map((source) => source.id)).size === value.sources.length &&
    (!["summary", "decision"].includes(value.kind) || value.sources.length > 0) &&
    (value.origin !== "inference" || value.sources.length > 0)
  )
}

/** 下書きだけが内容を持ち、自分を出典に挙げないか。 */
function isWellFormedChange(
  this: void,
  value: {
    id: string
    action: string
    content?: { sources: ReadonlyArray<{ id: string }> } | undefined
  },
) {
  return (
    (value.action === "draft") === (value.content !== undefined) &&
    !value.content?.sources.some((source) => source.id === value.id)
  )
}

export const articleRules = Object.freeze({ isWellFormedContent, isWellFormedChange })
