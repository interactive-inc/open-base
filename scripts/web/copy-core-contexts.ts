import { createHash } from "node:crypto"
import {
  existsSync,
  globSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import process from "node:process"
import { DatabaseSync } from "node:sqlite"
import { parseArgs } from "node:util"
import { z } from "zod"
import corePackage from "../../packages/core/package.json"
import { isCorePackageSpecifier, toCoreSourceSpecifier } from "./core-specifier"
import { readModuleReferences } from "./module-references"
import { executeSql } from "./sql-statements"

const SOURCE_ROOT = resolve(import.meta.dirname, "../../packages/core/src")
const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")

const manifestSchema = z.object({
  package: z.string(),
  version: z.string(),
  entries: z.array(z.string()),
  files: z.record(z.string(), z.string()),
  /** 写す先の中に書いた表のSQL。SQLを書いていない写しには無い。 */
  tables: z.record(z.string(), z.string()).optional(),
})

const schemaObjectSchema = z.object({
  type: z.enum(["table", "index", "trigger", "view"]),
  name: z.string(),
  table: z.string(),
  sql: z.string(),
})

type Manifest = z.infer<typeof manifestSchema>
type SchemaObject = z.infer<typeof schemaObjectSchema>

const sha256 = (content: Buffer) => createHash("sha256").update(content).digest("hex")

/** 入口のファイルと、そこからimportで届くファイル。試験と試験の補助は含めない。 */
function collectSources(entries: ReadonlyArray<string>): ReadonlyMap<string, Buffer> {
  const sources = globSync("**/*.ts", { cwd: SOURCE_ROOT }).filter(
    (file) => !/\.test(?:-support)?\.ts$/.test(file),
  )
  const collected = new Map<string, Buffer>()
  const pending = entries.flatMap((entry) => {
    const files = sources.filter((file) => file === entry || file.startsWith(`${entry}/`))
    if (files.length === 0) {
      throw new Error(`packages/core/src に無い入口です: ${entry}`)
    }
    return files
  })
  for (const file of pending) {
    if (collected.has(file)) {
      continue
    }
    const content = readFileSync(join(SOURCE_ROOT, file))
    collected.set(file, content)

    const { references, unresolved } = readModuleReferences(file, content.toString("utf8"))
    for (const { specifier } of references) {
      if (isCorePackageSpecifier(specifier)) {
        pending.push(`${toCoreSourceSpecifier(specifier).slice("@/".length)}.ts`)
      } else if (/^(?:\.|@\/)/.test(specifier)) {
        throw new Error(`${file}: package名で書かれていない参照はたどれません: ${specifier}`)
      }
    }
    if (unresolved.length > 0) {
      throw new Error(`${file}: ${unresolved.join("、")}`)
    }
  }
  return collected
}

/**
 * 入口と、そこから届くファイルを `<out>/src` へそのまま写し、一覧を `<out>/manifest.json` に書く。
 * 入口を省くと、前に写したときの入口で写し直す。写した先で変わったファイルがあれば、何も書かずに止まる。
 */
export function copyContexts(out: string, entries: ReadonlyArray<string>) {
  const manifestFile = join(out, "manifest.json")
  const previous: Pick<Manifest, "entries" | "files" | "tables"> = existsSync(manifestFile)
    ? manifestSchema.parse(JSON.parse(readFileSync(manifestFile, "utf8")))
    : { entries: [], files: {} }
  const selected = [...new Set(entries.length > 0 ? entries : previous.entries)].sort()
  if (selected.length === 0) {
    throw new Error("写す入口を指定してください")
  }

  const sources = new Map(
    [...collectSources(selected)].map(([file, content]) => [`src/${file}`, content]),
  )
  const files = Object.fromEntries(
    [...sources.keys()].sort().map((file) => [file, sha256(sources.get(file)!)]),
  )
  const removed = Object.keys(previous.files).filter((file) => !sources.has(file))
  const edited = [...sources.keys(), ...removed].filter((file) => {
    if (!existsSync(join(out, file))) {
      return false
    }
    const current = sha256(readFileSync(join(out, file)))
    return current !== previous.files[file] && current !== files[file]
  })
  if (edited.length > 0) {
    throw new Error(
      ["写した先で中身が変わっているファイルがあるため、何も書かずに止めました", ...edited].join(
        "\n",
      ),
    )
  }

  for (const [file, content] of sources) {
    mkdirSync(dirname(join(out, file)), { recursive: true })
    writeFileSync(join(out, file), content)
  }
  for (const file of removed) {
    rmSync(join(out, file), { force: true })
  }
  const manifest: Manifest = {
    package: corePackage.name,
    version: corePackage.version,
    entries: selected,
    files,
    tables: previous.tables,
  }
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)
  return { copied: sources.size, removed }
}

/**
 * 書く場所を中に含む写す先と、その一覧。ほかの用途の `manifest.json` は飛ばして、上のフォルダへたどる。
 * 写しの一覧が壊れているときは、写す先の外と取り違えないように止まる。
 */
function findCopy(file: string) {
  const copied = new RegExp(`"package"\\s*:\\s*"${corePackage.name}"`)
  for (let directory = dirname(file); ; directory = dirname(directory)) {
    const candidate = join(directory, "manifest.json")
    const text = existsSync(candidate) ? readFileSync(candidate, "utf8") : ""
    if (copied.test(text)) {
      try {
        return { root: directory, manifest: manifestSchema.parse(JSON.parse(text)) }
      } catch (cause) {
        throw new Error(`写しの一覧を読めないため、何も書かずに止めました: ${candidate}`, { cause })
      }
    }
    if (directory === dirname(directory)) {
      return null
    }
  }
}

/**
 * 表のSQLを書く。適用済みのmigrationを上書きしないように、既にあるファイルには書かない。
 * 写す先の中に書いたときは中身の要約値を `manifest.json` の `tables` に残し、その場所を返す。外なら残さずに null を返す。
 */
export function writeTables(out: string, sql: string): string | null {
  const file = resolve(out)
  const copy = findCopy(file)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, sql, { flag: "wx" })
  if (copy === null) {
    return null
  }

  const digests = { ...copy.manifest.tables, [relative(copy.root, file)]: sha256(Buffer.from(sql)) }
  const tables = Object.fromEntries(
    Object.keys(digests)
      .filter((name) => existsSync(join(copy.root, name)))
      .sort()
      .map((name) => [name, digests[name]!]),
  )
  const manifestFile = join(copy.root, "manifest.json")
  writeFileSync(manifestFile, `${JSON.stringify({ ...copy.manifest, tables }, null, 2)}\n`)
  return manifestFile
}

/** 全部のmigrationを流した最終の形。 */
export function openFinalSchema(): DatabaseSync {
  const database = new DatabaseSync(":memory:")
  for (const file of readdirSync(MIGRATIONS_ROOT)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    executeSql(database, readFileSync(join(MIGRATIONS_ROOT, file), "utf8"), file)
  }
  return database
}

/** 表、索引、trigger、viewを作った順に読む。 */
export function readSchemaObjects(database: DatabaseSync): ReadonlyArray<SchemaObject> {
  return z.array(schemaObjectSchema).parse(
    database
      .prepare(
        `SELECT type, name, tbl_name AS "table", sql FROM sqlite_master
         WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid`,
      )
      .all(),
  )
}

/**
 * 表の外部キー、triggerとviewの本文が指す表とview。viewを指していれば、そのviewが読む表までたどる。
 * 別名と表の名前を取り違えないように、足りない名前はSQLiteに答えさせる。表の改名はschema全体を読み直すので、
 * 参照先の無いtriggerとviewがあると、その名前を挙げて失敗する。
 */
function readReferences(
  relations: ReadonlyMap<string, SchemaObject>,
  object: SchemaObject,
): ReadonlySet<string> {
  using database = new DatabaseSync(":memory:")
  const references = new Set<string>()
  const create = (item: SchemaObject | undefined) => {
    if (item === undefined) {
      throw new Error(`${object.name} の参照先が最終の形にありません`)
    }
    database.exec(item.sql)
    if (item.type !== "trigger") {
      references.add(item.name)
    }
  }
  database.exec("CREATE TABLE schema_probe (id INTEGER)")
  if (object.type === "trigger") {
    create(relations.get(object.table))
  }
  create(object)
  for (const key of database.prepare("SELECT * FROM pragma_foreign_key_list(?)").all(object.name)) {
    references.add(String(key.table))
  }
  for (;;) {
    try {
      database.exec("ALTER TABLE schema_probe RENAME TO schema_probe_renamed")
      return references
    } catch (cause) {
      const name = /no such table: main\.(\w+)/.exec(String(cause))?.[1]
      if (name === undefined) {
        throw cause
      }
      create(relations.get(name))
    }
  }
}

/**
 * 渡した表と、その表に付く索引とtrigger、その表を読むview、そのviewが読むほかのviewを作るSQL。
 * 指しているほかの表が、渡した表にも `existing`（写す先に既にある表とview）にも無ければ、足りない表を全て挙げて止まる。
 */
export function extractTables(
  schema: DatabaseSync,
  tables: ReadonlyArray<string>,
  existing: ReadonlyArray<string> = [],
): string {
  const all = readSchemaObjects(schema)
  const objects = all.filter((object) => object.type !== "view" || !existing.includes(object.name))
  const relations = new Map(
    all
      .filter((object) => object.type === "table" || object.type === "view")
      .map((object) => [object.name, object]),
  )
  // 写す先に既にあるviewは、読む表が元と違ってよいので、列だけを持つ表として扱い、その先へたどらない。
  for (const view of existing.map((name) => relations.get(name))) {
    if (view?.type === "view") {
      const columns = schema.prepare("SELECT name FROM pragma_table_info(?)").all(view.name)
      const names = columns.map((column) => String(column.name)).join(", ")
      relations.set(view.name, {
        ...view,
        type: "table",
        sql: `CREATE TABLE ${view.name} (${names})`,
      })
    }
  }
  const unknown = [...tables, ...existing].filter((name) => relations.get(name)?.type !== "table")
  if (unknown.length > 0 || tables.length === 0) {
    throw new Error(["最終の形にある表の名前を指定してください", ...unknown].join("\n"))
  }

  const viewReferences = new Map(
    objects
      .filter((object) => object.type === "view")
      .map((view) => [view.name, readReferences(relations, view)]),
  )
  const selected = new Set<SchemaObject>()
  const present = new Set([...tables, ...existing])
  const missing: string[] = []
  const pending = [...tables]
  for (const table of pending) {
    for (const object of objects) {
      const attached =
        object.type === "view"
          ? viewReferences.get(object.name)!.has(table)
          : object.table === table
      if (!attached || selected.has(object)) {
        continue
      }
      selected.add(object)
      const references = object.type === "index" ? [] : readReferences(relations, object)
      for (const name of references) {
        const reference = relations.get(name)
        if (reference?.type === "view") {
          // triggerが読むviewは、そのviewが読む表と一緒に写す先にあるとみなす。
          if (object.type === "view") {
            selected.add(reference)
          }
          continue
        }
        if (!present.has(name)) {
          present.add(name)
          missing.push(name)
          pending.push(name)
        }
      }
    }
  }
  if (missing.length > 0) {
    throw new Error(
      [
        "足りない表があります。一緒に渡すか、写す先に既にあれば --existing で渡してください",
        ...missing.sort(),
      ].join("\n"),
    )
  }
  return `${objects
    .filter((object) => selected.has(object))
    .map((object) => `${object.sql};`)
    .join("\n--> statement-breakpoint\n")}\n`
}

function main(): void {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      existing: { type: "string", multiple: true },
    },
  })
  const command = positionals.shift()
  if (values.out === undefined) {
    throw new Error("--out に出力先を指定してください")
  }
  if (command === "contexts") {
    const { copied, removed } = copyContexts(values.out, positionals)
    console.log(
      [`${copied} ファイルを写しました`, ...removed.map((it) => `消した: ${it}`)].join("\n"),
    )
    return
  }
  if (command !== "tables") {
    throw new Error("contexts か tables を指定してください")
  }

  using schema = openFinalSchema()
  const recorded = writeTables(values.out, extractTables(schema, positionals, values.existing))
  const seeded = positionals.filter(
    (table) => schema.prepare(`SELECT 1 FROM "${table}" LIMIT 1`).get() !== undefined,
  )
  console.log(
    [
      `${positionals.length} 個の表のSQLを書きました`,
      recorded === null
        ? "写す先の外なので、中身の要約値は残していません"
        : `中身の要約値を残しました: ${recorded}`,
      ...seeded.map((table) => `migrationが入れた行はSQLに含みません: ${table}`),
    ].join("\n"),
  )
}

if (import.meta.main) {
  try {
    main()
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : cause)
    process.exit(1)
  }
}
