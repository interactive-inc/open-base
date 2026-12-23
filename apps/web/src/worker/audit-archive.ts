import { receiveAudit } from "@/worker/receive-audit"

// 独立した非公開の保管用 Worker。業務側には署名鍵と保管先の権限を渡さない。
export default {
  async fetch(request: Request, env: { ARCHIVE: R2Bucket; SIGNING_KEY: string }) {
    const key = await crypto.subtle.importKey(
      "jwk",
      JSON.parse(env.SIGNING_KEY),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    )
    return receiveAudit(
      request,
      {
        get: async (id) => (await env.ARCHIVE.get(id))?.text() ?? null,
        create: async (id, data) =>
          !!(await env.ARCHIVE.put(id, data, { onlyIf: { etagDoesNotMatch: "*" } })),
      },
      key,
    )
  },
}
