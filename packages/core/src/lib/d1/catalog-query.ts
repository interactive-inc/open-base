/** 台帳の一覧の問い合わせ。履歴は、記録を一つに決めたときだけ読む。 */
export type CatalogQuery = Readonly<{
  id?: string
  /** この識別子のどれかの記録。ほかの記録が指す記録を、一度に読む。 */
  ids?: readonly string[]
  search?: string
  history: boolean
  offset: number
  limit: number
}>
