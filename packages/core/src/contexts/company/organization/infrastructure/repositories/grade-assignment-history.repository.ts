import { splitPage } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

const revisionSchema = z.object({
  id: z.string(),
  revision: z.number().int().positive(),
  organizationRevision: z.number().int().positive(),
  state: z.enum(["active", "void"]),
  effectiveFrom: z.string().date(),
  effectiveTo: z.string().date().nullable(),
  employeeId: z.string(),
  employmentId: z.string(),
  gradeId: z.string(),
  commandId: z.string(),
  actorAccountId: z.string(),
  reason: z.string(),
  recordedAt: z.number().int().nonnegative(),
})

type Props = Readonly<{
  organizationId: string
  employeeId: string
  organizationRevision: number
  offset: number
  limit: number
}>

/** 指定会社版までの等級割当の全改訂を、判断根拠とともにページ単位で取得する。 */
export class GradeAssignmentHistoryRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(props: Props) {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`
        SELECT o.revision AS current_revision,
          (SELECT json_group_array(json(entry)) FROM (
            SELECT json_object(
              'id', resource_id, 'revision', revision,
              'organizationRevision', organization_revision, 'state', state,
              'effectiveFrom', effective_from, 'effectiveTo', effective_to,
              'employeeId', json_extract(attributes_json, '$.employeeId'),
              'employmentId', json_extract(attributes_json, '$.employmentId'),
              'gradeId', json_extract(attributes_json, '$.gradeId'),
              'commandId', command_id, 'actorAccountId', actor_account_id,
              'reason', reason, 'recordedAt', recorded_at
            ) AS entry
            FROM company_resource_revisions
            WHERE organization_id = ${props.organizationId} AND resource_type = 'grade-assignment'
              AND json_extract(attributes_json, '$.employeeId') = ${props.employeeId}
              AND organization_revision <= ${props.organizationRevision}
            ORDER BY organization_revision, resource_id, revision
            LIMIT ${props.limit + 1} OFFSET ${props.offset}
          )) AS history_json
        FROM company_organizations o WHERE o.id = ${props.organizationId}
      `,
      ).first<{ current_revision: number; history_json: string }>()

      if (row === null || props.organizationRevision > row.current_revision) {
        return new CompanySnapshotRevisionError()
      }

      const parsed = z.array(revisionSchema).safeParse(JSON.parse(row.history_json))

      if (!parsed.success) {
        return parsed.error
      }

      for (const revision of parsed.data) {
        const resource = ResourceRevisionValue.create({
          organizationId: props.organizationId,
          type: "grade-assignment",
          id: revision.id,
          revision: revision.revision,
          state: revision.state,
          effectiveFrom: CalendarDateValue.restore(revision.effectiveFrom),
          effectiveTo:
            revision.effectiveTo === null ? null : CalendarDateValue.restore(revision.effectiveTo),
          attributes: {
            employeeId: revision.employeeId,
            employmentId: revision.employmentId,
            gradeId: revision.gradeId,
          },
        })

        if (resource instanceof Error) {
          return resource
        }
      }

      const page = splitPage(parsed.data, props.limit)

      return {
        organizationId: props.organizationId,
        organizationRevision: props.organizationRevision,
        employeeId: props.employeeId,
        revisions: page.items,
        nextOffset: page.nextAfter !== null ? props.offset + props.limit : null,
      }
    } catch (cause) {
      return new Error("Grade assignment history is unavailable", { cause })
    }
  }
}
