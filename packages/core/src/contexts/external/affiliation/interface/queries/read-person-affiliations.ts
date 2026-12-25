import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ id: z.string(), person_id: z.string() })

type Props = Readonly<{ people: readonly string[] }>

/**
 * 渡した人物の、終わったものも含む全ての所属の識別子。人物は最初の版から変わらないので、最初の版を読む。組織と役職は
 * 返さない。
 */
export class ReadPersonAffiliations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT affiliation.record_id AS id, person.value AS person_id
            FROM json_each(${JSON.stringify(props.people)}) person
            CROSS JOIN ${affiliations} affiliation
              ON json_extract(affiliation.snapshot_json, '$.person_id') = person.value
            WHERE affiliation.revision = 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
