import { connectStdio } from "../../lib/stdio"
import { uploadAttachment } from "./upload-attachment"
import { localClient } from "./local-client"

await connectStdio(localClient, uploadAttachment)
