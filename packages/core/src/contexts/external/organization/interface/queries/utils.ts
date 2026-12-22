import { sql } from "drizzle-orm"
import {
  organizationHeads as heads,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization/organizations"

/** 組織の最新の版の法人番号を `corporate_number` として読む問い合わせ。 */
export const latestCorporateNumber = (id: string) =>
  sql`SELECT json_extract(${organizations.snapshotJson}, '$.corporate_number') AS corporate_number
    FROM ${organizations} JOIN ${heads}
      ON ${heads.recordId} = ${organizations.recordId} AND ${heads.revision} = ${organizations.revision}
    WHERE ${heads.recordId} = ${id}`
