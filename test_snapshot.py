import json
import sqlite3
import unittest
from pathlib import Path


class SnapshotTest(unittest.TestCase):
    def test_baseline_month_boundary_and_archive_compatibility(self):
        query = (Path(__file__).parent / "android/app/src/main/assets/snapshot.sql").read_text()
        db = sqlite3.connect(":memory:")
        db.executescript("""
        CREATE TABLE accounts(id, name, account_type, baseline_balance, baseline_at);
        INSERT INTO accounts VALUES(1,'Bank','BANK',100,'2026-01-02'), (2,'Old','CASH',10,'2025-01-01');
        CREATE TABLE ledger_transactions(id,account_id,transaction_date,occurred_at,description,
          category,is_recurring,recurring_start_date,recurring_frequency,recurring_template_id,
          amount,transaction_type);
        INSERT INTO ledger_transactions VALUES
          (1,1,'2026-01-01','2026-01-01','Historical',NULL,0,NULL,NULL,NULL,11.50,'CREDIT'),
          (2,1,'2026-01-03','2026-01-03','Coffee',NULL,0,NULL,NULL,NULL,5.01,'DEBIT'),
          (3,1,'2025-12-31','2025-12-31','Old',NULL,0,NULL,NULL,NULL,20,'CREDIT');
        """)
        self.assertEqual(len(db.execute(query, ('2026-01-04',)).fetchall()), 2)
        db.executescript("ALTER TABLE accounts ADD COLUMN archived DEFAULT 0; UPDATE accounts SET archived=1 WHERE id=2;")
        db.execute("PRAGMA query_only=ON")
        rows = db.execute(query, ('2026-01-04',)).fetchall()
        self.assertEqual(len(rows), 1)
        a = json.loads(rows[0][0])
        self.assertEqual((a['balance'], a['incoming'], a['outgoing']), (9499, 1150, 501))
        self.assertEqual([t['id'] for t in a['recent']], [2, 1])
        self.assertEqual(len(a['history']), 3)
        db.close()
