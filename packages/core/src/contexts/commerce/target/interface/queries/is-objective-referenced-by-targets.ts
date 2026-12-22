import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetRevisions } from "@open-base/core/database/schema/commerce/target/targets"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  objectiveId: string
}>

/** 営業目標のどれかの版が目標を指しているか。 */
export class IsObjectiveReferencedByTargets {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${targetRevisions}
      WHERE json_extract(${targetRevisions.snapshotJson}, '$.objective.id') = ${props.objectiveId})`,
    )
  }
}
