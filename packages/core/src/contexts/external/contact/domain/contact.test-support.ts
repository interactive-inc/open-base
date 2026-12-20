import type { ContactCommand } from "@open-base/core/external/contact/domain/contact-command"

export const personId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
export const contactId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

/** 人物が持つ、宣伝のメールの記録の無い有効なメールアドレス。 */
export function contactOf(extra: Partial<ContactCommand> = {}): ContactCommand {
  return {
    id: contactId,
    expected_revision: 0,
    owner: { type: "person", person_id: personId },
    channel: { type: "email", address: "you@example.com" },
    purpose: "work",
    valid_from: null,
    valid_until: null,
    marketing_email: null,
    status: "active",
    reason: "Exchanged cards",
    ...extra,
  }
}

/** 根拠付きの宣伝のメールの同意か拒否。 */
export function eventOn(on: string) {
  return { on, evidence: { kind: "form" as const, reference: null } }
}
