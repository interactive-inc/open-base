import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

type Context = Readonly<{ people: Pick<PersonRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type PersonDeletionPreparation = Readonly<{
  /** 所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿のどの版もこの人物を指していないことを確かめる文。 */
  unreferenced: (personId: string) => readonly D1PreparedStatement[]
}>

/**
 * 社外の人物を全ての版ごと消す。人物は危険度の低い記録なので、利用停止の人物も誤って登録した人物も消せる。メモか他の
 * 業務の記録が指している人物は消さず、指す側を先に消すまで断る。読んだ最新の版を前提にし、消したことは監査に残す。
 * 外部リンクの写しと登録の受付も消えるので、同じ冪等キーで登録を送り直すと新しい人物として扱う。再送は無い人物として
 * 返す。
 */
export async function deletePerson(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: PersonDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.people.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "person_not_found"
  if (result === "catalog_revision_conflict") return "person_revision_conflict"
  if (typeof result === "string") return "person_referenced"
  return result
}
