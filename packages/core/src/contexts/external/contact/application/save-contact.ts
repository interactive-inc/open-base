import {
  contactCommandSchema,
  type ContactCommand,
  type ContactOwner,
} from "@open-base/core/external/contact/domain/contact-command"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

type Context = Readonly<{ contacts: Pick<ContactRepository, "load" | "save"> }>

/** 合成側が人物、所属、組織の公開操作から用意する。連絡先は持ち主のcontextを直接読まない。 */
export type ContactPreparation = Readonly<{
  /** 持ち主が記録されているか。 */
  isKnownOwner: (owner: ContactOwner) => Promise<boolean>
  /** 持ち主が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownOwner: (owner: ContactOwner) => D1PreparedStatement
}>

/**
 * 連絡先の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では持ち主が記録されて
 * いることを読んで確かめ、保存と同じバッチでも確かめる。持ち主は最初の版から変えないので、後の版では確かめ直さない。
 */
export async function saveContact(
  c: Context,
  input: ContactCommand,
  key: string,
  preparation: ContactPreparation,
) {
  const command = contactCommandSchema.parse(input)
  const { replay, latest } = await c.contacts.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const contact = ContactEntity.change(latest, command)
  if (typeof contact === "string") return contact
  if (latest) return c.contacts.save(contact, key, [])
  if (!(await preparation.isKnownOwner(command.owner))) return "contact_owner_not_found"
  return c.contacts.save(contact, key, [preparation.requireKnownOwner(command.owner)])
}
