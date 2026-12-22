import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import type { PersonDeletionReferences } from "@open-base/core/external/person/application/delete-person"
import { RequirePartyUnreferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/require-party-unreferenced-by-affiliations"
import { RequireOwnerUnreferencedByContacts } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced-by-contacts"
import { RequireSubjectUnreferencedByCounterparties } from "@open-base/core/external/counterparty/interface/queries/require-subject-unreferenced-by-counterparties"
import { RequireExternalUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced-by-inquiries"
import { RequirePartyUnreferencedByPrivacyRecords } from "@open-base/core/compliance/privacy/interface/queries/require-party-unreferenced-by-privacy-records"
import { RequirePartyUnreferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/require-party-unreferenced-by-shareholders"

/**
 * 社外の人物の主体。在籍と権限をSystemとCompanyで確かめる。人物の参照の権限を、変更とメモの読み書きの前提にし、
 * 個人情報のメモの書き込みにはメモを読む権限も求める。人物を消すときは、所属、連絡先、取引先、問い合わせ、個人情報の
 * 請求、株主名簿の公開の文で、どの版もその人物を指していないことを削除と同じバッチで確かめる。
 */
export class PersonReferences {
  constructor(private readonly c: Context) {}
  get deletion(): PersonDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => {
        const person = { type: "person", id } as const
        return [
          new RequirePartyUnreferencedByAffiliations(this.c).execute(person),
          new RequireOwnerUnreferencedByContacts(this.c).execute(person),
          new RequireSubjectUnreferencedByCounterparties(this.c).execute(person),
          new RequireExternalUnreferencedByInquiries(this.c).execute(person),
          new RequirePartyUnreferencedByPrivacyRecords(this.c).execute(person),
          new RequirePartyUnreferencedByShareholders(this.c).execute(person),
        ]
      },
    }
  }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function personFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
