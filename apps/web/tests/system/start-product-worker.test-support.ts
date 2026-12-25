import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import {
  LOCAL_D1_WORKER_SCRIPT,
  createLocalD1FetchClient,
} from "@tests/system/local-d1-fetch-client.test-support"
import { splitSqlStatements } from "@tests/system/split-sql-statements.test-support"
import { startRuntime } from "@tests/system/start-local-d1.test-support"
import { Miniflare } from "miniflare"
import { build } from "vite"
import { z } from "zod"

const web = resolve(import.meta.dirname, "../..")
const DATABASE_ID = "product-worker-test"

const zConfig = z.object({
  compatibility_date: z.string(),
  compatibility_flags: z.array(z.string()),
})

/** 製品のWorkerを、配備と同じ一つのmoduleにまとめる。 */
async function bundle(directory: string): Promise<string> {
  await build({
    configFile: false,
    logLevel: "error",
    resolve: { alias: { "@": join(web, "src"), "@tests": join(web, "tests") } },
    build: {
      lib: {
        entry: join(web, "tests/system/product-worker-entry.test-support.ts"),
        formats: ["es"],
        fileName: () => "worker.js",
      },
      outDir: directory,
      minify: false,
      rolldownOptions: {
        external: [/^node:/, /^cloudflare:/],
        output: { codeSplitting: false },
      },
    },
  })

  return readFileSync(join(directory, "worker.js"), "utf8")
}

/**
 * 製品のWorkerを、本物の実行環境（workerd）とローカルのD1、R2で動かす。流れの大きさや途中の失敗のように、Nodeの試験では
 * 確かめられないことに使う。DBへは、試験の側からもう一つのWorkerを通して同じD1を読み書きする。
 */
export async function startProductWorker(vars: Readonly<Record<string, string>>) {
  const scratch = mkdtempSync(join(tmpdir(), "product-worker-test-"))
  const script = await bundle(scratch)
  const config = zConfig.parse(JSON.parse(readFileSync(join(web, "wrangler.local.json"), "utf8")))
  const { runtime } = await startRuntime(() => join(scratch, crypto.randomUUID()), {
    create: (persist) =>
      new Miniflare({
        resourcePersistencePath: persist,
        workers: [
          {
            name: "database",
            modules: true,
            script: LOCAL_D1_WORKER_SCRIPT,
            d1Databases: { DB: DATABASE_ID },
          },
          {
            name: "product",
            modules: [{ type: "ESModule", path: "worker.js", contents: script }],
            compatibilityDate: config.compatibility_date,
            compatibilityFlags: config.compatibility_flags,
            bindings: vars,
            d1Databases: { DB: DATABASE_ID },
            r2Buckets: { ATTACHMENTS: "attachments" },
            unsafeDirectSockets: [{ host: "127.0.0.1", port: 0 }],
          },
        ],
      }),
  })
  const database = createLocalD1FetchClient(runtime, "DB")

  for (const file of readdirSync(CORE_MIGRATIONS_DIRECTORY).sort()) {
    if (file.endsWith(".sql")) {
      await database.batch(
        splitSqlStatements(readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")).map(
          (statement) => database.prepare(statement),
        ),
      )
    }
  }

  return {
    url: await runtime.unsafeGetDirectURL("product"),
    database,
    bucket: await runtime.getR2Bucket("ATTACHMENTS", "product"),
    dispose: async () => {
      await runtime.dispose()
      rmSync(scratch, { recursive: true, force: true })
    },
  }
}
