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


class InsertTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.sql = (Path(__file__).parent / "android/app/src/main/assets/insert.sql").read_text()
        self.db.executescript("""
        CREATE TABLE accounts(id INTEGER PRIMARY KEY,name,baseline_at);
        INSERT INTO accounts VALUES(1,'Wallet','2026-01-01');
        CREATE TABLE categories(id INTEGER PRIMARY KEY,name,is_active);
        INSERT INTO categories VALUES(2,'Food',1),(3,'Old',0);
        CREATE TABLE transactions(id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL,
          transaction_date,occurred_at,description,transaction_type,amount NUMERIC,
          category_id,category,notes,is_recurring,recurring_frequency,recurring_start_date,recurring_template_id);
        """)
        self.row = dict(date="2026-01-05",description="A 'quoted' item",type="DEBIT",
                        paise=12345,category="Food",categoryId=2)

    def insert(self, rows, count=0, latest=0):
        self.db.execute(self.sql, (1,"Wallet","2026-01-01",count,latest,json.dumps(rows)))

    def test_atomic_write_precision_and_stale_rejection(self):
        self.insert([self.row,dict(self.row,frequency="monthly",start="2026-02-05")])
        self.assertEqual(self.db.execute("SELECT amount,occurred_at,is_recurring FROM transactions").fetchall(),
                         [(123.45,"2026-01-05T23:59:59",0),(123.45,"2026-01-05T23:59:59",1)])
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert([self.row])
        self.assertEqual(self.db.execute("SELECT count(*) FROM transactions").fetchone()[0],2)
        occurrence = dict(self.row,template=2,date='2026-02-05')
        self.insert([occurrence],2,2)
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert([occurrence],3,3)

    def test_archived_or_inactive_rejects_entire_batch(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert([self.row,dict(self.row,category="Old",categoryId=3)])
        self.db.execute("ALTER TABLE accounts ADD COLUMN archived DEFAULT 1")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert([self.row])
        self.assertEqual(self.db.execute("SELECT count(*) FROM transactions").fetchone()[0],0)
