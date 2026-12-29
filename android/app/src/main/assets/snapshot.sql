WITH RECURSIVE rules AS (
 SELECT key,value FROM json_each('{"investment": "Investment", "internal transfer": "Internal transfer", "debt repayment": "Debt repayment", "bank transfer": "Needs review", "uncategorized": "Needs review", "other": "Needs review", "misc": "Needs review", "payments": "Needs review", "salary": "Needs review", "interest": "Needs review"}')
), tree(id,purpose,income) AS (
 SELECT c.id,COALESCE(r.value,'Expenditure'),c.name_normalized IN ('income','interest','salary')
 FROM categories c LEFT JOIN rules r ON r.key=c.name_normalized WHERE c.parent_id IS NULL
 UNION ALL
 SELECT c.id,COALESCE(r.value,p.purpose),p.income OR c.name_normalized IN ('income','interest','salary')
 FROM categories c JOIN tree p ON p.id=c.parent_id LEFT JOIN rules r ON r.key=c.name_normalized
), compatible AS (SELECT *, 0 AS archived FROM accounts), movement AS (
 SELECT t.id, t.category_id,
        CASE WHEN transaction_type='DEBIT' THEN COALESCE(tree.purpose,'Needs review')
             WHEN tree.income THEN 'Income' ELSE 'Other credit' END AS kind, account_id, transaction_date, occurred_at, description, category,
        is_recurring, recurring_start_date, recurring_frequency, recurring_template_id,
        CAST(ROUND(amount*100) AS INTEGER) *
        CASE transaction_type WHEN 'CREDIT' THEN 1 ELSE -1 END AS delta
 FROM ledger_transactions t LEFT JOIN tree ON tree.id=t.category_id
)
SELECT json_object(
 'id',a.id,'name',a.name,'account_type',a.account_type,
 'catalog',CASE WHEN a.id=(SELECT min(id) FROM accounts) THEN
    (SELECT json_group_array(json_array(c.id,c.name,t.purpose)) FROM categories c JOIN tree t ON c.id=t.id WHERE c.is_active=1) END,
 'archived',a.archived,'baselineAt',a.baseline_at,
 'baseline',CAST(ROUND(a.baseline_balance*100) AS INTEGER),
 'balance',CAST(ROUND(a.baseline_balance*100) AS INTEGER) +
           COALESCE(sum(m.delta) FILTER (WHERE m.occurred_at>a.baseline_at),0),
 'incoming',COALESCE(sum(m.delta) FILTER (WHERE m.delta>0 AND m.transaction_date BETWEEN date(?1,'start of month') AND ?1),0),
 'outgoing',-COALESCE(sum(m.delta) FILTER (WHERE m.delta<0 AND m.transaction_date BETWEEN date(?1,'start of month') AND ?1),0),
 'entries',count(m.id) FILTER (WHERE m.transaction_date BETWEEN date(?1,'start of month') AND ?1),
 'activity',json_group_array(json_array(m.id,m.transaction_date,m.occurred_at,m.description,m.delta,m.category_id,m.category,m.kind,m.is_recurring OR m.recurring_template_id IS NOT NULL))
             FILTER (WHERE m.id IS NOT NULL),
 'templates',json_group_array(json_array(m.id,m.description,m.delta,m.recurring_start_date,m.recurring_frequency,m.transaction_date,m.category))
             FILTER (WHERE m.is_recurring AND m.recurring_start_date IS NOT NULL AND m.recurring_frequency IS NOT NULL),
 'booked',json_group_array(json_array(m.recurring_template_id,m.transaction_date))
          FILTER (WHERE m.recurring_template_id IS NOT NULL AND m.transaction_date BETWEEN ?1 AND date(?1,'+90 days')),
 'recent',(SELECT json_group_array(json_object('id',id,'date',transaction_date,'at',occurred_at,'description',description,'amount',delta))
           FROM (SELECT * FROM movement WHERE account_id=a.id AND transaction_date BETWEEN date(?1,'start of month') AND ?1
                 ORDER BY occurred_at DESC,id DESC LIMIT 5)),
 'history',(SELECT json_group_array(json_object('id',id,'transaction_date',transaction_date,'description',description,'category',category,'delta',delta))
            FROM (SELECT * FROM movement WHERE account_id=a.id ORDER BY occurred_at DESC,id DESC LIMIT 20))
)
FROM compatible a LEFT JOIN movement m ON m.account_id=a.id
GROUP BY a.id
