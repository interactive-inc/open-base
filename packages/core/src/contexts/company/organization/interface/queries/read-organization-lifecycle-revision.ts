import type { Context } from "@open-base/core/lib/database/execution-context"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

/** 組織と所属・責務の期間台帳の現在の版を返す。台帳が未作成の会社は null を返す。人事変更が確認した版と照合する。 */
export class ReadOrganizationLifecycleRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(): Promise<number | null | Error> {
    try {
      const revision = await toD1Statement(
        this.c.env.DB,
        sql`SELECT revision FROM ${organizationLifecycleState} WHERE id = 1`,
      ).first<number>("revision")

      if (revision === null) {
        return null
      }

      return Number.isSafeInteger(revision) && revision >= 0
        ? revision
        : new Error("company organization lifecycle revision is unavailable")
    } catch (cause) {
      return new Error("company organization lifecycle revision is unavailable", { cause })
    }
  }
}
