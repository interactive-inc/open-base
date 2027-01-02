import { sql, type SQL } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/delivery/project"

type Props = Readonly<{ employeeId: string | null }>

/**
 * 最新の版で責任者と担当者に限定された案件のうち、本人に見せられない識別子。
 * 一覧の件数や続きを決める前に除く。本人の在籍か読み取りの権限が分からなければ、限定した案件を全て除く。
 */
export class HiddenProjectIdsSql {
  execute(props: Props): SQL {
    return sql`SELECT limited.record_id AS id FROM ${projectRevisions} limited
      WHERE json_extract(limited.snapshot_json, '$.member_employee_ids') IS NOT NULL
        AND limited.revision = (SELECT max(head.revision) FROM ${projectRevisions} head
          WHERE head.record_id = limited.record_id)
        AND (${props.employeeId} IS NULL OR (
          limited.owner_employee_id IS NOT ${props.employeeId}
          AND NOT EXISTS (SELECT 1 FROM json_each(limited.snapshot_json, '$.member_employee_ids') member
            WHERE member.value = ${props.employeeId})))`
  }
}
