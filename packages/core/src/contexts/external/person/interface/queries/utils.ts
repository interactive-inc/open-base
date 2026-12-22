import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"

export const personRevision = (id: string, revision: number) =>
  new QueryBuilder()
    .select({ one: sql<number>`1` })
    .from(people)
    .where(and(eq(people.recordId, id), eq(people.revision, revision)))
