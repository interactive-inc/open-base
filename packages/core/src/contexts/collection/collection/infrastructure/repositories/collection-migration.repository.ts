import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { AppMigrationValue } from "@open-base/core/collection/collection/domain/values/app-migration.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"
import { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"
import {
  collectionEmployeeLinks,
  collectionMigrationRows,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"

type Props = {
  scope: string[]
  sequence: number
  version: number
  previous: AppDefinitionValue
  definition: AppDefinitionValue
  plan: AppMigrationValue
  canReferenceEmployees: (ids: readonly string[]) => Promise<boolean>
}
type Stored = {
  collection_id: string
  record_id: string
  revision: number
  state: "active" | "closed" | "void"
  owner_id: string | null
  values_json: string
}

export class CollectionMigrationRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async statements(props: Props) {
    const db = this.c.env.DB
    const organizationId = props.scope[0]
    const appId = props.scope[1]
    const predicate = sql`organization_id=${organizationId} AND app_id=${appId}`

    const applied = new Set<string>()

    let count = 0
    const encoder = new TextEncoder()

    const statements = [
      toD1Statement(db, sql`DELETE FROM ${collectionRecordLinks} WHERE ${predicate}`),
      toD1Statement(db, sql`DELETE FROM ${collectionEmployeeLinks} WHERE ${predicate}`),
      toD1Statement(db, sql`DELETE FROM ${collectionValues} WHERE ${predicate}`),
    ]

    // 全件の競合検査と確定は一つの batch。束縛する JSON は小さく分割する。
    const chunks: string[] = []

    let chunk: string[] = [],
      size = 0

    const employees = new Set<string>()

    for await (const page of this.pages(predicate)) {
      const records = props.plan.convert(props.previous, props.definition, page.records, {
        applied,
        last: page.last,
      })

      if (!records) {
        return null
      }

      for (const record of records) {
        count++

        const collection = props.definition.findCollection(record.collectionId)

        if (!collection) {
          return null
        }

        if (record.state === "active") {
          for (const id of record.employeeIdsIn(collection)) {
            employees.add(id)
          }
        }

        const item = JSON.stringify({
          snapshot: { version: props.version, row: this.toRow(record) },
          ...record.indexIn(collection),
        })

        const bytes = encoder.encode(item).byteLength

        if (size + bytes + chunk.length + 2 > 250000 && chunk.length) {
          chunks.push("[" + chunk.join(",") + "]")
          chunk = []
          size = 0
        }

        chunk.push(item)
        size += bytes
      }
    }

    if (employees.size && !(await props.canReferenceEmployees([...employees]))) {
      return null
    }

    if (chunk.length) {
      chunks.push("[" + chunk.join(",") + "]")
    }

    for (const json of chunks) {
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionMigrationRows}
 SELECT ${organizationId},${appId},${props.sequence},value->>'$.snapshot.row.collectionId',value->>'$.snapshot.row.recordId',value->'$.snapshot' FROM json_each(${json})`,
        ),
        toD1Statement(
          db,
          sql`UPDATE ${collectionRecords} AS r SET revision=revision+1,version=${props.version},sequence=${props.sequence},values_json=x.value->'$.snapshot.row.values',owner_id=x.value->>'$.snapshot.row.owner'
 FROM json_each(${json}) x WHERE r.organization_id=${organizationId} AND r.app_id=${appId} AND r.collection_id=x.value->>'$.snapshot.row.collectionId' AND r.record_id=x.value->>'$.snapshot.row.recordId'`,
        ),
      )
    }

    for (const json of chunks) {
      const base = sql`SELECT ${organizationId},${appId},x.value->>'$.snapshot.row.collectionId',x.value->>'$.snapshot.row.recordId',${props.version},v.value->>0,v.value->>1,v.value->>2`

      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionValues} ${base},v.value->>3 FROM json_each(${json}) x,json_each(x.value,'$.values') v`,
        ),
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionRecordLinks} ${base},v.value->>3 FROM json_each(${json}) x,json_each(x.value,'$.links') v`,
        ),
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionEmployeeLinks} ${base} FROM json_each(${json}) x,json_each(x.value,'$.employees') v`,
        ),
      )
    }

    statements.push(
      toD1Statement(
        db,
        sql`SELECT CASE WHEN
 (SELECT count(*) FROM ${collectionRecords} WHERE ${predicate} AND sequence=${props.sequence})=${count}
 THEN 1 ELSE json_extract('{}','migration_count_mismatch') END`,
      ),
    )

    return statements
  }

  /** 主キー順で入力を分ける。途中の更新は公開時にアプリの更新番号で検出する。 */
  private async *pages(predicate: SQL) {
    const pageSize = 100
    let after: SQL = sql``

    for (;;) {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT collection_id,record_id,revision,state,owner_id,values_json
        FROM ${collectionRecords} WHERE ${predicate} ${after}
        ORDER BY collection_id,record_id LIMIT ${pageSize}`,
      ).all<Stored>()

      if (!rows.success) {
        throw new Error("migration_read_failed")
      }

      const records = rows.results.map(
        (row) =>
          new RecordEntity({
            collectionId: row.collection_id,
            recordId: row.record_id,
            revision: row.revision,
            state: row.state,
            owner: row.owner_id,
            values: RecordValuesValue.restore(row.values_json),
          }),
      )

      yield { records, last: records.length < pageSize }

      const last = rows.results.at(-1)

      if (!last || rows.results.length < pageSize) {
        return
      }

      after = sql`AND (collection_id,record_id)>(${last.collection_id},${last.record_id})`
    }
  }

  /** 移した記録の履歴の形。項目の順番も保存した履歴に合わせる。 */
  private toRow(record: RecordEntity) {
    return {
      collectionId: record.collectionId,
      recordId: record.recordId,
      revision: record.revision,
      state: record.state,
      owner: record.owner,
      values: record.values.fields,
    }
  }
}
