import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { bankAccountRevisions as accounts } from "@open-base/core/database/schema/external/bank-account"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const accountSchema = z.object({
  id: z.string(),
  revision: z.number(),
  bank_code: z.string().nullable(),
  bank_name: z.string(),
  branch_code: z.string().nullable(),
  branch_name: z.string().nullable(),
  type: z.enum(["ordinary", "checking", "savings", "other"]),
  number: z.string(),
  holder_name: z.string(),
  /** 名義の読み。それを持つ前の版では null にする。 */
  holder_name_kana: z.string().nullable().default(null),
})

type Props = Readonly<{
  /** 読む口座の識別子と版。 */
  versions: ReadonlyArray<Readonly<{ id: string; revision: number }>>
  /** 読んだ中身を人に見せるか。見せるなら、呼ぶ側が口座を読む権限を確かめ、ここで閲覧を監査に残す。 */
  isShown: boolean
}>

/**
 * 指した版の口座の銀行、支店、種類、番号、名義とその読みを読む。口座の版は変えられないので、払うと決めた時の振込先が一つに決まる。ほかの
 * 記録は、番号を写さずに識別子と版で指し、要るときにここで読む。無い版は返さない。
 */
export class ReadBankAccountVersions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return (await this.withReview(props)).map((item) => item.account)
  }

  /** 承認本文に含める口座の版と、今も使えるかの確認結果を分ける。 */
  async withReview(props: Props) {
    if (props.versions.length === 0) {
      return []
    }

    const batch = await this.c.env.DB.batch<{
      id: string
      revision: number
      snapshot: string
      usable: number
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT ${accounts.recordId} AS id, ${accounts.revision} AS revision, ${accounts.snapshotJson} AS snapshot,
            (json_extract(${accounts.snapshotJson},'$.status') = 'active' AND
              ${accounts.revision} = (SELECT max(newer.revision) FROM ${accounts} newer
                WHERE newer.record_id = ${accounts.recordId})) AS usable
          FROM json_each(${JSON.stringify(props.versions)}) wanted
          JOIN ${accounts} ON ${accounts.recordId} = json_extract(wanted.value, '$.id')
            AND ${accounts.revision} = json_extract(wanted.value, '$.revision')`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const found = (batch[0]?.results ?? []).map((row) => ({
      current: row.usable === 1,
      account: accountSchema.parse({
        ...JSON.parse(row.snapshot),
        id: row.id,
        revision: row.revision,
      }),
    }))

    if (props.isShown && found.length > 0) {
      await this.c.var.revisions.access.disclose(
        "bank_account",
        found.map((item) => ({ id: item.account.id, revision: item.account.revision })),
      )
    }

    return found
  }
}
