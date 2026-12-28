"""Forward just the companion's read operations over a temporary USB tunnel."""

import json
from datetime import date
import subprocess
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ACCOUNTS = "/api/accounts"
PREVIEW = "/api/transactions/grouped-preview?per_account_limit=20"
FIELDS = {
    ACCOUNTS: ("id", "name", "account_type", "current_balance", "archived"),
    PREVIEW: ("id", "account_id", "transaction_date", "description",
              "transaction_type", "category", "amount"),
}


DASHBOARD = "/api/dashboard/overview"


def pick(row, fields):
    return {key: row[key] for key in fields}


def dashboard(data):
    accounts = []
    for row in data["accounts"]:
        account = pick(row, ("id", "name", "balance", "incoming", "outgoing", "entries"))
        account["recent"] = [
            pick(item, ("id", "at", "date", "amount", "description"))
            for item in row["recent"]
        ]
        account["schedules"] = [
            pick(item, ("id", "description", "dates", "amount"))
            for item in row["schedules"]
        ]
        accounts.append(account)
    return {"today": data["today"], "accounts": accounts}


class Companion(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in FIELDS and self.path != DASHBOARD:
            self.send_error(404)
            return
        server = HTTPConnection("127.0.0.1", 8000, timeout=10)
        try:
            path = self.path
            if path == DASHBOARD:
                path += "?date_from=" + date.today().replace(day=1).isoformat()
            server.request("GET", path)
            response = server.getresponse()
            if response.status != 200:
                self.send_error(502)
                return
            data = json.load(response)
            if self.path == DASHBOARD:
                result = dashboard(data)
            else:
                result = {"items": [pick(row, FIELDS[self.path]) for row in data["items"]]}
        except (OSError, HTTPException, ValueError, KeyError, TypeError):
            self.send_error(502)
            return
        finally:
            server.close()
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 18080), Companion) as bridge:
        subprocess.run(["adb", "reverse", "--no-rebind", "tcp:8000", "tcp:18080"], check=True)
        try:
            print("USB connected. Press Ctrl+C before disconnecting.")
            bridge.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            subprocess.run(["adb", "reverse", "--remove", "tcp:8000"], check=False)
