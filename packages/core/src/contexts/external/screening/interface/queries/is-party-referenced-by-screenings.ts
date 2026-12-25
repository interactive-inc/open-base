import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { screeningRevisions as screenings } from "@open-base/core/database/schema/external/screening"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ type: "organization" | "person"; id: string }>

/** 社外の組織か人物を、取引前の確認が相手として指しているか。相手は最初の版から変えないので、どの版で確かめても同じ。 */
export class IsPartyReferencedByScreenings {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${screenings}
        WHERE json_extract(${screenings.snapshotJson}, '$.subject.id') = ${props.id}
          AND json_extract(${screenings.snapshotJson}, '$.subject.type') = ${props.type})`,
    )
  }
}
