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
    tool: "external_person_records",
    args: { search: "Alex" },
    method: "GET",
    path: "/external/people",
    query: { search: "Alex" },
  },
  {
    tool: "external_person_save",
    args: { idempotency_key: key, record: person },
    method: "POST",
    path: "/external/people",
    body: person,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_person_note_records",
    args: { person_id: personId },
    method: "GET",
    path: `/external/people/${personId}/notes`,
  },
  {
    tool: "external_person_note_save",
    args: { idempotency_key: key, record: note },
    method: "POST",
    path: `/external/people/${personId}/notes`,
    body: note,
    headers: { "idempotency-key": key },
  },
]
