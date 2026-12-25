import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { ReadPersonAffiliations } from "@open-base/core/external/affiliation/interface/queries/read-person-affiliations"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  id: z.string(),
  refuses_calls: z.number().transform((value) => value === 1),
  refuses_email: z.number().transform((value) => value === 1),
})

/** 一度に読む人物の数。人物と所属の識別子の並びを、D1の一つの値の上限（2MB）に収める。 */
const PEOPLE_AT_ONCE = 5_000

type Props = Readonly<{
  people: readonly string[]
  /** 有効期間の終わった連絡先を除くための、会社の暦日。 */
  on: string
}>

/**
 * 電話か宣伝のメールを断った人物だけを返す。人物と、その人物の所属が持つ連絡先を手段ごとに見て、断られたものがあり、
 * 断られていない使えるものが一つも残っていないときに、断ったとみなす。宣伝のメールは、拒否より後の日に改めて同意を
 * 受けていれば、断られていないとみなす。取り消した連絡先は、使えるものには数えず、断られた記録だけを数える。アドレス、番号、
 * 断った理由は返さない。
 */
export class ReadPersonRefusals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const refusals: z.infer<typeof rowSchema>[] = []

    for (let start = 0; start < props.people.length; start += PEOPLE_AT_ONCE) {
      const people = props.people.slice(start, start + PEOPLE_AT_ONCE)
      const affiliations = await new ReadPersonAffiliations(this.c).execute({ people })

      const result = (
        await this.c.env.DB.batch([
          this.refused(people, affiliations, props.on),
          ...this.c.var.revisions.access.guards,
        ])
      )[0]

      refusals.push(...(result?.results ?? []).map((row) => rowSchema.parse(row)))
    }

    return refusals
  }

  private refused(
    people: readonly string[],
    affiliations: ReadonlyArray<Readonly<{ id: string; person_id: string }>>,
    on: string,
  ) {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH owned AS (
          SELECT person.value AS person_id, contact.record_id, contact.revision, contact.snapshot_json AS snapshot
          FROM json_each(${JSON.stringify(people)}) person
          CROSS JOIN ${contacts} contact
            ON json_extract(contact.snapshot_json, '$.owner.person_id') = person.value
          UNION ALL
          SELECT json_extract(affiliation.value, '$.person_id'), contact.record_id, contact.revision, contact.snapshot_json
          FROM json_each(${JSON.stringify(affiliations)}) affiliation
          CROSS JOIN ${contacts} contact
            ON json_extract(contact.snapshot_json, '$.owner.affiliation_id') = json_extract(affiliation.value, '$.id')
        ), channel AS (
          SELECT person_id, json_extract(snapshot, '$.channel.type') AS type,
            json_extract(snapshot, '$.status') = 'active'
              AND coalesce(json_extract(snapshot, '$.valid_until') > ${on}, 1) AS is_usable,
            coalesce(json_extract(snapshot, '$.call_refusal.on') IS NOT NULL
              OR json_extract(snapshot, '$.marketing_email.refusal.on')
                >= coalesce(json_extract(snapshot, '$.marketing_email.consent.on'), ''), 0) AS is_refused
          FROM owned
          WHERE revision = (SELECT max(latest.revision) FROM ${contacts} latest WHERE latest.record_id = owned.record_id)
        )
        SELECT person_id AS id,
          max(type = 'phone' AND is_refused) AND NOT max(type = 'phone' AND NOT is_refused AND is_usable) AS refuses_calls,
          max(type = 'email' AND is_refused) AND NOT max(type = 'email' AND NOT is_refused AND is_usable) AS refuses_email
        FROM channel GROUP BY person_id HAVING refuses_calls OR refuses_email`,
    )
  }
}
