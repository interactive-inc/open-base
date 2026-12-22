import { UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  regulationEvents as events,
  regulationRevisions as regulations,
} from "@open-base/core/database/schema/governance/regulation/regulations"
import { regulationSnapshotSchema } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationKind } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import { SelectEffectiveRegulationsService } from "@open-base/core/governance/regulation/domain/services/select-effective-regulations.service"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const selectEffectiveRegulationsService = new SelectEffectiveRegulationsService()

/** 一度に読む確定の版の上限。超えるときは種類で絞らせる。 */
const MAX_VERSIONS = 1000

type Props = Readonly<{ on: string; kind?: RegulationKind }>

/**
 * ある日に有効で、その日までに周知を記録した規程と協定の版を返す。他のcontextが協定の上限の値を読むときに使い、
 * 結果の規程の識別子、版、通し番号を自分の記録に残す。周知の記録の無い版は `withheld` に分け、施行済みとして
 * 渡さない。版が多すぎて読み切れなければ `regulation_versions_too_many` を返す。
 */
export class ReadEffectiveRegulations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const kind = props.kind ?? null

    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT version.revision AS revision, version.snapshot_json AS snapshot_json,
        (SELECT min(notice.${sql.identifier(events.occurredOn.name)}) FROM ${events} notice
          WHERE notice.${sql.identifier(events.regulationId.name)} = version.record_id
            AND notice.${sql.identifier(events.revision.name)} = version.revision
            AND notice.${sql.identifier(events.kind.name)} = 'notified'
            AND notice.${sql.identifier(events.occurredOn.name)} <= ${props.on}
            AND NOT EXISTS (SELECT 1 FROM ${events} retraction
              WHERE retraction.${sql.identifier(events.retractsId.name)} = notice.${sql.identifier(events.id.name)})
        ) AS notified_on
      FROM ${regulations} version
      WHERE json_extract(version.snapshot_json, '$.status') = 'established'
        AND json_extract(version.snapshot_json, '$.effective_from') <= ${props.on}
        AND (json_type(version.snapshot_json, '$.effective_until') = 'null'
          OR json_extract(version.snapshot_json, '$.effective_until') >= ${props.on})
        AND (${kind} IS NULL OR json_extract(version.snapshot_json, '$.kind') = ${kind})
      ORDER BY version.record_id, version.revision
      LIMIT ${MAX_VERSIONS + 1}`,
    )

    const result = (
      await this.c.env.DB.batch<{
        revision: number
        snapshot_json: string
        notified_on: string | null
      }>([statement])
    )[0]

    const rows = result?.results ?? []

    if (rows.length > MAX_VERSIONS) {
      return new UnprocessableError("regulation_versions_too_many")
    }

    return selectEffectiveRegulationsService.selectEffectiveRegulations(
      rows.map((row) => ({
        revision: row.revision,
        snapshot: regulationSnapshotSchema.parse(JSON.parse(row.snapshot_json)),
        notified_on: row.notified_on,
      })),
      props.on,
    )
  }
}
