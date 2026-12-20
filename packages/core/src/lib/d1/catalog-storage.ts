import type { SQL } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTableWithColumns } from "drizzle-orm/sqlite-core"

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
  /** 版の記録と同じバッチで流す監査の文。`action` を省くと版の保存（`<target>.record.saved`）として残す。 */
  audit: (
    target: string,
    id: string,
    revision: number,
    action?: string,
  ) => ReadonlyArray<D1PreparedStatement>
}>

export type CatalogQuery = Readonly<{
  id?: string
  search?: string
  history: boolean
  offset: number
  limit: number
}>

/** 版を追記する台帳の表。各業務の schema が同じ列を持つ表を定義し、ここへ渡す。 */
export type CatalogRevisionTable = SQLiteTableWithColumns<{
  name: string
  schema: undefined
  dialect: "sqlite"
  columns: Record<
    | "recordId"
    | "revision"
    | "actorAccountId"
    | "requestId"
    | "idempotencyKey"
    | "recordedAt"
    | "snapshotJson",
    SQLiteColumn
  >
}>

export type CatalogStorage = Readonly<{ table: CatalogRevisionTable; target: string }>

/** 一覧の検索語と表の別名 `current` から、業務ごとの絞り込みを作る。 */
export type CatalogPredicate = (search: string) => SQL
