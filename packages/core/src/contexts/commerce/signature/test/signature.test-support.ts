import type { SignatureChangeValue } from "@open-base/core/commerce/signature/domain/values/signature-change.value"

type Fields = ConstructorParameters<typeof SignatureChangeValue>[0]

/** 二人に署名してもらう書類の準備。 */
export function signatureOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Maintenance agreement",
    subject: null,
    signers: [
      { name: "Alex Example", contact: null, signed_on: null },
      { name: "Kim Example", contact: null, signed_on: null },
    ],
    documents: [],
    external_document: null,
    status: "prepared",
    sent_on: null,
    completed_on: null,
    reason: "Prepare",
    ...extra,
  }
}

/** 前の版を外の製品から送った版。 */
export function sentAfter(previous: Fields): Fields {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    external_document: { service: "Signing service", id: `doc-${previous.id}` },
    status: "sent",
    sent_on: "2027-04-01",
    reason: "Sent",
  }
}

/** 前の版に、一人ずつ別の日に署名がそろった版。 */
export function completedAfter(previous: Fields): Fields {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    signers: previous.signers.map((signer, index) => ({
      ...signer,
      signed_on: `2027-04-0${index + 2}`,
    })),
    status: "completed",
    completed_on: "2027-04-03",
    reason: "Signed by everyone",
  }
}

/** 前の版を取り消した版。 */
export function cancelledAfter(previous: Fields): Fields {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    status: "cancelled",
    reason: "Stopped",
  }
}

/** 中身を `digit` で決める書類。 */
export function documentOf(
  role: "original" | "signed",
  digit: string,
): Fields["documents"][number] {
  return {
    role,
    attachment_id: crypto.randomUUID(),
    sha256: digit.repeat(64),
    file_name: `${role}.pdf`,
    content_type: "application/pdf",
    byte_size: 1200,
  }
}
