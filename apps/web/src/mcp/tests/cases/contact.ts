import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const personId = crypto.randomUUID()
const key = crypto.randomUUID()
const contact = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  owner: { type: "person", person_id: personId },
  channel: { type: "email", address: "you@example.com" },
  purpose: "work",
  valid_from: "2027-04-01",
  valid_until: null,
  marketing_email: {
    consent: { on: "2027-04-01", evidence: { kind: "form", reference: null } },
    refusal: null,
  },
  status: "active",
  reason: "Exchanged cards",
}

export const contactCases: ToolCase[] = [
  {
    tool: "external_contact_records",
    args: { person_id: personId, search: "example.com" },
    method: "GET",
    path: "/external/contacts",
    query: { person_id: personId, search: "example.com" },
  },
  {
    tool: "external_contact_save",
    args: { idempotency_key: key, record: contact },
    method: "POST",
    path: "/external/contacts",
    body: contact,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_contact_delete",
    args: { id: contact.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/contacts/${contact.id}`,
    query: { expected_revision: "1" },
  },
]
