import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  regulationRevisions as versions,
  regulationEvents as events,
} from "@open-base/core/database/schema/regulation/regulation"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { groupBy, lastDayOfMonth } from "@open-base/core/lib/utils"

type Props = Readonly<{ from: string; to: string; agreementId?: string }>

const rowSchema = z.strictObject({
  regulation_id: z.string(),
  revision: z.number().int().positive(),
  version: z.number().int().positive(),
  title: z.string(),
  effective_from: z.iso.date(),
  effective_until: z.iso.date(),
  limits: z.string().transform((encoded) =>
    z
      .array(
        z.strictObject({
          key: z.string(),
          label: z.string(),
          value: z.number(),
          unit: z.enum(["minutes", "hours", "days", "times"]),
        }),
      )
      .parse(JSON.parse(encoded)),
  ),
  event_id: z.string().nullable(),
  kind: z.enum(["notified", "filed"]).nullable(),
  occurred_on: z.iso.date().nullable(),
  targets: z
    .string()
    .nullable()
    .transform((encoded) => new Set(encoded ? z.array(z.string()).parse(JSON.parse(encoded)) : [])),
})

/** 施行期間の重なる確定版から勤務日ごとに候補を選ぶ。周知先は本人との照合だけに使う。 */
export class ReadOvertimeAgreementCoverage {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT v.record_id AS regulation_id,v.revision,
     json_extract(v.snapshot_json,'$.version') AS version,
     json_extract(v.snapshot_json,'$.title') AS title,
     json_extract(v.snapshot_json,'$.effective_from') AS effective_from,
     json_extract(v.snapshot_json,'$.effective_until') AS effective_until,
     json_extract(v.snapshot_json,'$.limits') AS limits,
     e.id AS event_id,e.kind,e.occurred_on,e.target_employee_ids_json AS targets
    FROM ${versions} v LEFT JOIN ${events} e
      ON e.regulation_id=v.record_id AND e.revision=v.revision AND e.kind IN ('notified','filed')
      AND NOT EXISTS(SELECT 1 FROM ${events} r WHERE r.retracts_id=e.id)
    WHERE json_extract(v.snapshot_json,'$.status')='established'
      AND json_extract(v.snapshot_json,'$.kind')='overtime_agreement'
      AND json_extract(v.snapshot_json,'$.effective_from')<=${lastDayOfMonth(props.to)}
      AND json_extract(v.snapshot_json,'$.effective_until')>=${props.from + "-01"}
      ${props.agreementId ? sql`AND v.record_id=${props.agreementId}` : sql``}
    ORDER BY v.record_id,effective_from DESC,v.revision DESC,e.occurred_on,e.id`,
    )
  }

  read(results: unknown) {
    const agreements = groupBy(z.array(rowSchema).parse(results), (row) => row.regulation_id)

    return (employeeId: string, day: string) => {
      const candidates = []

      for (const versions of agreements.values()) {
        const selected = versions.find((v) => v.effective_from <= day && v.effective_until >= day)

        if (!selected) {
          continue
        }

        const active = versions.filter(
          (v) => v.revision === selected.revision && v.occurred_on && v.occurred_on <= day,
        )

        const filing = active.find((e) => e.kind === "filed")
        const notice = active.find((e) => e.kind === "notified" && e.targets.has(employeeId))
        const missing = []

        if (!filing) {
          missing.push("filing")
        }

        if (!notice) {
          missing.push("employee_notice")
        }

        if (!selected.limits.length) {
          missing.push("limits")
        }

        candidates.push({
          regulation_id: selected.regulation_id,
          title: selected.title,
          revision: selected.revision,
          version: selected.version,
          effective_from: selected.effective_from,
          effective_until: selected.effective_until,
          limits: selected.limits,
          filing_id: filing?.event_id ?? null,
          notice_id: notice?.event_id ?? null,
          missing,
        })
      }

      const next =
        candidates.length === 0
          ? "check_effective_dates"
          : candidates.length > 1
            ? "select_workplace_agreement"
            : candidates[0]?.missing.length
              ? "check_missing_records"
              : null

      return { business_date: day, status: next ? "review" : "matched", next, candidates }
    }
  }
}
