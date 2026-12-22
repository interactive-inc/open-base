import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  usableContact,
  type ContactSubject,
  type ContactVersion,
} from "@open-base/core/external/contact/interface/queries/utils"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 連絡先が相手の使える連絡先かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireSubjectContact` が
 * 保存と同じバッチで守る。手段と宛先は返さない。
 */
export class IsSubjectContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(contact: ContactVersion, subject: ContactSubject, on: string) {
    const result = (
      await this.c.env.DB.batch<{ ok: number }>([
        toD1Statement(this.c.env.DB, sql`SELECT ${usableContact(contact, subject, on)} AS ok`),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return result?.results[0]?.ok === 1
  }
}

/** 他の業務が相手の連絡先の版を指すときに、保存と同じバッチで、同じ条件を確かめる。 */
export class RequireSubjectContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(contact: ContactVersion, subject: ContactSubject, on: string) {
    return batchGuard(this.c.env.DB, usableContact(contact, subject, on))
  }
}
