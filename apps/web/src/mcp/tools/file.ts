import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { fileInputSchema } from "@/api/http/knowledge/file-input"
import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const root = "/knowledge/files"
const file = z.uuid().lowercase().describe("File ID")

/** 業務の記録に付けるファイル。本体は返さず、取り出すURLは `record_attachment_url` が示す。 */
export function registerFileTools(server: McpServer) {
  server.tool(
    "file_records",
    "List the files put on a business record, such as a proposal on an opportunity, or read one file. Pass link for the latest version of every file on that record, the one linked last first; or pass id for one file, with history to get all its versions. Pass exactly one of link and id. Each version has its title, attachment ID, SHA-256, file name, type, size, who saved it and when. links are the records the file is on now, but only of the kinds you can read. A file you cannot read answers 404 like one that does not exist. The content is not returned: record_attachment_url with kind file gives the URL of a version. Originals of contracts, evidence of expenses and evidence of tasks belong to those records and are not listed here. Reads record only IDs and revisions in the audit.",
    {
      link: fileLinkSchema.optional(),
      id: file.optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async ({ link, ...query }) =>
      jsonResult(
        await apiRequest(root, {
          query: { ...query, link: link && `${link.type}:${link.id}` },
        }),
      ),
  )
  server.tool(
    "file_save",
    "Put a file on business records, replace it with a new version, or correct its title, only with explicit user intent. Upload the content first; send the attachment ID, SHA-256, file name, type and size exactly as the upload returned them. Expected revision 0 creates the file and needs links, the records to put it on, at least one. After that, leave links out and use file_link and file_unlink. To replace the content, send the new attachment with the revision from a fresh read; earlier versions stay and can still be opened. To change only the title, send the attachment of the latest version again. Only an attachment you uploaded and have not used on any record is accepted, so to go back to an earlier version, download it and upload it again. Creating needs the right to change every record in links; a later version needs it for every record the file is on. After a 409 read again. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: fileInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "file_link",
    "Put an existing file on one more record, only with explicit user intent, for example on the customer as well as on the opportunity. Everyone who can read that record can then read every version of the file, and replacing or deleting the file then also needs the right to change that record. Needs the right to change the record. A file already on it stays as it is.",
    { id: file, link: fileLinkSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ id, link }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}/links/${segment(link.type)}/${segment(link.id)}`, {
          method: "PUT",
        }),
      ),
  )
  server.tool(
    "file_unlink",
    "Take a file off one record, only with explicit user intent. The file and its versions stay on its other records. The last record cannot be taken off: delete the file instead. Needs the right to change the record. A file already off it stays as it is.",
    { id: file, link: fileLinkSchema },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ id, link }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}/links/${segment(link.type)}/${segment(link.id)}`, {
          method: "DELETE",
        }),
      ),
  )
  server.tool(
    "file_delete",
    "Delete a file with all its versions from every record it is on. This cannot be undone. To take it off only one record use file_unlink. Use only with explicit user intent. Needs the right to change every record the file is on. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log without the title or the file name.",
    { id: file, expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
