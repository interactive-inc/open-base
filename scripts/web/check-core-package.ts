import { execFileSync } from "node:child_process"
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import process from "node:process"
import { publint } from "publint"
import ts from "typescript"
import { z } from "zod"

const CORE_ROOT = resolve(import.meta.dirname, "../../packages/core")

const exportTargetSchema = z.union([
  z.string(),
  z.strictObject({ types: z.string(), import: z.string() }),
])

const packedPackageSchema = z.object({
  name: z.string().min(1),
  private: z.boolean().optional(),
  exports: z.record(z.string(), exportTargetSchema),
  dependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional(),
})

type PackedPackage = z.infer<typeof packedPackageSchema>

/** 参照の先頭からpackage名を取り出す。`@scope/name/...` は二つ目の区切りまで。 */
function packageNameOf(specifier: string): string {
  const parts = specifier.split("/")
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

/** exports の `./分類/*` に当てはめ、型か実行時の解決先を返す。当てはまらなければnull。 */
function resolveSelfReference(
  pkg: PackedPackage,
  subpath: string,
  condition: "types" | "import",
): string | null {
  // 当てはまる鍵が複数あれば、長い鍵が勝つ。
  const entries = Object.entries(pkg.exports).sort(([a], [b]) => b.length - a.length)
  for (const [key, target] of entries) {
    const path = typeof target === "string" ? target : target[condition]
    if (!key.endsWith("*")) {
      if (key === subpath) {
        return path
      }
      continue
    }
    const prefix = key.slice(0, -1)
    if (subpath.startsWith(prefix)) {
      return path.replace("*", subpath.slice(prefix.length))
    }
  }
  return null
}

function inspectSpecifier(
  pkg: PackedPackage,
  packageDir: string,
  file: string,
  specifier: string,
): string | null {
  const declaration = file.endsWith(".d.ts")
  if (specifier.startsWith(".")) {
    const target = resolve(dirname(file), specifier)
    const resolved = declaration ? target.replace(/\.js$/, ".d.ts") : target
    return existsSync(resolved) ? null : `解決できない相対参照です: ${specifier}`
  }
  if (specifier.startsWith(`${pkg.name}/`)) {
    const subpath = `./${specifier.slice(pkg.name.length + 1)}`
    const target = resolveSelfReference(pkg, subpath, declaration ? "types" : "import")
    if (target === null) {
      return `exports に無い自己参照です: ${specifier}`
    }
    return existsSync(resolve(packageDir, target))
      ? null
      : `自己参照の解決先が配布物にありません: ${specifier}`
  }
  const name = packageNameOf(specifier)
  if (pkg.dependencies?.[name] !== undefined || pkg.peerDependencies?.[name] !== undefined) {
    return null
  }
  return `依存に宣言していない参照です: ${specifier}`
}

/** 展開した配布物の構成と、出力したJSと型定義の参照を確かめる。 */
export function inspectCorePackage(packageDir: string): ReadonlyArray<string> {
  const pkg = packedPackageSchema.parse(
    JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")),
  )
  const violations: string[] = []
  if (pkg.private === true) {
    violations.push("package.json: private のままです")
  }

  for (const [key, target] of Object.entries(pkg.exports)) {
    for (const path of typeof target === "string" ? [target] : Object.values(target)) {
      if (path.startsWith("./src/") || path.endsWith(".ts") !== path.endsWith(".d.ts")) {
        violations.push(`package.json: exports ${key} が配布しないsrcを指しています: ${path}`)
      } else if (
        path.startsWith("./dist/") &&
        !existsSync(join(packageDir, path.split("*")[0] ?? path))
      ) {
        violations.push(`package.json: exports ${key} の先が配布物にありません: ${path}`)
      }
    }
  }

  const files = globSync("**/*", { cwd: packageDir, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(packageDir, join(entry.parentPath, entry.name)))
    .sort()
  for (const file of files) {
    if (file.startsWith("src/") || /\.test(?:-support)?\./.test(file)) {
      violations.push(`${file}: 配布物にsrcかテストが含まれています`)
    }
  }
  if (!files.includes("migrations/meta/_journal.json")) {
    violations.push("migrations/meta/_journal.json: 配布物にmigrationがありません")
  }

  for (const file of files.filter((name) => /^dist\/.*\.(?:js|d\.ts)$/.test(name))) {
    const path = join(packageDir, file)
    const info = ts.preProcessFile(readFileSync(path, "utf8"), true, true)
    const specifiers = [...info.importedFiles, ...info.typeReferenceDirectives].map(
      (reference) => reference.fileName,
    )
    for (const specifier of new Set(specifiers)) {
      const violation = inspectSpecifier(pkg, packageDir, path, specifier)
      if (violation !== null) {
        violations.push(`${file}: ${violation}`)
      }
    }
  }
  return violations
}

/** coreを `pnpm pack` で固め、展開した配布物を検査する。prepack が `vp pack` でdistを作る。 */
async function checkCorePackage(): Promise<ReadonlyArray<string>> {
  const destination = mkdtempSync(join(tmpdir(), "core-package-"))
  try {
    execFileSync("pnpm", ["pack", "--pack-destination", destination], {
      cwd: CORE_ROOT,
      stdio: ["ignore", "ignore", "inherit"],
    })
    const tarball = readdirSync(destination).find((name) => name.endsWith(".tgz"))
    if (tarball === undefined) {
      return ["pnpm pack がtarballを作りませんでした"]
    }
    execFileSync("tar", ["-xzf", join(destination, tarball), "-C", destination])
    const packageDir = join(destination, "package")
    const violations = [...inspectCorePackage(packageDir)]
    // `vp pack --publint` は100文字を超える経路のtarballを読めないため、展開した物を渡す。
    const { messages } = await publint({ pkgDir: packageDir, pack: false, strict: true })
    for (const message of messages) {
      violations.push(`publint: ${message.code} ${message.path.join(".")}`)
    }
    return violations
  } finally {
    rmSync(destination, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const violations = await checkCorePackage()
  for (const violation of violations) {
    console.error(violation)
  }
  if (violations.length > 0) {
    process.exit(1)
  }
  console.log("core package: ok")
}
