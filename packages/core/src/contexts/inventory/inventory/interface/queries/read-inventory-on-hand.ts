import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  as_of: string
  item_id?: string | undefined
  location_id?: string | undefined
}>

/**
 * ある日の終わりの、品目と置き場ごとの在庫の数を読む。0の組は返さない。過去の日付を指すと、その日までに有効日のある
 * 入出庫だけを数え、後から過去の日付で記録した入出庫も含む。返した品目の識別子と版を監査に残す。
 */
export class ReadInventoryOnHand {
  constructor(
    c: Context,
    private readonly sources: Readonly<{
      inventoryEntryAdapter: InventoryEntryAdapter
    }> = {
      inventoryEntryAdapter: new InventoryEntryAdapter(c),
    },
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const balances = await this.sources.inventoryEntryAdapter.readOnHand({
      as_of: props.as_of,
      item_id: props.item_id?.toLowerCase(),
      location_id: props.location_id?.toLowerCase(),
    })

    return { as_of: props.as_of, balances }
  }
}
