import type { employedApiFixture } from "@tests/employed-api"

type Api = Awaited<ReturnType<typeof employedApiFixture>>

/** 読んだ版を `expected_revision` に渡して記録を消し、状態と、断ったときの符号を返す。 */
export async function deleteRecord(
  call: Api["call"],
  path: string,
  revision: number,
  asPerson?: Api["fixture"]["people"][number],
) {
  const response = await call(
    `${path}?expected_revision=${revision}`,
    undefined,
    undefined,
    undefined,
    undefined,
    asPerson,
    undefined,
    {},
    "DELETE",
  )
  const body = (await response.json()) as Record<string, unknown>
  return { status: response.status, body, error: body.error as string | undefined }
}
