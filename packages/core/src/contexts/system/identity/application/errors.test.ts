import { ApplicationBadRequestError } from "@open-base/core/system/identity/application/errors"
import { expect, test } from "vitest"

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
