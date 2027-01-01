import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const personId = crypto.randomUUID()
const key = crypto.randomUUID()
const person = {
  id: personId,
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}
const registration = {
  name: "Alex Example",
  kana: null,
  aliases: [],
  links: [{ kind: "email", id: "you@example.com" }],
  reason: "Imported from the CRM",
}
const note = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  person_id: personId,
  body: "Prefers meetings in the morning.",
  status: "active",
  reason: "Meeting memo",
}

export const personCases: ToolCase[] = [
  {
    tool: "list_external_people",
    args: { ids: [personId], search: "Alex" },
    rejectedArgs: [{ ids: [] }],
    method: "GET",
    path: "/external/people",
    query: { ids: personId, search: "Alex" },
  },
  {
    tool: "save_external_person",
    args: { idempotency_key: key, record: person },
    method: "POST",
    path: "/external/people",
    body: person,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_external_people",
    args: { link_kind: "email", link_id: "you@example.com" },
    method: "GET",
    path: "/external/people",
    query: { link_kind: "email", link_id: "you@example.com" },
  },
  {
    tool: "register_external_person",
    args: { idempotency_key: key, registration },
    method: "POST",
    path: "/external/people/registrations",
    body: registration,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_external_person_notes",
    args: { person_id: personId },
    method: "GET",
    path: `/external/people/${personId}/notes`,
  },
  {
    tool: "save_external_person_note",
    args: { idempotency_key: key, record: note },
    method: "POST",
    path: `/external/people/${personId}/notes`,
    body: note,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_external_person",
    args: { id: personId, expected_revision: 1 },
    method: "DELETE",
    path: `/external/people/${personId}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "delete_external_person_note",
    args: { person_id: personId, id: note.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/people/${personId}/notes/${note.id}`,
    query: { expected_revision: "1" },
  },
]
