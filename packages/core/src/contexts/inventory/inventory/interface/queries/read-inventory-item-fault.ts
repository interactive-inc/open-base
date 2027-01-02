import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"

type Props = Readonly<{
  items: readonly Readonly<{ id: string; unit: string | null }>[]
  on: string
}>

/** その日に取扱中でない品目があれば `unavailable`、渡した単位が品目の最小の単位と違えば `unit_mismatch`、使えれば null。 */
export class ReadInventoryItemFault {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<"unavailable" | "unit_mismatch" | null> {
    const versions = await new InventoryItemRepository(this.c).readVersions(
      props.items.map((item) => item.id),
    )

    const pairs = props.items.map((item) => ({
      unit: item.unit,
      version: versions
        .filter((candidate) => candidate.id === item.id)
        .findLast((candidate) => candidate.version.effective_on <= props.on)?.version,
    }))

    if (pairs.some((pair) => pair.version?.status !== "active")) {
      return "unavailable"
    }

    return pairs.some((pair) => pair.version?.unit !== pair.unit) ? "unit_mismatch" : null
  }
}
