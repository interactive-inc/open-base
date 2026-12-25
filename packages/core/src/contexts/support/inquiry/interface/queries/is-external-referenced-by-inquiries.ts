import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

/** 相手の種類ごとの、問い合わせの相手と結び付け先の項目。束縛した値で渡すと索引が使われないので、文に直に書く。 */
const requester = {
  person: sql`'$.requester.person_id'`,
  organization: sql`'$.requester.organization_id'`,
  contact: sql`'$.requester.contact_id'`,
  counterparty: sql`'$.requester.counterparty_id'`,
} as const
const target = {
  person: sql`'$.target.person_id'`,
  organization: sql`'$.target.organization_id'`,
} as const

type Props = Readonly<{ type: keyof typeof requester; id: string }>

/** 社外の人物、組織、連絡先、取引先を、問い合わせの相手か結び付けのどれかの版が指しているか。 */
export class IsExternalReferencedByInquiries {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    const linked =
      props.type === "person" || props.type === "organization"
        ? sql` OR EXISTS (SELECT 1 FROM ${links}
          WHERE json_extract(${links.snapshotJson}, ${target[props.type]}) = ${props.id})`
        : sql``

    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${inquiries}
      WHERE json_extract(${inquiries.snapshotJson}, ${requester[props.type]}) = ${props.id})${linked}`,
    )
  }
}
