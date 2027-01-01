-- 異動の行から受け取った番号と手放した番号を数える。株券用の台帳を別に持たない。
CREATE TRIGGER shareholder_certificate_shape BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_type(line.value, '$.certificate_numbers') IS NOT 'array'
    OR json_array_length(line.value, '$.certificate_numbers') > 1000
    OR EXISTS (
      SELECT 1 FROM json_each(line.value, '$.certificate_numbers') cert
      WHERE cert.type <> 'text' OR length(cert.value) NOT BETWEEN 1 AND 40
        OR cert.value NOT GLOB '[0-9A-Za-z]*' OR cert.value GLOB '*[^0-9A-Za-z-]*'
        OR instr(cert.value, char(0)) > 0
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_certificate_invalid'); END;
--> statement-breakpoint
-- 株券のある異動だけで記録済みの番号をまとめて読む。同じ異動の中での受け渡しを許す。
CREATE TRIGGER shareholder_certificate_balance BEFORE INSERT ON shareholder_movements
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE json_array_length(line.value, '$.certificate_numbers') > 0
) AND EXISTS (
  WITH movements(snapshot) AS (
    SELECT snapshot_json FROM shareholder_movements
    UNION ALL SELECT NEW.snapshot_json
  ), holdings AS (
    SELECT json_extract(line.value, '$.class_id') AS class_id, cert.value AS number,
      json_extract(line.value, '$.shareholder_id') AS holder,
      sum(CASE WHEN json_extract(line.value, '$.shares') > 0 THEN 1 ELSE -1 END) AS held
    FROM movements m, json_each(m.snapshot, '$.lines') line, json_each(line.value, '$.certificate_numbers') cert
    GROUP BY class_id, number, holder
  )
  SELECT 1 FROM holdings GROUP BY class_id, number
  HAVING min(held) < 0 OR sum(held) > 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:shareholder_certificate_conflict'); END;
