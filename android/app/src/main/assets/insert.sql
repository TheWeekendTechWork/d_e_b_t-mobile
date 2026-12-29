-- A single SQLite statement. Reject the whole batch on a stale preview,
-- archived target or inactive category via the NOT NULL account constraint.
WITH compatible AS (SELECT *,0 AS archived FROM accounts),
target AS (
 SELECT id FROM compatible WHERE id=?1 AND archived=0
 AND name=?2 AND baseline_at=?3
 AND (SELECT count(*) FROM transactions WHERE account_id=?1)=?4
 AND (SELECT coalesce(max(id),0) FROM transactions WHERE account_id=?1)=?5
),
drafts AS (SELECT value AS r FROM json_each(?6))
INSERT INTO transactions(account_id,transaction_date,occurred_at,description,
 transaction_type,amount,category_id,category,notes,is_recurring,recurring_frequency,
 recurring_start_date,recurring_template_id)
SELECT CASE WHEN c.id IS NOT NULL AND c.is_active=1 AND c.name=json_extract(r,'$.category')
 AND (json_extract(r,'$.template') IS NULL OR EXISTS (
 SELECT 1 FROM transactions WHERE id=json_extract(r,'$.template') AND account_id=?1 AND is_recurring=1
 AND NOT EXISTS (SELECT 1 FROM transactions WHERE recurring_template_id=json_extract(r,'$.template') AND transaction_date=json_extract(r,'$.date'))
 )) THEN (SELECT id FROM target) END,
 json_extract(r,'$.date'),json_extract(r,'$.date')||'T23:59:59',json_extract(r,'$.description'),
 json_extract(r,'$.type'),json_extract(r,'$.paise')/100.0,c.id,c.name,json_extract(r,'$.notes'),
 json_extract(r,'$.frequency') IS NOT NULL,json_extract(r,'$.frequency'),json_extract(r,'$.start'),json_extract(r,'$.template')
FROM drafts LEFT JOIN categories c ON c.id=json_extract(r,'$.categoryId')
