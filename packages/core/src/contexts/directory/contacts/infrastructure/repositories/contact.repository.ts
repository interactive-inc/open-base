import {
  contactCommandSchema,
  type ContactCommand,
} from "@/contexts/directory/contacts/domain/contact-command"
import type { ContactEntity } from "@/contexts/directory/contacts/domain/entities/contact.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "contact_catalog_revisions", target: "contact" }
export class ContactRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ContactCommand>(
      this.c,
      {
        target: "contact",
        table: "contact_catalog_revisions",
        predicate: "instr(lower(json_extract(snapshot_json, '$.email')), lower(?2)) > 0",
      },
      query,
    )
  }
  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM contact_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? contactCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: ContactEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
