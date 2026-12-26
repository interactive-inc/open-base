import type { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"

type Fields = ConstructorParameters<typeof FileChangeValue>[0]

/** 中身を `digit` で決める添付。 */
export function attachmentOf(digit: string) {
  return {
    attachment_id: crypto.randomUUID(),
    sha256: digit.repeat(64),
    file_name: "proposal.pdf",
    content_type: "application/pdf",
    byte_size: 1200,
  }
}

/** 一つの商談に付けたファイルの最初の版。 */
export function fileOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Proposal",
    ...attachmentOf("a"),
    links: [{ type: "opportunity", id: crypto.randomUUID() }],
    ...extra,
  }
}

/** 前の版の次の版。何も渡さなければ、中身は前の版と同じ。 */
export function nextOf(previous: Fields, extra: Partial<Fields> = {}): Fields {
  return { ...previous, expected_revision: previous.expected_revision + 1, links: [], ...extra }
}
