import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const signature = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  name: "Maintenance agreement",
  subject: { type: "contract", id: crypto.randomUUID(), revision: 1 },
  signers: [
    { name: "Buyer", contact: { id: crypto.randomUUID(), revision: 2 }, signed_on: null },
    { name: "Seller", contact: null, signed_on: null },
  ],
  documents: [
    {
      role: "original",
      attachment_id: crypto.randomUUID(),
      sha256: "a".repeat(64),
      file_name: "agreement.pdf",
      content_type: "application/pdf",
      byte_size: 1200,
    },
  ],
  external_document: { service: "Signing service", id: "doc-001" },
  status: "sent",
  sent_on: "2027-04-01",
  expires_on: "2027-04-30",
  completed_on: null,
  transaction: {
    on: "2027-04-01",
    counterparty_name: "Buyer",
    currency: "JPY",
    amount_minor: 2000,
  },
  reason: "Sent for signature",
}
const filters = {
  search: "Buyer",
  status: "sent",
  subject_id: signature.subject.id,
  external_document_id: signature.external_document.id,
  expires_by: "2027-04-30",
  transaction_from: "2027-04-01",
  transaction_to: "2027-04-30",
  counterparty_name: "Buyer",
  currency: "JPY",
  min_amount_minor: 0,
  max_amount_minor: 2000,
  transaction_status: "priced",
}

export const signatureCases: ToolCase[] = [
  {
    tool: "list_signatures",
    args: filters,
    method: "GET",
    path: "/commerce/signatures",
    query: { ...filters, min_amount_minor: "0", max_amount_minor: "2000" },
  },
  {
    tool: "save_signature",
    args: { idempotency_key: key, record: signature },
    method: "POST",
    path: "/commerce/signatures",
    body: signature,
    headers: { "idempotency-key": key },
  },
]
