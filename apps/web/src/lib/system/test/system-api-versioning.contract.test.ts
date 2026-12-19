import { sourceFiles, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"
import { negotiateSystemProblemDetails } from "@/lib/system/problem-details/lib/negotiate-system-problem-details"
import { systemRouteManifest } from "@/lib/system/route-manifest"

const VERSION_SEGMENT = /(?:^|[/.])v\d+(?:$|[/.])/u

function negotiate(accept: string | null) {
  return negotiateSystemProblemDetails({
    accept,
    status: 409,
    code: "conflict",
    detail: "The resource changed.",
    sourceBody: { error: "conflict" },
  })
}

describe("System API versioning contract", () => {
  test("URLとroute fileにversionの区切りを含めない", () => {
    const routeFiles = [...sourceFiles("apps/web/src/routes/system.*.ts")].map((file) =>
      file.slice("apps/web/src/routes/".length),
    )

    expect(
      systemRouteManifest.map((route) => route.path).filter((path) => VERSION_SEGMENT.test(path)),
    ).toEqual([])
    expect(routeFiles.filter((file) => VERSION_SEGMENT.test(file))).toEqual([])
  })

  test("新しい表現は明示的に選んだrequestだけへ返し、既定の表現を変えない", () => {
    for (const accept of [
      null,
      "*/*",
      "application/json",
      "application/*",
      "application/problem+json;q=0",
      'application/problem+json;profile="x"',
    ]) {
      expect(negotiate(accept)).toBeNull()
    }
    expect(negotiate("application/json, application/problem+json;q=0.5")).toMatchObject({
      status: 409,
      code: "conflict",
    })
  })

  test("表現の選択はinterface層に置き、applicationとdomainへ持ち込まない", () => {
    const files = ["application", "domain"].flatMap((layer) =>
      [...sourceFiles("packages/core/src/contexts/system/*/" + layer + "/**/*.ts")].filter(
        (file) => !file.endsWith(".test.ts"),
      ),
    )

    expect(
      files.filter((file) => /problem\+json|problem-details/iu.test(sourceText(file))),
    ).toEqual([])
  })
})
