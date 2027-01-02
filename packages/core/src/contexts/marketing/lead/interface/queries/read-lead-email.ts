import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  leadHeads as heads,
  leadRevisions as leads,
} from "@open-base/core/database/schema/marketing/lead"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 指定版の本人の同意だけを採用し、同じ宛先の他のリードの拒否と不達も照合する。 */
export class ReadLeadEmail {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  candidate(id: string, revision: number) {
    return sql`SELECT lower(json_extract(l.snapshot_json,'$.email')) AS address,
        json_extract(l.snapshot_json,'$.marketing_email.consent.on') AS consent
      FROM ${leads} l JOIN ${heads} h ON h.record_id=l.record_id AND h.revision=l.revision
      WHERE l.record_id=${id} AND l.revision=${revision}
        AND json_extract(l.snapshot_json,'$.status') IN ('new','working','nurturing')
        AND NOT EXISTS (SELECT 1 FROM ${leads} old
          WHERE old.record_id=l.record_id
            AND json_extract(old.snapshot_json,'$.marketing_email.consent.on')=json_extract(l.snapshot_json,'$.marketing_email.consent.on')
            AND lower(json_extract(old.snapshot_json,'$.email')) IS NOT lower(json_extract(l.snapshot_json,'$.email')))`
  }

  check(candidate: SQL) {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH target AS (${candidate})
      SELECT target.consent, EXISTS (
          SELECT 1 FROM ${leads} l LEFT JOIN ${heads} h ON h.record_id=l.record_id AND h.revision=l.revision
          WHERE lower(json_extract(l.snapshot_json,'$.email'))=target.address
            AND (json_extract(l.snapshot_json,'$.marketing_email.refusal.on')>=target.consent
              OR (h.record_id IS NOT NULL AND json_extract(l.snapshot_json,'$.email_undeliverable_on') IS NOT NULL))
        ) AS blocked FROM target WHERE target.address IS NOT NULL`,
    )
  }
}
