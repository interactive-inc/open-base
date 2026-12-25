import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ contacts: readonly Readonly<{ id: string; revision: number }>[] }>

/** 渡した連絡先の版が全て記録されているか。件数によらず一度に確かめ、持ち主も手段も宛先も返さない。 */
export class AreKnownContacts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.contacts)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${contacts}
        WHERE ${contacts.recordId} = json_extract(wanted.value, '$.id')
          AND ${contacts.revision} = json_extract(wanted.value, '$.revision')))`,
    )
  }
}
