import type { Context } from "@open-base/core/lib/database/execution-context"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  /** 指す連絡先の識別子と版。 */
  contact: Readonly<{ id: string; revision: number }>
  /** 連絡先を持つ相手。社外の人物か組織。組織には部署の連絡先も含める。 */
  subject: Readonly<{ type: "person" | "organization"; id: string }>
  on: string
}>

/**
 * 連絡先が相手のもので、指す版が最新で、取り消されておらず、その日に有効かを読む。持ち主は最初の版から変わらないので、
 * 最初の版で判断する。人物は人物の連絡先、組織は組織とその部署の連絡先に限り、所属の連絡先は含めない。手段と宛先は
 * 返さない。
 */
export class IsSubjectContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const owner =
      props.subject.type === "person"
        ? sql`json_extract(first.snapshot_json, '$.owner.type') = 'person'
          AND json_extract(first.snapshot_json, '$.owner.person_id') = ${props.subject.id}`
        : sql`json_extract(first.snapshot_json, '$.owner.type') IN ('organization', 'department')
          AND json_extract(first.snapshot_json, '$.owner.organization_id') = ${props.subject.id}`

    const result = (
      await this.c.env.DB.batch<{ ok: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (
    SELECT 1 FROM ${contacts} first
    JOIN ${contacts} latest ON latest.record_id = first.record_id
    WHERE first.record_id = ${props.contact.id} AND first.revision = 1 AND ${owner}
      AND latest.revision = (SELECT max(revision) FROM ${contacts} WHERE record_id = ${props.contact.id})
      AND latest.revision = ${props.contact.revision}
      AND json_extract(latest.snapshot_json, '$.status') = 'active'
      AND coalesce(json_extract(latest.snapshot_json, '$.valid_from'), ${props.on}) <= ${props.on}
      AND coalesce(json_extract(latest.snapshot_json, '$.valid_until'), '9999-12-31') > ${props.on}
  ) AS ok`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.ok === 1
  }
}
