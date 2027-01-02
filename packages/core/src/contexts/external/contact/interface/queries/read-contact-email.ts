import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

/** 送信前に宛先の版、持ち主、有効期間と、持ち主を問わない拒否・不達を確かめる。 */
export class ReadContactEmail {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  candidate(id: string, revision: number, personId: string, affiliations: SQL, today: string) {
    return sql`SELECT lower(json_extract(c.snapshot_json,'$.channel.address')) AS address,
        json_extract(c.snapshot_json,'$.marketing_email.consent.on') AS consent
      FROM ${contacts} c
      WHERE c.record_id=${id} AND c.revision=${revision}
        AND c.revision=(SELECT max(revision) FROM ${contacts} WHERE record_id=c.record_id)
        AND ${ContactRepository.usableOn(sql`c.snapshot_json`, today)}
        AND (json_extract(c.snapshot_json,'$.owner.person_id')=${personId}
          OR json_extract(c.snapshot_json,'$.owner.affiliation_id') IN (${affiliations}))
        AND NOT EXISTS (SELECT 1 FROM ${contacts} old
          WHERE old.record_id=c.record_id
            AND json_extract(old.snapshot_json,'$.marketing_email.consent.on')=json_extract(c.snapshot_json,'$.marketing_email.consent.on')
            AND lower(json_extract(old.snapshot_json,'$.channel.address')) IS NOT lower(json_extract(c.snapshot_json,'$.channel.address')))`
  }

  check(candidate: SQL) {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH target AS (${candidate})
      SELECT target.consent, EXISTS (
          SELECT 1 FROM ${contacts} c
          WHERE lower(json_extract(c.snapshot_json,'$.channel.address'))=target.address
            AND (json_extract(c.snapshot_json,'$.marketing_email.refusal.on')>=target.consent
              OR (json_extract(c.snapshot_json,'$.status')='active'
                AND json_extract(c.snapshot_json,'$.undeliverable_on') IS NOT NULL
                AND c.revision=(SELECT max(revision) FROM ${contacts} WHERE record_id=c.record_id)))
        ) AS blocked FROM target WHERE target.address IS NOT NULL`,
    )
  }
}
