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

/** 業務の記録に付けるファイル。本体は返さず、取り出すURLは `get_record_attachment_url` が示す。 */
export function registerFileTools(server: McpServer) {
  server.tool(
    "list_files",
    "Search the latest versions of files on records you can read. Pass search for part of the title or file name, link for one record (most recently linked first), or folder for one exact slash-separated classification. Combine these filters. With link or folder, content searches UTF-8 text/* bodies up to 256 KiB. Each page audits and checks up to four candidates, so follow next_offset even on empty pages. For one file pass only id, optionally with history to read all versions. Each version has its title, attachment ID, SHA-256, file name, type, size, who saved it and when. links are the records the file is on now, but only of the kinds you can read. An inaccessible ID returns 404. Use get_record_attachment_url with kind file for the URL of a version. Originals of contracts, evidence of expenses and evidence of tasks belong to those records and are not listed here. Reads record only IDs and revisions in the audit.",
    {
      link: fileLinkSchema.optional(),
      folder: fileInputSchema.shape.folder.unwrap().unwrap().optional(),
      content: z.string().trim().min(1).max(255).optional(),
      search: z.string().trim().min(1).optional(),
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
    "save_file",
    "Put a file on business records, replace it with a new version, or correct its title, only with explicit user intent. Upload the content first; send the attachment ID, SHA-256, file name, type and size exactly as the upload returned them. Expected revision 0 creates the file and needs links, the records to put it on, at least one. After that, leave links out and use link_file and unlink_file. To replace the content, send the new attachment with the revision from a fresh read; earlier versions stay and can still be opened. Set folder to a slash-separated classification or null to clear it. Set visibility to all to require read access to every linked record for every version, or any for the default. Repeat an existing folder or all restriction on updates. To change only the title or these settings, send the attachment of the latest version again. Only an attachment you uploaded and have not used on any record is accepted, so to go back to an earlier version, download it and upload it again. Creating needs the right to change every record in links; a later version needs it for every record the file is on. After a 409 read again. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: fileInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "link_file",
    "Put an existing file on one more record, only with explicit user intent, for example on the customer as well as on the opportunity. With visibility any, readers of that record gain access to all versions. With all, readers must also read the new record and linking requires write access to every linked record. Replacing or deleting the file then also needs the right to change that record. Needs the right to change the record. A file already on it stays as it is.",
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
    "unlink_file",
    "Take a file off one record, only with explicit user intent. The file and its versions stay on its other records. With visibility all, removing a link may widen readership and requires write access to every linked record. The last record cannot be taken off. Needs the right to change the record. A file already off it stays as it is.",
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
    "delete_file",
    "Delete a file with all its versions from every record it is on. This cannot be undone. Contract originals remain available on their contract revisions. Erasing stored attachment bytes requires a separate approved procedure. To take it off only one record use unlink_file. Use only with explicit user intent. Needs the right to change every record the file is on. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log without the title or the file name.",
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
