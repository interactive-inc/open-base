import { sql } from "drizzle-orm"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  objectiveIndicatorRevisions as indicators,
  objectiveMeasurementRevisions as measurements,
} from "@open-base/core/database/schema/goal/objective"
import { IndicatorSummaryValue } from "@open-base/core/goal/objective/domain/values/indicator-summary.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

type Props = Readonly<{
  indicatorId: string
  from?: string | undefined
  to?: string | undefined
  viewer: ObjectiveViewer
}>

const rowSchema = z.strictObject({
  indicator_revision: z.number().int().positive(),
  unit: z.string(),
  scale: z.number().int().min(0).max(6),
  target: z.string(),
  value: z.string(),
})

export class ReadIndicatorSummary {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const visible = new ObjectiveRepository(this.c).visibleTo(
      sql`json_extract(i.snapshot_json,'$.objective_id')`,
      props.viewer,
    )

    const rows = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`
       SELECT i.revision AS indicator_revision, json_extract(i.snapshot_json,'$.unit') AS unit,
         json_extract(i.snapshot_json,'$.scale') AS scale,json_extract(i.snapshot_json,'$.target') AS target,
         json_extract(m.snapshot_json,'$.value') AS value
       FROM ${measurements} m
       JOIN ${indicators} i ON i.record_id=json_extract(m.snapshot_json,'$.indicator_id')
         AND i.revision=json_extract(m.snapshot_json,'$.indicator_revision')
         AND json_extract(i.snapshot_json,'$.objective_id')=json_extract(m.snapshot_json,'$.objective_id')
       WHERE json_extract(m.snapshot_json,'$.indicator_id')=${props.indicatorId}
         AND m.revision=(SELECT max(head.revision) FROM ${measurements} head WHERE head.record_id=m.record_id)
         AND json_extract(m.snapshot_json,'$.status')='recorded'
         AND ${visible}
         ${props.from ? sql`AND json_extract(m.snapshot_json,'$.measured_on') >= ${props.from}` : sql``}
         ${props.to ? sql`AND json_extract(m.snapshot_json,'$.measured_on') <= ${props.to}` : sql``}
         ORDER BY i.revision`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const groups = new Map<
      number,
      { unit: string; scale: number; target: string; values: string[] }
    >()

    for (const entry of rows?.results ?? []) {
      const row = rowSchema.parse(entry)

      const group = groups.get(row.indicator_revision) ?? {
        unit: row.unit,
        scale: row.scale,
        target: row.target,
        values: [],
      }

      group.values.push(row.value)
      groups.set(row.indicator_revision, group)
    }

    return Array.from(groups, (pair) => {
      const summary = new IndicatorSummaryValue(pair[1])

      return {
        indicator_id: props.indicatorId,
        indicator_revision: pair[0],
        unit: pair[1].unit,
        scale: pair[1].scale,
        target: pair[1].target,
        count: summary.count,
        sum: summary.sum,
        average: summary.average,
        sum_to_target_percent: summary.sum_to_target_percent,
        average_to_target_percent: summary.average_to_target_percent,
      }
    })
  }
}
