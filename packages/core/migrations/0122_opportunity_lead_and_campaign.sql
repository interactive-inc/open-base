-- 商談の版が指すリードとキャンペーンで、商談を引けるようにする。前からある版は何も指さない。
CREATE INDEX opportunity_lead ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.lead_id')) WHERE json_extract(snapshot_json, '$.lead_id') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX opportunity_campaign ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.campaign_id')) WHERE json_extract(snapshot_json, '$.campaign_id') IS NOT NULL;
