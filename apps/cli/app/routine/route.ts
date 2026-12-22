import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base routine definitions list [--slug <slug> --tag <tag> --revision <n>]
base routine definitions save --data <definition.json>
base routine definitions delete --slug <slug> --expected-revision <n> [--with-runs true]   定義を全revisionごと削除（実行履歴のある定義は --with-runs true のときだけ実行履歴ごと削除）
base routine definitions replace --slug <slug> --expected-revision <n> --target-slug <slug> --target-expected-revision <n>   実行履歴を全て移す先の定義の最新revisionへ移し、元の定義を削除
base routine runs record --data <run.json>
base routine runs delete --id <uuid> --reporter-account-id <uuid>   訂正されていない実行履歴を一件削除
base routine runs list [--slug <slug> --agent-id <uuid> --tag <tag> --since <utc>]
base routine runs list --reference-kind <kind> --reference-id <id>`

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().optional(),
      slug: z.string().optional(),
      "agent-id": z.string().uuid().optional(),
      tag: z.string().optional(),
      revision: z.coerce.number().int().positive().optional(),
      "expected-revision": z.coerce.number().int().positive().optional(),
      "with-runs": z.enum(["true", "false"]).optional(),
      "target-slug": z.string().optional(),
      "target-expected-revision": z.coerce.number().int().positive().optional(),
      id: z.uuid().optional(),
      "reporter-account-id": z.uuid().optional(),
      since: z.string().optional(),
      "reference-kind": z.string().optional(),
      "reference-id": z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      offset: z.coerce.number().int().min(0).optional(),
    }),
  ),
  async (c) => {
    const flags = c.req.valid("json")
    const resource = c.req.param("resource")
    const operation = c.req.param("operation")
    if (flags.help || !resource) {
      return c.text(help)
    }
    if (resource !== "definitions" && resource !== "runs") {
      throw new UsageError(help)
    }
    const path = `/work/routines/${resource}`
    const {
      data,
      help: _,
      "agent-id": agent_id,
      "reference-kind": reference_kind,
      "reference-id": reference_id,
      "expected-revision": expected_revision,
      "with-runs": with_runs,
      "target-slug": target_slug,
      "target-expected-revision": target_expected_revision,
      "reporter-account-id": reporter_account_id,
      id,
      ...rest
    } = flags
    if (
      ((resource === "definitions" && operation === "save") ||
        (resource === "runs" && operation === "record")) &&
      data &&
      Object.keys(flags).length === 1
    ) {
      const json = await readJsonObjectFile(data)
      return c.text(JSON.stringify(await api(path, { method: "POST", json }), null, 2))
    }
    if (resource === "definitions" && operation === "delete") {
      // 実行履歴のある定義は --with-runs true のときだけ消す。見ていた版を渡し、その間に変わっていればAPIが断る。
      if (
        flags.slug === undefined ||
        expected_revision === undefined ||
        Object.keys(flags).length !== (with_runs === undefined ? 2 : 3)
      ) {
        throw new UsageError(help)
      }
      return c.text(
        JSON.stringify(
          await api(`${path}/${encodeURIComponent(flags.slug)}`, {
            method: "DELETE",
            query: { expected_revision, with_runs },
          }),
          null,
          2,
        ),
      )
    }
    if (resource === "definitions" && operation === "replace") {
      // 両方の定義の見ていた版を渡し、その間に変わっていればAPIが断る。
      if (
        flags.slug === undefined ||
        expected_revision === undefined ||
        target_slug === undefined ||
        target_expected_revision === undefined ||
        Object.keys(flags).length !== 4
      ) {
        throw new UsageError(help)
      }
      return c.text(
        JSON.stringify(
          await api(`${path}/${encodeURIComponent(flags.slug)}/replacement`, {
            method: "POST",
            json: { expected_revision, target_slug, target_expected_revision },
          }),
          null,
          2,
        ),
      )
    }
    if (resource === "runs" && operation === "delete") {
      if (
        id === undefined ||
        reporter_account_id === undefined ||
        Object.keys(flags).length !== 2
      ) {
        throw new UsageError(help)
      }
      return c.text(
        JSON.stringify(
          await api(`${path}/${encodeURIComponent(id)}`, {
            method: "DELETE",
            query: { reporter_account_id },
          }),
          null,
          2,
        ),
      )
    }
    if (
      operation !== "list" ||
      data !== undefined ||
      expected_revision !== undefined ||
      with_runs !== undefined ||
      target_slug !== undefined ||
      target_expected_revision !== undefined ||
      id !== undefined ||
      reporter_account_id !== undefined
    ) {
      throw new UsageError(help)
    }
    return c.text(
      JSON.stringify(
        await api(path, { query: { ...rest, agent_id, reference_kind, reference_id } }),
        null,
        2,
      ),
    )
  },
)
