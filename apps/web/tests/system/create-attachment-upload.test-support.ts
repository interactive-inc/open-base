type File = Readonly<{ name: string; type: string; content: string | Uint8Array<ArrayBuffer> }>

/**
 * 添付を預ける要求の、道と中身。大きさの見出しは、実際に送る時は送る側の部品が付けるが、試験の要求は送らずに渡すので自分で付ける。
 */
export function createAttachmentUpload(
  path: string,
  file: File,
  headers: Readonly<Record<string, string>>,
): [path: string, init: RequestInit] {
  const body =
    typeof file.content === "string" ? new TextEncoder().encode(file.content) : file.content

  return [
    `${path}?file_name=${encodeURIComponent(file.name)}`,
    {
      method: "POST",
      headers: {
        ...headers,
        "content-length": String(body.byteLength),
        ...(file.type === "" ? {} : { "content-type": file.type }),
      },
      body,
    },
  ]
}
