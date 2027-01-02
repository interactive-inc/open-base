import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { bankAccountRevisions as accounts } from "@open-base/core/database/schema/external/bank-account"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"
import { BankAccountEntity } from "@open-base/core/external/bank-account/domain/entities/bank-account.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。名義の読みは、それを持つ前の版には無い。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  counterparty_id: z.string(),
  bank_code: z.string().nullable(),
  bank_name: z.string(),
  branch_code: z.string().nullable(),
  branch_name: z.string().nullable(),
  type: z.enum(["ordinary", "checking", "savings", "other"]),
  number: z.string(),
  holder_name: z.string(),
  holder_name_kana: z.string().nullable().default(null),
  status: z.enum(["active", "closed"]),
  reason: z.string(),
  verification: sourceVerificationSchema.optional(),
})

const storage = { table: accounts, target: "bank_account" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(accounts, "current")

type BankAccountQuery = CatalogQuery &
  Readonly<{
    counterparty_id?: string
    status?: z.infer<typeof rowSchema>["status"]
  }>

export class BankAccountRepository {
  constructor(private readonly c: Context) {}

  /**
   * 口座の版を識別子の順に一覧する。検索語は名義とその読みと銀行の名前の一部に一致させる。読んだ識別子と版だけを監査に残し、
   * 番号、名義、検索語は残さない。前の版に無い名義の読みと、確かめていない版の `verification` は null で返す。
   */
  async list(query: BankAccountQuery) {
    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${this.at("$.holder_name")}), lower(${search})) > 0
            OR instr(lower(${this.at("$.holder_name_kana")}), lower(${search})) > 0
            OR instr(lower(${this.at("$.bank_name")}), lower(${search})) > 0`,
        scope: and(
          query.counterparty_id === undefined
            ? undefined
            : sql`${this.at("$.counterparty_id")} = ${query.counterparty_id}`,
          query.status === undefined ? undefined : sql`${this.at("$.status")} = ${query.status}`,
        ),
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      holder_name_kana: row.holder_name_kana ?? null,
      verification: row.verification ?? null,
    }))
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(accounts, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 同じ取引先の別の使用中の口座が、銀行、支店、種類、番号のどれも同じか。銀行と支店は、両方に番号があれば番号で、どちらかに
   * 無ければ名前で比べる。名義とその読みは、書き方が揺れるので比べない。
   */
  hasSame(account: BankAccountChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${accounts} current
        WHERE ${this.at("$.counterparty_id")} = ${account.counterparty_id}
          AND current.record_id != ${account.id}
          AND ${isLatestCatalogRevision(storage, current)}
          AND ${this.at("$.status")} = 'active'
          AND ${this.at("$.type")} = ${account.type}
          AND ${this.at("$.number")} = ${account.number}
          AND CASE WHEN ${this.at("$.bank_code")} IS NULL OR ${account.bank_code} IS NULL
            THEN ${this.at("$.bank_name")} = ${account.bank_name}
            ELSE ${this.at("$.bank_code")} = ${account.bank_code} END
          AND CASE WHEN ${this.at("$.branch_code")} IS NULL OR ${account.branch_code} IS NULL
            THEN ${this.at("$.branch_name")} IS ${account.branch_name}
            ELSE ${this.at("$.branch_code")} = ${account.branch_code} END)`,
    )
  }

  save(account: BankAccountEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(account), key })
  }

  /** 口座を全ての版ごと消し、消したことを同じバッチで監査に残す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(account: BankAccountEntity): z.infer<typeof rowSchema> {
    return {
      id: account.id,
      expected_revision: account.version.expected_revision,
      counterparty_id: account.version.counterparty_id,
      bank_code: account.version.bank_code,
      bank_name: account.version.bank_name,
      branch_code: account.version.branch_code,
      branch_name: account.version.branch_name,
      type: account.version.type,
      number: account.version.number,
      holder_name: account.version.holder_name,
      holder_name_kana: account.version.holder_name_kana ?? null,
      status: account.version.status,
      reason: account.version.reason,
      verification: account.version.verification,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new BankAccountEntity({
      version: new BankAccountChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
