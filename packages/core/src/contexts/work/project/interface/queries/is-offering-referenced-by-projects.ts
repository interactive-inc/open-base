import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/work/project/projects"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  offeringId: string
}>

/** 案件のどれかの版が、その商品・サービスを指しているか。 */
export class IsOfferingReferencedByProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${projectRevisions}
      WHERE json_extract(${projectRevisions.snapshotJson}, '$.offering_id') = ${props.offeringId})`,
    )
  }
}
