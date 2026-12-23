import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import { describe, expect, test } from "vitest"

function valueOf(subject: IdentitySubjectValue | Error): string {
  if (subject instanceof Error) {
    throw subject
  }

  return subject.value
}

describe("IdentitySubjectValue", () => {
  test("外部発行者の識別子は大文字小文字を維持する", () => {
    expect(valueOf(IdentitySubjectValue.create("Subject-A"))).toBe("Subject-A")
  })

  test.each(["subject-a", "Subject-A", "SUBJECT-A", "provider|subject@example.com"])(
    "表示可能ASCIIのopaque subjectを受理する",
    (subject) => {
      expect(valueOf(IdentitySubjectValue.create(subject))).toBe(subject)
    },
  )

  test.each(["", "a".repeat(256), "line\nbreak", "ユーザー"])(
    "空・長過ぎる値・制御文字・非ASCIIを拒否する",
    (subject) => {
      expect(IdentitySubjectValue.create(subject)).toBeInstanceOf(Error)
    },
  )

  test("メールは前後の空白を除き、小文字にそろえて識別子にする", () => {
    expect(valueOf(IdentitySubjectValue.fromEmail(" You@Example.com "))).toBe("you@example.com")
    expect(IdentitySubjectValue.fromEmail("not-an-email")).toBeInstanceOf(Error)
  })
})
