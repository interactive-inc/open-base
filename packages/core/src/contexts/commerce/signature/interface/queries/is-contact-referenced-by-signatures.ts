import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { signatureRevisions as signatures } from "@open-base/core/database/schema/commerce/signature"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ contactId: string }>

/** 署名の記録のどれかの版が、連絡先を宛先にしているか。 */
export class IsContactReferencedBySignatures {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${signatures} signature, json_each(signature.snapshot_json, '$.signers') signer
        WHERE json_extract(signer.value, '$.contact.id') = ${props.contactId})`,
    )
  }
}
