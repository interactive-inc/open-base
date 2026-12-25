import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Options = Readonly<{
  from?: string
  to?: string
  revision?: number
  state?: "active" | "void"
}>

/** 会社の台帳だけを書いたローカルDB。実際の保存の部品で書くので、整合の確かめと今日の表の更新も通る。 */
export class CompanyLedgerFixture {
  private constructor(readonly database: D1Database) {}

  static async create(): Promise<CompanyLedgerFixture> {
    return new CompanyLedgerFixture(await createLocalD1Database())
  }

  /** `now` に会社を読み書きする実行環境。会社の営業日は日本の日付で決まる。 */
  context(now: string): Context {
    return createContext(
      { env: { DB: this.database, COMPANY_TIME_ZONE: "Asia/Tokyo" } },
      () => new Date(now),
    )
  }

  record(
    type: CompanyResourceDraft["type"],
    id: string,
    attributes: CompanyResourceDraft["attributes"],
    options: Options = {},
  ): CompanyResourceDraft {
    return {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type,
      id,
      revision: options.revision ?? 1,
      state: options.state ?? "active",
      effectiveFrom: CalendarDateValue.restore(options.from ?? "2026-01-01"),
      effectiveTo: options.to === undefined ? null : CalendarDateValue.restore(options.to),
      attributes,
    }
  }

  /** `now` に一つの会社の変更として保存する。断られたときは、その理由を返す。 */
  async write(now: string, resources: ReadonlyArray<CompanyResourceDraft>): Promise<Error | null> {
    const revision = await this.database
      .prepare("SELECT revision FROM company_organizations WHERE id = ?1")
      .bind(CompanyOrganizationIdValue.DEFAULT)
      .first<number>("revision")

    const change = CompanyChangeValue.createHistoryBatch({
      commandId: crypto.randomUUID(),
      expectedRevision: revision ?? 0,
      actorAccountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
      recordedAt: Date.parse(now),
      reason: "Confirmed company record",
      resources,
    })

    if (change instanceof Error) {
      return change
    }

    const journal = await new CompanyResourceJournal(this.context(now)).prepare(change)

    if (journal instanceof Error) {
      return journal
    }

    await this.database.batch([...journal.statements, journal.commit])

    return null
  }
}
