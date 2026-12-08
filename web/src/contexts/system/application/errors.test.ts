import {
  ApplicationBadRequestError,
  ApplicationError,
  ApplicationForbiddenError,
  ApplicationNotFoundError,
  CatalogError,
  type ErrorCatalog,
  type ErrorCatalogArgs,
} from "@system/application/errors"
import { expect, test } from "bun:test"

test("application errors preserve HTTP status, response body, layer, and cause", () => {
  const cause = new Error("database unavailable")
  const error = new ApplicationBadRequestError(
    { error: "invalid_input", message: "Invalid input", value: "bad" },
    { cause },
  )

  expect(error).toMatchObject({
    body: { error: "invalid_input", message: "Invalid input", value: "bad" },
    cause,
    layer: "application",
    message: "Invalid input",
    name: "ApplicationBadRequestError",
    status: 400,
  })
})

test("application errors retain stable authorization and missing-resource defaults", () => {
  expect(new ApplicationForbiddenError()).toMatchObject({
    body: { error: "forbidden", message: "この操作を行う権限がありません。" },
    status: 403,
  })
  expect(new ApplicationNotFoundError()).toMatchObject({
    body: {
      error: "not_found",
      message: "対象のデータが見つかりません。削除または更新された可能性があります。",
    },
    status: 404,
  })
})

const SAMPLE_ERRORS = {
  sample_locked: { status: 423, message: "対象は締めてあります。" },
  "not_found:sample": { status: 404, message: "対象が見つかりません。" },
  sample_too_long: {
    status: 400,
    message: (params: Readonly<{ limit: number }>) =>
      `${params.limit} 文字以内で入力してください。`,
  },
  sample_conflict: {
    status: 409,
    message: "ほかの人が先に変えました。",
    body: (params: Readonly<{ revision: number }>) => ({ current_revision: params.revision }),
  },
  sample_retry: { status: 503, message: "しばらく待ってください。", body: { retryable: true } },
} as const satisfies ErrorCatalog

type SampleErrorKey = keyof typeof SAMPLE_ERRORS

class SampleError<K extends SampleErrorKey = SampleErrorKey> extends CatalogError<
  typeof SAMPLE_ERRORS,
  K
> {
  constructor(key: K, ...args: ErrorCatalogArgs<(typeof SAMPLE_ERRORS)[K]>) {
    super("SampleError", SAMPLE_ERRORS, key, args)
  }
}

test("catalog errors take status and message from the catalog row and name the key", () => {
  const cause = new Error("write failed")
  const error = new SampleError("sample_locked", { cause })

  expect(error).toBeInstanceOf(ApplicationError)
  expect(error).toMatchObject({
    body: { error: "sample_locked", message: "対象は締めてあります。" },
    cause,
    key: "sample_locked",
    layer: "application",
    name: "SampleError(sample_locked)",
    params: undefined,
    status: 423,
  })
})

test("catalog keys with a scene answer with the code before the colon", () => {
  expect(new SampleError("not_found:sample")).toMatchObject({
    body: { error: "not_found", message: "対象が見つかりません。" },
    key: "not_found:sample",
    name: "SampleError(not_found:sample)",
    status: 404,
  })
})

test("catalog rows build the message and extra body fields from the params", () => {
  expect(new SampleError("sample_too_long", { limit: 20 })).toMatchObject({
    body: { error: "sample_too_long", message: "20 文字以内で入力してください。" },
    params: { limit: 20 },
    status: 400,
  })
  expect(new SampleError("sample_conflict", { revision: 3 }).body).toEqual({
    error: "sample_conflict",
    message: "ほかの人が先に変えました。",
    current_revision: 3,
  })
  expect(new SampleError("sample_retry").body).toEqual({
    error: "sample_retry",
    message: "しばらく待ってください。",
    retryable: true,
  })
})

test("catalog rows that take params keep the cause from the options after the params", () => {
  const cause = new Error("stale")
  expect(new SampleError("sample_conflict", { revision: 1 }, { cause }).cause).toBe(cause)
})
