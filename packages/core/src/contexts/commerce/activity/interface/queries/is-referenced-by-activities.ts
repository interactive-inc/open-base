import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { activityReferences as references } from "@open-base/core/database/schema/commerce/activity"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  type: "person" | "organization" | "lead" | "opportunity" | "campaign"
  id: string
}>

/** 社外の人物、組織、リード、商談、キャンペーンを、どれかの活動が指しているか。 */
export class IsReferencedByActivities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${references}
      WHERE ${references.type} = ${props.type} AND ${references.recordId} = ${props.id})`,
    )
  }
}
