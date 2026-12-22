import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

const paths = { person: "$.subject.person_id", organization: "$.subject.organization_id" } as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/** 社外の人物か組織を、株主名簿の記載との結び付けのどれかの版が指しているか。結び付けを外した後の版も含める。 */
export class IsPartyReferencedByShareholders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${links}
      WHERE json_extract(${links.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}
