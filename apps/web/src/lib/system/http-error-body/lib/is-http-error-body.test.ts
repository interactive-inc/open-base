import { expect, test } from "vitest"
import { isHTTPErrorBody } from "@/lib/system/http-error-body/lib/is-http-error-body"

test("公開HTTPエラー本文だけを判別する", () => {
  expect(isHTTPErrorBody({ error: "forbidden", message: "権限がありません。" })).toBe(true)
  expect(isHTTPErrorBody({ error: "forbidden" })).toBe(false)
  expect(isHTTPErrorBody(null)).toBe(false)
})
