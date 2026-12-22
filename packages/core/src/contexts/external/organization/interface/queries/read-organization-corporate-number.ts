import type { Context } from "@open-base/core/lib/database/execution-context"
import { latestCorporateNumber } from "@open-base/core/external/organization/interface/queries/utils"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 組織の最新の版の法人番号を読む。組織が記録されていなければ null、法人番号の無い組織は `corporate_number` が null。
 * 法人番号の一致を根拠にする業務が使い、読んだ値は `requireOrganizationCorporateNumber` で保存と同じバッチで確かめる。
 */
export class ReadOrganizationCorporateNumber {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch<{ corporate_number: string | null }>([
        toD1Statement(this.c.env.DB, latestCorporateNumber(props.id)),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { corporate_number: row.corporate_number ?? null } : null
  }
}
