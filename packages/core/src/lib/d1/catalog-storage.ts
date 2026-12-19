export type CatalogStorageContext = Readonly<{
  db: D1Database
  guards: ReadonlyArray<D1PreparedStatement>
  accountId: string
  requestId: string
  now: Date
  disclose: (
    target: string,
    records: ReadonlyArray<{ id: string; revision: number }>,
  ) => Promise<void>
  audit: (target: string, id: string, revision: number) => ReadonlyArray<D1PreparedStatement>
}>

export type CatalogQuery = Readonly<{
  id?: string
  search?: string
  history: boolean
  offset: number
  limit: number
}>
