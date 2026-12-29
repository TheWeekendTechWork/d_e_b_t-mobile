"""Provision the installed Android companion from the sibling desktop profile."""
import argparse
import json
import re
import subprocess
from pathlib import Path


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manage", action="store_true", help="Allow transaction and import history inserts")
    manage = parser.parse_args().manage
    profile = Path(__file__).resolve().parents[1] / "d_e_b_t-app/backend/.env.turso"
    match = re.search(r"""^TURSO_DATABASE_URL\s*=\s*['"]?libsql://([a-z0-9.-]+\.turso\.io)['"]?\s*$""",
                      profile.read_text(), re.MULTILINE)
    if not match:
        raise SystemExit("No Turso profile found")
    host = match[1]
    names = [line.split()[0] for line in output("turso", "db", "list").splitlines()
             if host in line.split() or "libsql://" + host in line.split()]
    if len(names) != 1 or output("turso", "db", "show", names[0], "--url") != "libsql://" + host:
        raise SystemExit("Check the active Turso organization and desktop profile")
    if not output("adb", "shell", "pm", "path", "com.debtcompanion").startswith("package:"):
        raise SystemExit("Install the companion first")
    access = ["-p","all:data_read","-p","transactions:data_add","-p","account_events:data_add"] if manage else ["--read-only"]
    token = output("turso", "db", "tokens", "create", names[0], *access, "--expiration", "90d")
    if not token or any(c.isspace() for c in token):
        raise SystemExit("Unexpected token format")
    subprocess.run(["adb", "shell", "-T", "content", "write", "--uri",
                    "content://com.debtcompanion.setup/access"],
                   input=json.dumps({"host": host, "token": token, "manage": manage}), text=True, check=True)
    print("Setup submitted. Open the app and check for an Updated timestamp.")


if __name__ == "__main__":
    main()
