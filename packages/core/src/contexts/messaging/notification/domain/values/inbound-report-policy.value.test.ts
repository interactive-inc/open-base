import { InboundReportPolicyValue } from "@open-base/core/messaging/notification/domain/values/inbound-report-policy.value"
import { expect, test } from "vitest"

const limits = {
  domain: "example.test",
  maxAddressLength: 18,
  maxMessageBytes: 1000,
  maxAttachments: 2,
  maxAttachmentBytes: 64,
  maxSubjectCharacters: 4,
}
const policy = new InboundReportPolicyValue(limits)
const base = { headers: [{}], attachments: [] }
const bytes = new TextEncoder()
const csv = {
  filename: "../dir\\ｘＣＳＶ.CSV",
  mimeType: "application/octet-stream",
  content: bytes.encode("a,b\n1,2"),
}
const pdf = {
  filename: null,
  mimeType: "application/pdf",
  content: bytes.encode("%PDF-1.5\n%%EOF").buffer,
}

test("候補は封筒の指定ドメインだけ。バイト数は解析前に判定できる", () => {
  expect(policy.recipient("AbCDE@Example.test")).toBe("abcde@example.test")
  for (const to of [
    "@example.test",
    "a@b@example.test",
    "a@sub.example.test",
    "abcdef@example.test",
    "a@example.test.info",
  ]) {
    expect(policy.recipient(to)).toBeNull()
  }
  expect(policy.acceptsSize(1000)).toBe(true)
  for (const size of [0, 1.5, -1, 1001, NaN]) {
    expect(policy.acceptsSize(size)).toBe(false)
  }
  expect(() => new InboundReportPolicyValue({ ...limits, maxAttachments: -1 })).toThrow(
    "invalid_inbound_policy",
  )
})

test("パスと制御文字を落とし、文字を途中で切らず、実際のバイト範囲だけ使う", () => {
  const content = Uint8Array.of(0, ...csv.content, 0).subarray(1, -1)
  const result = policy.read({
    ...base,
    subject: " \nA\u200b😀BCD",
    text: "  note  ",
    attachments: [{ ...csv, content }, pdf],
  })
  expect(result).toEqual({
    subject: "A 😀B",
    text: "note",
    htmlOnly: false,
    skipped: 0,
    attachments: [
      { name: "xCSV.csv", contentType: "text/csv", bytes: csv.content },
      { name: "report-2.pdf", contentType: "application/pdf", bytes: new Uint8Array(pdf.content) },
    ],
  })
  if (result instanceof Error) {
    throw result
  }
  expect(result.attachments[0]?.bytes.buffer).toBe(content.buffer)
})

test("ヘッダーの欠落、本文の不正と空のメールを区別し、HTML は返さない", () => {
  expect(policy.read({ ...base, headers: [], text: "x" })).toEqual(new Error("invalid_message"))
  expect(policy.read({ ...base, text: "a\0" })).toEqual(new Error("invalid_message"))
  expect(policy.read({ ...base, text: "  ", html: "  " })).toEqual(new Error("empty_message"))
  expect(policy.read({ ...base, html: "<b>title</b>" })).toEqual({
    subject: "",
    text: "",
    attachments: [],
    htmlOnly: true,
    skipped: 0,
  })
})

test("未対応の形式も添付の数とサイズに含める", () => {
  const other = { ...csv, filename: "picture.png", mimeType: "image/png" }
  expect(policy.read({ ...base, attachments: [other] })).toMatchObject({
    skipped: 1,
    attachments: [],
  })
  expect(policy.read({ ...base, attachments: [other, csv, other] })).toEqual(
    new Error("too_many_attachments"),
  )
  expect(
    policy.read({ ...base, attachments: [{ ...other, content: new Uint8Array(58) }, csv] }),
  ).toEqual(new Error("attachments_too_large"))
  expect(
    policy.read({ ...base, attachments: [{ ...other, content: new Uint8Array(57) }, csv] }),
  ).toMatchObject({ skipped: 1, attachments: [{ name: "xCSV.csv" }] })
})

test("復号前と空の添付、欠けた PDF、CSV への別形式の混入を断る", () => {
  for (const content of ["abcd", new Uint8Array()]) {
    expect(policy.read({ ...base, attachments: [{ ...csv, content }] })).toEqual(
      new Error("invalid_attachment"),
    )
  }
  for (const content of [bytes.encode("%PDF-1.5"), bytes.encode("%%EOF")]) {
    expect(policy.read({ ...base, attachments: [{ ...pdf, content }] })).toEqual(
      new Error("invalid_pdf"),
    )
  }
  for (const content of [pdf.content, Uint8Array.of(0)]) {
    expect(policy.read({ ...base, attachments: [{ ...csv, content }] })).toEqual(
      new Error("invalid_csv"),
    )
  }
})
