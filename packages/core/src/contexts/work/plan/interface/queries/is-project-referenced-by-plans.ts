import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  planPhaseRevisions,
  planReportRevisions,
} from "@open-base/core/database/schema/work/plan/plans"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  projectId: string
}>

/**
 * 工程か作業報告のどれかの版が案件を指しているか。工程と作業報告は案件を変えないので、残る記録はどれも案件を指したまま
 * になる。
 */
export class IsProjectReferencedByPlans {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${planPhaseRevisions}
      WHERE json_extract(${planPhaseRevisions.snapshotJson}, '$.project_id') = ${props.projectId})
    OR EXISTS (SELECT 1 FROM ${planReportRevisions}
      WHERE json_extract(${planReportRevisions.snapshotJson}, '$.project_id') = ${props.projectId})`,
    )
  }
}
