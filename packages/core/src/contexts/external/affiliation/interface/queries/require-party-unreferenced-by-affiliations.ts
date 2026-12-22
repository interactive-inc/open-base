import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const paths = {
  person: "$.person_id",
  organization: "$.organization_id",
  department: "$.department_id",
} as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/**
 * 社外の人物、組織、部署を消すときに、削除と同じバッチで所属の参照を検査する。所属のどの版も指していなければ通し、一つ
 * でも指していれば全体を取り消す。所属の人物、組織、部署は最初の版から変えない。
 */
export class RequirePartyUnreferencedByAffiliations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${affiliations}
      WHERE json_extract(${affiliations.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}
