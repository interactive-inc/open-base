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
  call_refusal: null,
  fax_refusal: null,
  undeliverable_on: "2027-04-02",
  status: "active",
  reason: "Exchanged cards",
}

const phone = {
  ...contact,
  channel: { type: "phone", number: "03-0000-0000" },
  marketing_email: null,
  undeliverable_on: null,
  call_refusal: { on: "2027-04-01", note: "No sales calls" },
}

const fax = {
  ...contact,
  channel: { type: "fax", number: "03-0000-0001" },
  marketing_email: null,
  undeliverable_on: null,
  fax_refusal: { on: "2027-04-01", note: "Stop sending" },
}

const address = {
  ...contact,
  channel: {
    type: "address",
    country: "JP",
    postal_code: "100-0000",
    region: "Tokyo",
    city: "Chiyoda",
    lines: ["1-1 Example"],
  },
  marketing_email: null,
  undeliverable_on: null,
}

export const contactCases: ToolCase[] = [
  {
    tool: "list_external_contact_points",
    args: { person_id: personId, usable_on: "2027-04-01", search: "example.com" },
    method: "GET",
    path: "/external/contacts",
    query: { person_id: personId, usable_on: "2027-04-01", search: "example.com" },
  },
  {
    tool: "list_external_contact_points",
    args: { value: "03-0000-0000" },
    method: "GET",
    path: "/external/contacts",
    query: { value: "03-0000-0000" },
  },
  {
    tool: "save_external_contact_point",
    args: { idempotency_key: key, record: phone },
    method: "POST",
    path: "/external/contacts",
    body: phone,
    headers: { "idempotency-key": key },
  },
  {
    tool: "save_external_contact_point",
    args: { idempotency_key: key, record: fax },
    method: "POST",
    path: "/external/contacts",
    body: fax,
    headers: { "idempotency-key": key },
  },
  {
    tool: "save_external_contact_point",
    args: { idempotency_key: key, record: address },
    method: "POST",
    path: "/external/contacts",
    body: address,
    headers: { "idempotency-key": key },
  },
  {
    tool: "save_external_contact_point",
    args: { idempotency_key: key, record: contact },
    method: "POST",
    path: "/external/contacts",
    body: contact,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_external_contact_point",
    args: { id: contact.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/contacts/${contact.id}`,
    query: { expected_revision: "1" },
  },
]
