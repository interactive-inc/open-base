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
  reason: "Sent for signature",
}
const filters = {
  search: "Buyer",
  status: "sent",
  subject_id: signature.subject.id,
  external_document_id: signature.external_document.id,
  expires_by: "2027-04-30",
}

export const signatureCases: ToolCase[] = [
  {
    tool: "signature_records",
    args: filters,
    method: "GET",
    path: "/commerce/signatures",
    query: filters,
  },
  {
    tool: "signature_save",
    args: { idempotency_key: key, record: signature },
    method: "POST",
    path: "/commerce/signatures",
    body: signature,
    headers: { "idempotency-key": key },
  },
]
