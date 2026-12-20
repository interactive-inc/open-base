import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { contactCatalogRevisions } from "@open-base/core/database/schema/external/contact/contacts"
import {
  contactCommandSchema,
  type ContactCommand,
} from "@open-base/core/external/contact/domain/contact-command"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: contactCatalogRevisions, target: "contact" }
export class ContactRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ContactCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json, '$.email')), lower(${search})) > 0`,
      },
      query,
    )
  }
  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, contactCatalogRevisions, { id, revision }, (value) =>
      contactCommandSchema.parse(value),
    )
  }
  save(entity: ContactEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
