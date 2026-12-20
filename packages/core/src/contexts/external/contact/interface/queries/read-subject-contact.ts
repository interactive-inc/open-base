import { sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 連絡先を持つ相手。社外の人物か組織。組織には部署の連絡先も含める。 */
export type ContactSubject = Readonly<{ type: "person" | "organization"; id: string }>

/** 指す連絡先の識別子と版。 */
export type ContactVersion = Readonly<{ id: string; revision: number }>

/**
 * 連絡先が相手のもので、指す版が最新で、取り消されておらず、その日に有効か。持ち主は最初の版から変わらないので、
 * 最初の版で判断する。人物は人物の連絡先、組織は組織とその部署の連絡先に限り、所属の連絡先は含めない。
 */
function usable(contact: ContactVersion, subject: ContactSubject, on: string): SQL {
  const owner =
    subject.type === "person"
      ? sql`json_extract(first.snapshot_json, '$.owner.type') = 'person'
          AND json_extract(first.snapshot_json, '$.owner.person_id') = ${subject.id}`
      : sql`json_extract(first.snapshot_json, '$.owner.type') IN ('organization', 'department')
          AND json_extract(first.snapshot_json, '$.owner.organization_id') = ${subject.id}`
  return sql`EXISTS (
    SELECT 1 FROM ${contacts} first
    JOIN ${contacts} latest ON latest.record_id = first.record_id
    WHERE first.record_id = ${contact.id} AND first.revision = 1 AND ${owner}
      AND latest.revision = (SELECT max(revision) FROM ${contacts} WHERE record_id = ${contact.id})
      AND latest.revision = ${contact.revision}
      AND json_extract(latest.snapshot_json, '$.status') = 'active'
      AND coalesce(json_extract(latest.snapshot_json, '$.valid_from'), ${on}) <= ${on}
      AND coalesce(json_extract(latest.snapshot_json, '$.valid_until'), '9999-12-31') > ${on}
  )`
}

/**
 * 連絡先が相手の使える連絡先かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireSubjectContact` が
 * 保存と同じバッチで守る。手段と宛先は返さない。
 */
export async function isSubjectContact(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  contact: ContactVersion,
  subject: ContactSubject,
  on: string,
) {
  const [result] = await c.db.batch<{ ok: number }>([
    toD1Statement(c.db, sql`SELECT ${usable(contact, subject, on)} AS ok`),
    ...c.guards,
  ])
  return result?.results[0]?.ok === 1
}

/** 他の業務が相手の連絡先の版を指すときに、保存と同じバッチで、同じ条件を確かめる。 */
export function requireSubjectContact(
  db: D1Database,
  contact: ContactVersion,
  subject: ContactSubject,
  on: string,
) {
  return batchGuard(db, usable(contact, subject, on))
}
