import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  personHeads as heads,
  personRevisions as people,
} from "@open-base/core/database/schema/external/person"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ id: z.string(), status: z.enum(["active", "inactive"]) })

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した人物の、今の利用状態。記録の無い人物は返さない。件数によらず一度に読み、氏名は返さない。 */
export class ReadPersonStatuses {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT person.record_id AS id, json_extract(person.snapshot_json, '$.status') AS status
            FROM json_each(${JSON.stringify(props.ids)}) wanted
            JOIN ${heads} head ON head.record_id = wanted.value
            JOIN ${people} person ON person.record_id = head.record_id AND person.revision = head.revision`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
