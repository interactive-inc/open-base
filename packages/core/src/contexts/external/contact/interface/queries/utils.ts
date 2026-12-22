import { and, eq, sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"

/** 連絡先が記録されていて、持ち主が指定の人物か。持ち主は最初の版から変わらないので、最初の版を読む。 */
export function personOwnership(contactId: string, personId: string) {
  return and(
    eq(contacts.recordId, contactId),
    eq(contacts.revision, 1),
    sql`json_extract(${contacts.snapshotJson}, '$.owner.type') = 'person'`,
    sql`json_extract(${contacts.snapshotJson}, '$.owner.person_id') = ${personId}`,
  )
}

/** 連絡先を持つ相手。社外の人物か組織。組織には部署の連絡先も含める。 */
export type ContactSubject = Readonly<{ type: "person" | "organization"; id: string }>

/** 指す連絡先の識別子と版。 */
export type ContactVersion = Readonly<{ id: string; revision: number }>

/**
 * 連絡先が相手のもので、指す版が最新で、取り消されておらず、その日に有効か。持ち主は最初の版から変わらないので、
 * 最初の版で判断する。人物は人物の連絡先、組織は組織とその部署の連絡先に限り、所属の連絡先は含めない。
 */
export function usableContact(contact: ContactVersion, subject: ContactSubject, on: string): SQL {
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
