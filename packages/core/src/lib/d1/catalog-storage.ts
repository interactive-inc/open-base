import type { SQL } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTableWithColumns } from "drizzle-orm/sqlite-core"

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

/**
 * 台帳の版の表と監査の対象。`target` が null の台帳は、保存、閲覧、削除を監査に残さない。訂正すれば済む業務の記録に使う
 * （`.docs/decisions/015-work-records-leave-no-log.md`）。`head` を持つ台帳は最新の版をその表で引き、持たない台帳は版の最大を求める。
 */
export type CatalogStorage = Readonly<{
  table: CatalogRevisionTable
  target: string | null
  head?: CatalogHeadTable
}>

/** 一覧の検索語と表の別名 `current` から、業務ごとの絞り込みを作る。 */
export type CatalogPredicate = (search: string) => SQL
