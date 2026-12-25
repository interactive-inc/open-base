import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { request } from "node:http"
import { promisify } from "node:util"
import { createAttachmentUpload } from "@tests/system/create-attachment-upload.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { createSystemExternalAccessToken } from "@tests/system/create-system-external-access-token.test-support"
import { createSystemIdentityTestKey } from "@tests/system/create-system-identity-test-key.test-support"
import { startProductWorker } from "@tests/system/start-product-worker.test-support"
import { beforeAll, expect, test } from "vitest"

const origin = "https://base.localhost"
const issuer = "https://identity.example.com"
const accountId = "4f810255-55d5-43c8-b43f-2df5e7bf5a3c"
const mebibyte = 1024 * 1024
const content = new Uint8Array(3 * mebibyte + 5).map((_, index) => index * 31 + (index >> 10))

async function start() {
  const key = await createSystemIdentityTestKey()
  const worker = await startProductWorker({
    API_ORIGIN: origin,
    ACCESS_MODE: "local",
    COMPANY_TIME_ZONE: "Asia/Tokyo",
    IDENTITY_ACCESS_TOKEN_ISSUER: issuer,
    IDENTITY_ACCESS_TOKEN_AUDIENCE: `${origin}/api`,
    IDENTITY_JWKS: key.jwks,
    JWT_SECRET: "test-only-credential-for-attachment-test",
    AUDIT_HMAC_SECRET: "test-only-audit-key-for-attachment-test",
    ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
    ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
  })

  await worker.database.batch([
    worker.database
      .prepare(
        "INSERT INTO system_accounts (id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,0,0)",
      )
      .bind(accountId),
    worker.database
      .prepare(
        "INSERT INTO system_identity_bindings (id,account_id,provider,subject,created_at,activated_at) VALUES (?1,?2,'oidc','known',0,0)",
      )
      .bind(crypto.randomUUID(), accountId),
  ])

  const authorization = `Bearer ${await createSystemExternalAccessToken({
    signingKey: key.signingKey,
    keyId: key.keyId,
    now: new Date(),
    subject: "known",
    issuer,
    audience: `${origin}/api`,
    claims: { email: "you@example.com", email_verified: true, name: "Example" },
  })}`

  return { ...worker, headers: { authorization } }
}

let product: Awaited<ReturnType<typeof start>>

beforeAll(async () => {
  product = await start()

  return () => product.dispose()
})

function urlOf(path: string): string {
  return new URL(`/api${path}`, product.url).href
}

async function upload(bytes: Uint8Array<ArrayBuffer>) {
  const response = await fetch(
    ...createAttachmentUpload(
      urlOf("/system/attachments"),
      { name: "recording.mov", type: "video/quicktime", content: bytes },
      product.headers,
    ),
  )

  expect(response.status).toBe(201)

  return (await response.json()) as { id: string; sha256: string; byte_size: number }
}

/** curl で受け取った時の、終了コードと受け取った量。 */
async function curl(path: string) {
  const args = ["-sS", "-o", "/dev/null", "-w", "%{http_code} %{size_download}", "--compressed"]

  return promisify(execFile)("curl", [
    ...args,
    "-H",
    `authorization: ${product.headers.authorization}`,
    urlOf(path),
  ]).then(
    (result) => ({ code: 0, output: result.stdout }),
    (error: { code: number; stdout: string }) => ({ code: error.code, output: error.stdout }),
  )
}

test("要求の本体の上限を超える添付も、流したまま預かり、同じ内容で返す", async () => {
  const stored = await upload(content)

  expect(stored).toMatchObject({
    sha256: createHash("sha256").update(content).digest("hex"),
    byte_size: content.byteLength,
  })
  expect((await product.bucket.head(`att/${stored.id}`))?.size).toBe(content.byteLength + 4 * 28)

  const whole = await fetch(urlOf(`/system/attachments/${stored.id}`), { headers: product.headers })

  expect(whole.status).toBe(200)
  expect(whole.headers.get("content-length")).toBe(String(content.byteLength))
  expect(
    createHash("sha256")
      .update(await whole.bytes())
      .digest("hex"),
  ).toBe(stored.sha256)

  const part = await fetch(urlOf(`/system/attachments/${stored.id}`), {
    headers: { ...product.headers, range: `bytes=${mebibyte - 2}-${mebibyte + 1}` },
  })

  expect(part.status).toBe(206)
  expect(part.headers.get("content-range")).toBe(
    `bytes ${mebibyte - 2}-${mebibyte + 1}/${content.byteLength}`,
  )
  expect(await part.bytes()).toEqual(content.slice(mebibyte - 2, mebibyte + 2))
  expect(await curl(`/system/attachments/${stored.id}`)).toEqual({
    code: 0,
    output: `200 ${content.byteLength}`,
  })
})

test("送っている途中で切れた本体は残さず、添付を取り出せないままにする", async () => {
  const sending = request(urlOf("/system/attachments?file_name=cut.mov"), {
    method: "POST",
    headers: { ...product.headers, "content-length": content.byteLength },
  })
  sending.on("error", () => undefined)
  await new Promise((resolve) => sending.write(content.subarray(0, 2 * mebibyte), resolve))

  const find = () =>
    product.database
      .prepare("SELECT id, status FROM system_attachments WHERE file_name = 'cut.mov'")
      .first<{ id: string; status: string }>()

  await expect.poll(find).toMatchObject({ status: "uploading" })
  sending.destroy()
  await new Promise((resolve) => setTimeout(resolve, 200))

  const attachment = await find()

  expect(attachment?.status).toBe("uploading")
  expect(await product.bucket.head(`att/${attachment?.id}`)).toBeNull()

  const response = await fetch(urlOf(`/system/attachments/${attachment?.id}`), {
    headers: product.headers,
  })

  expect(response.status).toBe(404)
})

test("保存に失敗したら、冪等キーがあっても、読み終えた本体で実行し直さずに失敗を返す", async () => {
  await product.database
    .prepare(
      "CREATE TRIGGER refuse_completion BEFORE UPDATE OF status ON system_attachments WHEN NEW.status = 'pending' BEGIN SELECT RAISE(ABORT, 'refused'); END",
    )
    .run()

  const response = await fetch(
    ...createAttachmentUpload(
      urlOf("/system/attachments"),
      { name: "refused.mov", type: "video/quicktime", content },
      { ...product.headers, "idempotency-key": crypto.randomUUID() },
    ),
  )
  await product.database.prepare("DROP TRIGGER refuse_completion").run()

  expect(response.status).toBe(500)
  expect(await response.json()).toMatchObject({ code: "attachment_save_failed" })

  const attachments = await product.database
    .prepare("SELECT status FROM system_attachments WHERE file_name = 'refused.mov'")
    .all()

  expect(attachments.results).toEqual([{ status: "uploading" }])
})

test("返している途中で壊れていると分かった本体は、受け取った側が失敗と分かる", async () => {
  const stored = await upload(content)
  const object = await product.bucket.get(`att/${stored.id}`)
  const broken = new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer())
  const at = 2 * (mebibyte + 28) + 100
  broken[at] = (broken[at] ?? 0) ^ 1
  await product.bucket.put(`att/${stored.id}`, broken)

  const response = await fetch(urlOf(`/system/attachments/${stored.id}`), {
    headers: product.headers,
  })

  expect(response.status).toBe(200)
  await expect(response.bytes()).rejects.toThrow()

  // 18 は、見出しの大きさより短い応答で終わったことを表す。
  const received = await curl(`/system/attachments/${stored.id}`)

  expect(received.code).toBe(18)
  expect(received.output).toBe(`200 ${2 * mebibyte}`)
})

test("最初のかたまりから壊れている本体は、返し始めずに断る", async () => {
  const stored = await upload(content)
  await product.bucket.put(`att/${stored.id}`, new Uint8Array(content.byteLength + 4 * 28))

  const response = await fetch(urlOf(`/system/attachments/${stored.id}`), {
    headers: product.headers,
  })

  expect(response.status).toBe(404)
  expect(await response.json()).toMatchObject({ code: "attachment_decrypt_failed" })
})
