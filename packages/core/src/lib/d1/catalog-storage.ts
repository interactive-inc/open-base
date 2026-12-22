import type { SQL } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTableWithColumns } from "drizzle-orm/sqlite-core"

/** 版の読み書きに必要な主体、照合条件、開示記録と監査。 */
export type RevisionAccess = Readonly<{
  employeeId?: string
  today?: string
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

/**
 * 記録ごとに最新の版を一行で持つ表（`<名前>_heads`）。版の表の trigger が保ち、読み取りと検査は版の最大を求めずに
 * 記録の識別子と版で引く。作り方は `catalogHeadTable`、trigger の決まりは `.docs/decisions/014-catalog-heads.md`。
 */
export type CatalogHeadTable = SQLiteTableWithColumns<{
  name: string
  schema: undefined
  dialect: "sqlite"
  columns: Record<"recordId" | "revision", SQLiteColumn>
}>

/** 台帳の版の表と監査の対象。`head` を持つ台帳は最新の版をその表で引き、持たない台帳は版の最大を求める。 */
export type CatalogStorage = Readonly<{
  table: CatalogRevisionTable
  target: string
  head?: CatalogHeadTable
}>

/** 一覧の検索語と表の別名 `current` から、業務ごとの絞り込みを作る。 */
export type CatalogPredicate = (search: string) => SQL
