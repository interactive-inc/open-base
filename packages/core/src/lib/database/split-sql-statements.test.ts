import { inTransaction } from "@open-base/core/lib/database/sqlite-transaction.test-support"
import { DatabaseSync } from "node:sqlite"
import { describe, expect, test } from "vitest"
import { splitSqlStatements } from "@open-base/core/lib/database/split-sql-statements"

describe("SQL migrationの文境界", () => {
  test("文字列・識別子・コメント内のセミコロンで分割しない", () => {
    using database = new DatabaseSync(":memory:")

    const statements = splitSqlStatements(`
        -- schema; comment
        CREATE TABLE "sample;rows" ([text;value] TEXT);
        /* value; comment */
        INSERT INTO "sample;rows" VALUES ('it''s; preserved');
        -- trailing comment;
      `)
    expect(statements).toHaveLength(2)
    for (const statement of statements) {
      database.prepare(statement).run()
    }
    expect(database.prepare('SELECT * FROM "sample;rows"').all()).toEqual([
      { "text;value": "it's; preserved" },
    ])
    expect(splitSqlStatements("-- comment;\n/* comment; */")).toEqual([])
  })

  test("triggerの複数文を一つのDDLとして実行する", () => {
    using database = new DatabaseSync(":memory:")

    const statements = splitSqlStatements(`
        CREATE TABLE events (value TEXT);
        CREATE TABLE effects (value TEXT);
        CREATE TRIGGER copy_events AFTER INSERT ON events BEGIN
          INSERT INTO effects VALUES (NEW.value);
          INSERT INTO effects VALUES ('second;effect');
        END;
        INSERT INTO events VALUES ('first');
      `)
    expect(statements).toHaveLength(4)
    for (const statement of statements) {
      database.prepare(statement).run()
    }
    expect(database.prepare("SELECT value FROM effects ORDER BY rowid").all()).toEqual([
      { value: "first" },
      { value: "second;effect" },
    ])
  })

  test("途中の制約違反を後続文で隠さず、transactionを取り消せる", () => {
    using database = new DatabaseSync(":memory:")

    database.prepare("CREATE TABLE items (value INTEGER CHECK (value > 0))").run()
    const migrate = () =>
      inTransaction(database, () => {
        for (const statement of splitSqlStatements(`
          INSERT INTO items VALUES (1);
          INSERT INTO items VALUES (0);
          INSERT INTO items VALUES (2);
        `)) {
          database.prepare(statement).run()
        }
      })
    expect(() => migrate()).toThrow()
    expect(database.prepare("SELECT * FROM items").all()).toEqual([])
  })

  test("複数のコメントを挟んだトリガーと本体の CASE の終わりを区別する", () => {
    using database = new DatabaseSync(":memory:")
    const statements = splitSqlStatements(`
      CREATE TABLE events (value TEXT);
      CREATE TABLE results (value TEXT);
      -- 先頭のコメント ;
        /* END; */
      -- 二つ目の行
      CREATE /* 区切り */ TEMP TRIGGER record AFTER INSERT ON events BEGIN
        INSERT INTO results SELECT CASE WHEN NEW.value IS NULL THEN '-' ELSE NEW.value END;
        INSERT INTO results VALUES ('-- 追加; /* */');
        /* コメントの END; */
      END /* ; */ ;
      INSERT INTO events VALUES ('確認');
      -- 末尾
        /* 追記 */
    `)
    expect(statements).toHaveLength(4)
    for (const statement of statements) {
      database.prepare(statement).run()
    }
    expect(database.prepare("SELECT value FROM results ORDER BY rowid").all()).toEqual([
      { value: "確認" },
      { value: "-- 追加; /* */" },
    ])
  })
})
