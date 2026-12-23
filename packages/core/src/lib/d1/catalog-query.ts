/** 台帳の一覧の問い合わせ。履歴は、記録を一つに決めたときだけ読む。 */
export type CatalogQuery = Readonly<{
  id?: string
  search?: string
  history: boolean
  offset: number
  limit: number
}>
