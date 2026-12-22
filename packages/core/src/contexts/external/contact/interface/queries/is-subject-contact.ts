import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  usableContact,
  type ContactSubject,
  type ContactVersion,
} from "@open-base/core/external/contact/interface/queries/utils"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  contact: ContactVersion
  subject: ContactSubject
  on: string
}>

/**
 * 連絡先が相手の使える連絡先かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireSubjectContact` が
 * 保存と同じバッチで守る。手段と宛先は返さない。
 */
export class IsSubjectContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch<{ ok: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT ${usableContact(props.contact, props.subject, props.on)} AS ok`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.ok === 1
  }
}
