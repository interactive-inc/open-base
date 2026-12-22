import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 探す相手。社外の人物か組織。 */
export type ShareholderLinkedSubject =
  | Readonly<{ type: "person"; person_id: string }>
  | Readonly<{ type: "organization"; organization_id: string }>

type Props = Readonly<{
  subject: ShareholderLinkedSubject
}>

/**
 * 社外の人物か組織に今結び付いている株主名簿の記載の識別子と、結び付けの版を読む。個人情報の請求の対応が、本人の
 * 記載を探すための公開の読み取り。名簿の記載の中身は返さず、氏名や住所の一致では探さない。結び付けを外した記載は
 * 返さない。
 */
export class ReadShareholdersLinkedTo {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const latest = alias(links, "latest")
    const expected =
      props.subject.type === "person"
        ? sql`json_object('type', 'person', 'person_id', ${props.subject.person_id})`
        : sql`json_object('type', 'organization', 'organization_id', ${props.subject.organization_id})`
    // D1の結果はDrizzleの写像を通らないので、行は表の列名で読む。
    const result = (
      await this.c.env.DB.batch<{ record_id: string; revision: number }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ record_id: links.recordId, revision: links.revision })
            .from(links)
            .where(
              and(
                sql`json_extract(${links.snapshotJson}, '$.subject') = ${expected}`,
                eq(
                  links.revision,
                  new QueryBuilder()
                    .select({ revision: sql<number>`max(${latest.revision})` })
                    .from(latest)
                    .where(eq(latest.recordId, links.recordId)),
                ),
              ),
            )
            .orderBy(links.recordId)
            .limit(1000),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results ?? []).map((row) => ({
      shareholder_id: row.record_id,
      link_revision: row.revision,
    }))
  }
}
