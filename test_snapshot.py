import json
import sqlite3
import unittest
from pathlib import Path


class SnapshotTest(unittest.TestCase):
    def test_baseline_month_boundary_and_archive_compatibility(self):
        query = (Path(__file__).parent / "android/app/src/main/assets/snapshot.sql").read_text()
        db = sqlite3.connect(":memory:")
        db.executescript("""
        CREATE TABLE categories(id,parent_id,name_normalized,name,is_active);
        INSERT INTO categories VALUES(1,NULL,'salary','Salary',1),(2,NULL,'food','Food',1),(3,2,'coffee','Coffee',0);
        CREATE TABLE accounts(id, name, account_type, baseline_balance, baseline_at);
        INSERT INTO accounts VALUES(1,'Bank','BANK',100,'2026-01-02'), (2,'Old','CASH',10,'2025-01-01');
        CREATE TABLE ledger_transactions(id,account_id,transaction_date,occurred_at,description,
          category,is_recurring,recurring_start_date,recurring_frequency,recurring_template_id,
          amount,transaction_type,category_id);
        INSERT INTO ledger_transactions VALUES
          (1,1,'2026-01-01','2026-01-01','Historical',NULL,0,NULL,NULL,NULL,11.50,'CREDIT',1),
          (2,1,'2026-01-03','2026-01-03','Coffee',NULL,0,NULL,NULL,NULL,5.01,'DEBIT',3),
          (3,1,'2025-12-31','2025-12-31','Old',NULL,0,NULL,NULL,NULL,20,'CREDIT',NULL);
        """)
        self.assertEqual(len(db.execute(query, ('2026-01-04',)).fetchall()), 2)
        db.executescript("ALTER TABLE accounts ADD COLUMN archived DEFAULT 0; UPDATE accounts SET archived=1 WHERE id=2;")
        db.execute("PRAGMA query_only=ON")
        rows = db.execute(query, ('2026-01-04',)).fetchall()
        self.assertEqual(len(rows), 2)
        self.assertEqual(json.loads(rows[1][0])["archived"], 1)
        a = json.loads(rows[0][0])
        self.assertEqual(a['baseline'],10000)
        self.assertEqual((a['balance'], a['incoming'], a['outgoing']), (9499, 1150, 501))
        self.assertEqual([t['id'] for t in a['recent']], [2, 1])
        self.assertEqual(len(a['history']), 3)
        self.assertEqual({t[0]: t[7] for t in a["activity"]}, {1:"Income",2:"Expenditure",3:"Other credit"})
        self.assertEqual(sorted(x[1] for x in a['catalog']), ['Food', 'Salary'])
        db.close()
