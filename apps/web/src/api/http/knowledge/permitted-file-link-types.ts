import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { fileLinkOwners } from "@/api/http/knowledge/file-link-owners"
import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"

/** 渡した権限で、記録を読めるか、直せる種類。この配備で止めた業務の種類は含めない。 */
export function permittedFileLinkTypes(
  c: Context<HonoEnv>,
  permissionKeys: ReadonlySet<string>,
  action: "read" | "write",
) {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  return fileLinkSchema.shape.type.options.filter(
    (type) =>
      !disabled.includes(type) &&
      fileLinkOwners[type].read.every((key) => permissionKeys.has(key)) &&
      (action === "read" || permissionKeys.has(fileLinkOwners[type].write)),
  )
}
