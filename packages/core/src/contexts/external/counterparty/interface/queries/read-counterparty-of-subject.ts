import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ type: "organization" | "person"; id: string }>

/**
 * 社外の組織か人物を主体とする取引先の識別子。利用を止めた取引先も返し、無ければ null を返す。主体は最初の版から変えず、
 * 二つの取引先から指さないので、どの版を読んでも同じ取引先になる。名称と役割は返さない。
 */
export class ReadCounterpartyOfSubject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<string | null> {
    const result = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT record_id AS id FROM ${counterparties}
            WHERE json_extract(snapshot_json, '$.subject.id') = ${props.id}
              AND json_extract(snapshot_json, '$.subject.type') = ${props.type}
            LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.id ?? null
  }
}
