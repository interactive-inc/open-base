import { sql, type SQL } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"

/**
 * 取引先が主体として指す社外の組織の識別子を、`id` の列で選ぶ副問い合わせ。利用を止めた取引先が指す組織も選ぶ。主体は最初の
 * 版から変えないので、どの版を読んでも同じ組織になる。組織の一覧の条件に入れて、取引先でない組織を探すために使う。
 */
export class CounterpartyOrganizationIdsSql {
  execute(): SQL {
    return sql`SELECT json_extract(${counterparties.snapshotJson}, '$.subject.id') AS id FROM ${counterparties}
      WHERE json_extract(${counterparties.snapshotJson}, '$.subject.type') = 'organization'`
  }
}
