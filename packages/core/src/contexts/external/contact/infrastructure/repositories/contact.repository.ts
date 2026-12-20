import { sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import {
  contactCommandSchema,
  type ContactCommand,
  type ContactOwner,
} from "@open-base/core/external/contact/domain/contact-command"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: contacts, target: "contact" }
const parse = (row: { snapshot_json: string }) =>
  contactCommandSchema.parse(JSON.parse(row.snapshot_json))

export type ContactQuery = CatalogQuery & Readonly<{ owner?: ContactOwner }>

/** 持ち主の種類と識別子で絞る条件。部署は組織と部署の両方で照合する。 */
function ownedBy(owner: ContactOwner): SQL {
  const at = (path: string) => sql`json_extract(current.snapshot_json, ${path})`
  const type = sql`${at("$.owner.type")} = ${owner.type}`
  switch (owner.type) {
    case "person":
      return sql`${type} AND ${at("$.owner.person_id")} = ${owner.person_id}`
    case "affiliation":
      return sql`${type} AND ${at("$.owner.affiliation_id")} = ${owner.affiliation_id}`
    case "organization":
      return sql`${type} AND ${at("$.owner.organization_id")} = ${owner.organization_id}`
    case "department":
      return sql`${type} AND ${at("$.owner.organization_id")} = ${owner.organization_id} AND ${at("$.owner.department_id")} = ${owner.department_id}`
  }
}

export class ContactRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 連絡先の版を一覧する。持ち主で絞り、検索語はメールアドレスと電話番号に一致させる。読んだ識別子と版だけを監査に
   * 残し、アドレス、番号、検索語は残さない。
   */
  list(query: ContactQuery) {
    const { owner, ...page } = query
    return readCatalogRevisions<ContactCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.channel.address'), json_extract(current.snapshot_json, '$.channel.number'), '')), lower(${search})) > 0`,
        scope: owner ? ownedBy(owner) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, contacts, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(contact: ContactEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: contact.snapshot, key, references })
  }

  /**
   * 連絡先を全ての版ごと消し、消したことを同じバッチで監査に残す。宣伝のメールの同意か拒否を記録した連絡先は trigger が
   * 拒否し、請求書と問い合わせからの参照は `references` で確かめる。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
