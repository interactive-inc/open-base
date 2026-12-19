import { readCatalogSnapshot } from "@/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { contactCatalogRevisions } from "@/database/schema/party/contact/contacts"
import {
  contactCommandSchema,
  type ContactCommand,
} from "@/contexts/party/contact/domain/contact-command"
import type { ContactEntity } from "@/contexts/party/contact/domain/entities/contact.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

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
