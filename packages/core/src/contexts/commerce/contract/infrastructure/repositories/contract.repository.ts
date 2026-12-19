import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract/contracts"
import {
  contractSnapshotSchema,
  type ContractEntity,
  type ContractSnapshot,
} from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: contractCatalogRevisions, target: "contract" }
const parse = (row: { snapshot_json: string }) =>
  contractSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class ContractRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** `due_by` を指定すると、その日までに更新か終了の判断が要る有効な契約の最新版だけを返す。 */
  list(query: CatalogQuery & { due_by?: string }) {
    return readCatalogRevisions<ContractSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search} OR instr(lower(coalesce(json_extract(current.snapshot_json,'$.reference'),'')),lower(${search}))>0`,
        scope:
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.deadline_on')<=${query.due_by}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, contractCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(contract: ContractEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: contract.snapshot, key, references })
  }
}
