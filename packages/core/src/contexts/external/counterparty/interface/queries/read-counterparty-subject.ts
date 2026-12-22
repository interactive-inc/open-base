import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  CustomerChangeValue,
  type CounterpartySubject,
} from "@open-base/core/external/counterparty/domain/values/customer-change.value"

type Props = Readonly<{
  id: string
}>

/**
 * 取引先の主体（社外の組織か人物）を読む。主体は最初の版から変わらないので、最新の版で読んでも保存までに変わらない。
 * 取引先が記録されていなければ null。名称と役割は返さない。
 */
export class ReadCounterpartySubject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<CounterpartySubject | null> {
    const result = (
      await this.c.env.DB.batch<{ subject: string | null }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT json_extract(snapshot_json, '$.subject') AS subject FROM ${counterparties}
        WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const subject = result?.results[0]?.subject

    return subject ? CustomerChangeValue.counterpartySubjectSchema.parse(JSON.parse(subject)) : null
  }
}
