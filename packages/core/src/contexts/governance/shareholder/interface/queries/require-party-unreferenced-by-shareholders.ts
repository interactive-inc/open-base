import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const paths = { person: "$.subject.person_id", organization: "$.subject.organization_id" } as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/**
 * 社外の人物か組織を消すときに、削除と同じバッチで株主名簿の記載との結び付けの参照を検査する。結び付けのどの版も指して
 * いなければ通し、結び付けを外した後の版も含めて一つでも指していれば全体を取り消す。
 */
export class RequirePartyUnreferencedByShareholders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${links}
      WHERE json_extract(${links.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}
