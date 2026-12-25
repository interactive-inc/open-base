import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  id: z.string(),
  person_id: z.string(),
  is_current: z.number().transform((value) => value === 1),
})

type Props = Readonly<{
  people: readonly string[]
  /** 続いている所属かを決める、会社の暦日。 */
  on: string
}>

/**
 * 渡した人物の全ての所属の識別子と、その日に続いている所属か。終わったものと取り消したものも返す。終わった日が分からない所属は、
 * 続いていないとみなす。組織と役職は返さない。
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
          sql`SELECT affiliation.record_id AS id, person.value AS person_id,
              json_extract(affiliation.snapshot_json, '$.status') = 'active'
                AND coalesce(json_extract(affiliation.snapshot_json, '$.starts_on') <= ${props.on}, 1)
                AND coalesce(
                  json_extract(affiliation.snapshot_json, '$.ends_on') > ${props.on},
                  json_type(affiliation.snapshot_json, '$.ending') = 'null'
                ) AS is_current
            FROM json_each(${JSON.stringify(props.people)}) person
            CROSS JOIN ${affiliations} affiliation
              ON json_extract(affiliation.snapshot_json, '$.person_id') = person.value
            WHERE affiliation.revision = (
              SELECT max(latest.revision) FROM ${affiliations} latest WHERE latest.record_id = affiliation.record_id
            )`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
