import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  leadHeads as heads,
  leadRevisions as leads,
} from "@open-base/core/database/schema/marketing/lead"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

/** 指す相手の種類ごとの項目。束縛した値で渡すと索引が使われないので、文に直に書く。 */
const reference = {
  organization: sql`'$.organization_id'`,
  person: sql`'$.person_id'`,
} as const

type Props = Readonly<{ type: keyof typeof reference; id: string }>

/**
 * 社外の組織か人物を、どれかのリードの最新の版が指しているか。指し直すか外したリードの前の版は数えない。断られた記録を持つ
 * リードは消せないので、前の版も数えると、誤って指した相手をずっと消せなくなる。
 */
export class IsPartyReferencedByLeads {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${leads}
      WHERE json_extract(${leads.snapshotJson}, ${reference[props.type]}) = ${props.id}
        AND ${isLatestCatalogRevision({ table: leads, head: heads }, leads)})`,
    )
  }
}
