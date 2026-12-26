import { z } from "zod"

/** ファイルを付けられる記録。種類を足すときは、有無と権限を確かめる `file-link-owners.ts` にも足す。 */
export const fileLinkSchema = z.strictObject({
  type: z.enum([
    "activity",
    "organization",
    "person",
    "lead",
    "opportunity",
    "quotation",
    "contract",
    "purchase",
    "project",
    "campaign",
    "equipment",
    "screening",
  ]),
  id: z.uuid().lowercase(),
})
