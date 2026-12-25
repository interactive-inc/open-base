import { sql, type SQL } from "drizzle-orm"

/**
 * 集まり（部署とチーム）と、その記録を読める人を返す CTE。`ReadCompanyDay` の selection の先頭に置き、続けて SELECT を書く。
 *
 * - `units(id, code, name, kind, parent_id, membership, is_private, is_undisclosed, is_charted, purpose, archived_at,
 *   version)`: 全ての集まり。その日に無い部署は、写しがまだ残していても閉じたものとして返す
 * - `unit_members(unit_id, account_id, role, records_by_default)`: 部署は在籍と休職の人の所属、チームは持ち主が決めた一員
 * - `unit_readers(unit_id, reader_unit_id)`: 記録を読める人が絞られている集まりと、読める人のいる集まり
 *
 * 記録を読めるのは、置いた集まりから上へ、最初の非公開の集まりまでのどれかの一員。非公開が無ければ全員が読めるので、
 * `unit_readers` に行を持たない。無くなった部署も親としてたどるので、上の非公開の印は部署を閉じても効き続ける。
 */
export class UnitDaySql {
  constructor() {
    Object.freeze(this)
  }

  execute(): SQL {
    return sql`, units AS MATERIALIZED (
    SELECT unit.id, unit.code, unit.name, unit.kind, unit.parent_id, 'appointed' AS membership,
      coalesce(mark.is_private, 0) AS is_private, 0 AS is_undisclosed, 1 AS is_charted, '' AS purpose,
      NULL AS archived_at, coalesce(mark.version, 1) AS version
    FROM day_units AS unit LEFT JOIN company_units AS mark ON mark.id = unit.id
    UNION ALL
    SELECT id, code, name, kind, parent_id, membership, is_private, is_undisclosed, is_charted, purpose,
      CASE membership WHEN 'chosen' THEN archived_at ELSE coalesce(archived_at, (SELECT date FROM asked)) END, version
    FROM company_units WHERE membership = 'chosen' OR id NOT IN (SELECT id FROM day_units)
  ),
  unit_members AS MATERIALIZED (
    SELECT assignment.unit_id, employee.account_id, assignment.type AS role, 0 AS records_by_default
    FROM day_assignments AS assignment JOIN day_employees AS employee ON employee.id = assignment.employee_id
    WHERE employee.account_id IS NOT NULL
    UNION ALL SELECT unit_id, account_id, role, records_by_default FROM company_unit_members
  ),
  unit_walk(unit_id, node_id, is_private) AS (
    SELECT id, id, is_private FROM units
    UNION
    SELECT walk.unit_id, parent.id, parent.is_private FROM unit_walk AS walk
    JOIN units AS node ON node.id = walk.node_id JOIN units AS parent ON parent.id = node.parent_id
    WHERE walk.is_private = 0
  ),
  unit_readers AS MATERIALIZED (
    SELECT unit_id, node_id AS reader_unit_id FROM unit_walk
    WHERE unit_id IN (SELECT unit_id FROM unit_walk WHERE is_private = 1)
  )`
  }
}
