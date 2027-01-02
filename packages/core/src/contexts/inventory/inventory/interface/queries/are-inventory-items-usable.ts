import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"

type Props = Readonly<{
  items: readonly Readonly<{ id: string; unit: string | null }>[]
  on: string
}>

/** どの品目も、その日に取扱中で、渡した単位が品目の最小の単位と同じか。無い品目は false。 */
export class AreInventoryItemsUsable {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    const versions = await new InventoryItemRepository(this.c).readVersions(
      props.items.map((item) => item.id),
    )

    return props.items.every((item) => {
      const version = versions
        .filter((candidate) => candidate.id === item.id)
        .findLast((candidate) => candidate.version.effective_on <= props.on)?.version

      return version?.status === "active" && version.unit === item.unit
    })
  }
}
