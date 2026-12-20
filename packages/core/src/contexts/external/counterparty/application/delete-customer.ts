import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"

type Context = Readonly<{ customers: Pick<CustomerRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type CustomerDeletionPreparation = Readonly<{
  /**
   * 商談、見積、受注、契約、購買、請求書、入金、経費、仕訳、消費税の登録、案件、ライセンス、問い合わせ、取引先の追加の
   * 項目のどれもこの取引先を指していないことを確かめる文。
   */
  unreferenced: (counterpartyId: string) => readonly D1PreparedStatement[]
}>

/**
 * 取引先を全ての版ごと消す。誤って登録した取引先や、取引の記録を持たないまま使わなくなった取引先を片付けるためのもので、
 * 他の業務のどの版かが指している取引先は消さない。取引の記録を持つ取引先は利用停止（inactive）にして残す。読んだ最新の
 * 版を前提にし、消したことは監査に残す。消した取引先が指していた組織か人物は、別の取引先から指せるようになる。再送は
 * 無い取引先として返す。
 */
export async function deleteCustomer(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: CustomerDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.customers.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "counterparty_not_found"
  if (result === "catalog_revision_conflict") return "counterparty_revision_conflict"
  if (typeof result === "string") return "counterparty_referenced"
  return result
}
