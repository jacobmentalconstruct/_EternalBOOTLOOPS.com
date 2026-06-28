#!/usr/bin/env python3
"""
ETERNAL BOOT LOOPS — local CMS server
=====================================
Run this, edit the site in your browser, hit Publish to export an
uploadable copy. No external dependencies — pure Python standard library.

    python serve.py

What it does:
  * Serves the site at http://localhost:8765
  * Stores content in a local SQLite database (content.db)
  * Regenerates js/config.js from the database (so the site renders offline)
  * Saves picked thumbnails into assets/thumbs/
  * Publish -> writes a clean copy to exports/site/ and zips it
              (the editor code is stripped out of the published copy)
"""

import os
import json
import sqlite3
import shutil
import base64
import re
import webbrowser
import zipfile
import datetime
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "content.db")
CONFIG_JS = os.path.join(BASE, "js", "config.js")
THUMBS_DIR = os.path.join(BASE, "assets", "thumbs")
EXPORTS_DIR = os.path.join(BASE, "exports")
PORT = 8765

PAGES = ["index", "projects", "videos", "thoughts", "thought", "about"]
THOUGHTS_DOC_DIR = os.path.join(BASE, "content", "thoughts")

# --- first-run seed (matches the content you already have) ------------------
SEED = {
    "brand": "Eternal Boot Loops",
    "owner": "Jacob Lambert",
    "role": "Tinkerer",
    "domain": "eternalbootloops.com",
    "year": 2026,
    "githubUsername": "",
    "youtubeChannelId": "",
    "hero": {
        "command": "$ ./eternalbootloops --start",
        "bootLines": [
            "loading workspace ... ok",
            "tinkerer online. building small tools, thinking out loud.",
        ],
        "bio": (
            "Obsessive tinkerer. I build Python tools — mostly Tkinter UIs — around "
            "local AI models for agentic work and other generative tasking. This site "
            "is the workshop window: the apps, the videos, the half-finished thinking."
        ),
    },
    "about": {
        "who": (
            "Obsessive tinkerer. I learn by building, breaking, and restarting — the "
            "eternal boot loop. Most of my work lives in Python, mostly Tkinter UIs that "
            "wrap around local AI models for agentic and generative tasking."
        ),
        "whoExtra": (
            "I get philosophical about it. This site keeps the workshop window open: the "
            "tools, the videos, the half-finished thinking."
        ),
        "howIWork": [
            "Python first. Tkinter when a UI helps me think.",
            "Local models for agentic loops and generative tasking — not just chat.",
            "Small tools, sharp scope, kept in motion.",
            "Notes and essays when the tool starts to want a context of its own.",
        ],
        "manifest": {
            "name": "eternal-boot-loops",
            "owner": "jacob lambert",
            "stack": "python + tkinter + local-ai",
            "state": "actively tinkering",
            "mode": "learn → break → restart",
        },
    },
    "projects": [
        {
            "kind": "APP", "name": "MindshardAGENT", "stars": 0, "accent": "cyan",
            "blurb": "Sandboxed agent shell with prompt lab + local model orchestration. Tkinter UI, qwen-class backends.",
            "tags": ["PYTHON", "TKINTER", "LOCAL-AI", "AGENTS"],
            "updated": "2026-06-28", "github": "#",
        },
        {
            "kind": "APP", "name": "PromptForge", "stars": 0, "accent": "magenta",
            "blurb": "Layered prompt compiler for generative tasking — stack, inspect, ship.",
            "tags": ["PYTHON", "PROMPTS", "TOOLING"],
            "updated": "2026-06-28", "github": "#",
        },
        {
            "kind": "APP", "name": "WorkspaceShell", "stars": 0, "accent": "green",
            "blurb": "Project-scoped scratch workspaces with snapshots, runtime logs, and a chat-first UI.",
            "tags": ["PYTHON", "TKINTER", "WORKFLOW"],
            "updated": "2026-06-28", "github": "#",
        },
    ],
    "videos": [
        {
            "title": "Building a sandboxed agent shell in Tkinter", "date": "2026-06-28",
            "blurb": "Walking through the layout, the session model, and how the prompt lab plugs in.",
            "url": "#", "thumb": "",
        },
        {
            "title": "Local models, not just agents — generative tasking with qwen", "date": "2026-06-28",
            "blurb": "Why I run small models locally and what they're actually good at.",
            "url": "#", "thumb": "",
        },
        {
            "title": "Workspaces, snapshots, and never losing your place", "date": "2026-06-28",
            "blurb": "The runtime panel, the snapshot system, and the reason it exists.",
            "url": "#", "thumb": "",
        },
    ],
    "thoughts": [
        {
            "date": "2026-06-01", "title": "Eternal Boot Loops",
            "blurb": "Why I keep restarting, and why that's the point.", "url": "#",
        },
        {
            "date": "2026-05-12", "title": "Small Models in Big Rooms",
            "blurb": "Local models aren't a downgrade. They're a different shape of attention.", "url": "#",
        },
    ],
}

SETTINGS_KEYS = ["brand", "owner", "role", "domain", "year",
                 "githubUsername", "youtubeChannelId", "hero", "about"]


# --- database ---------------------------------------------------------------
def db_conn():
    return sqlite3.connect(DB)


def _ensure_cols(c, table, cols):
    """Add any missing columns to an existing table (lightweight migration)."""
    have = {r[1] for r in c.execute(f"PRAGMA table_info({table})")}
    for name, decl in cols:
        if name not in have:
            c.execute(f"ALTER TABLE {table} ADD COLUMN {name} {decl}")


def init_db():
    con = db_conn()
    c = con.cursor()
    init_tables(c)
    con.commit()
    c.execute("SELECT COUNT(*) FROM settings")
    if c.fetchone()[0] == 0:
        con.close()
        save_content(load_seed())   # seed from committed config.js (or SEED) + write config.js
    else:
        con.close()


def load_seed():
    """Seed source for a fresh database.

    Prefer the committed js/config.js so cloning the repo (which has no
    content.db) keeps the curated content instead of resetting to defaults.
    Falls back to the built-in SEED if config.js is missing or unreadable.
    """
    if os.path.exists(CONFIG_JS):
        try:
            txt = open(CONFIG_JS, encoding="utf-8").read()
            start, end = txt.index("{"), txt.rindex("}")
            data = json.loads(txt[start:end + 1])
            if data.get("brand"):
                return data
        except Exception:
            pass
    return SEED


def get_content():
    con = db_conn()
    con.row_factory = sqlite3.Row
    c = con.cursor()
    data = {}
    for row in c.execute("SELECT key, value FROM settings"):
        data[row["key"]] = json.loads(row["value"])
    data["projects"] = [
        {k: (json.loads(r["tags"]) if k == "tags" else r[k]) for k in
         ("kind", "name", "stars", "accent", "blurb", "tags", "updated", "github")}
        for r in c.execute("SELECT * FROM projects ORDER BY sort")
    ]
    data["videos"] = [
        {k: r[k] for k in ("title", "date", "blurb", "url", "thumb")}
        for r in c.execute("SELECT * FROM videos ORDER BY sort")
    ]
    data["thoughts"] = [
        {k: (r[k] if r[k] is not None else "")
         for k in ("date", "title", "blurb", "url", "slug", "file", "format")}
        for r in c.execute("SELECT * FROM thoughts ORDER BY sort")
    ]
    con.close()
    return data


def save_content(data):
    con = db_conn()
    c = con.cursor()
    init_tables(c)
    c.execute("DELETE FROM settings")
    c.execute("DELETE FROM projects")
    c.execute("DELETE FROM videos")
    c.execute("DELETE FROM thoughts")
    for k in SETTINGS_KEYS:
        c.execute("INSERT INTO settings (key, value) VALUES (?, ?)",
                  (k, json.dumps(data.get(k))))
    for i, p in enumerate(data.get("projects", [])):
        c.execute("INSERT INTO projects VALUES (?,?,?,?,?,?,?,?,?)",
                  (i, p.get("kind", "APP"), p.get("name", ""), int(p.get("stars", 0) or 0),
                   p.get("accent", "cyan"), p.get("blurb", ""),
                   json.dumps(p.get("tags", [])), p.get("updated", ""), p.get("github", "#")))
    for i, v in enumerate(data.get("videos", [])):
        c.execute("INSERT INTO videos VALUES (?,?,?,?,?,?)",
                  (i, v.get("title", ""), v.get("date", ""), v.get("blurb", ""),
                   v.get("url", "#"), v.get("thumb", "")))
    for i, t in enumerate(data.get("thoughts", [])):
        c.execute("INSERT INTO thoughts VALUES (?,?,?,?,?,?,?,?)",
                  (i, t.get("date", ""), t.get("title", ""), t.get("blurb", ""),
                   t.get("url", "#"), t.get("slug", ""), t.get("file", ""), t.get("format", "")))
    con.commit()
    con.close()
    write_config_js(data)


def init_tables(c):
    c.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)")
    c.execute("""CREATE TABLE IF NOT EXISTS projects
                 (sort INTEGER, kind TEXT, name TEXT, stars INTEGER, accent TEXT,
                  blurb TEXT, tags TEXT, updated TEXT, github TEXT)""")
    c.execute("""CREATE TABLE IF NOT EXISTS videos
                 (sort INTEGER, title TEXT, date TEXT, blurb TEXT, url TEXT, thumb TEXT)""")
    c.execute("""CREATE TABLE IF NOT EXISTS thoughts
                 (sort INTEGER, date TEXT, title TEXT, blurb TEXT, url TEXT,
                  slug TEXT, file TEXT, format TEXT)""")
    # add doc columns to a pre-existing thoughts table from an earlier version
    _ensure_cols(c, "thoughts", [("slug", "TEXT"), ("file", "TEXT"), ("format", "TEXT")])


def write_config_js(data):
    os.makedirs(os.path.dirname(CONFIG_JS), exist_ok=True)
    body = json.dumps(data, indent=2, ensure_ascii=False)
    out = ("/* AUTO-GENERATED from content.db by serve.py.\n"
           "   Don't hand-edit — use the local editor (run: python serve.py). */\n"
           "const SITE = " + body + ";\n")
    with open(CONFIG_JS, "w", encoding="utf-8") as f:
        f.write(out)


# --- thumbnails -------------------------------------------------------------
def save_thumb(filename, data_b64):
    os.makedirs(THUMBS_DIR, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(filename)) or "thumb.png"
    # avoid clobbering: prefix with short counter if exists
    dest = os.path.join(THUMBS_DIR, safe)
    stem, ext = os.path.splitext(safe)
    n = 1
    while os.path.exists(dest):
        dest = os.path.join(THUMBS_DIR, f"{stem}-{n}{ext}")
        n += 1
    raw = base64.b64decode(data_b64.split(",")[-1])
    with open(dest, "wb") as f:
        f.write(raw)
    return "assets/thumbs/" + os.path.basename(dest)


# --- publish ----------------------------------------------------------------
def publish():
    write_config_js(get_content())                 # ensure config.js current
    build = os.path.join(EXPORTS_DIR, "site")
    shutil.rmtree(build, ignore_errors=True)
    os.makedirs(build, exist_ok=True)

    # css + js (NOT editor.js)
    shutil.copytree(os.path.join(BASE, "css"), os.path.join(build, "css"))
    os.makedirs(os.path.join(build, "js"), exist_ok=True)
    for js in ("config.js", "render.js", "markdown.js"):
        src = os.path.join(BASE, "js", js)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(build, "js", js))

    # thumbnails only (not the design mockups in assets/)
    if os.path.isdir(THUMBS_DIR):
        shutil.copytree(THUMBS_DIR, os.path.join(build, "assets", "thumbs"))

    # long-form thought documents (.md / .txt)
    content_src = os.path.join(BASE, "content")
    if os.path.isdir(content_src):
        shutil.copytree(content_src, os.path.join(build, "content"))

    # html with the editor script tag stripped out
    tag = re.compile(r'[ \t]*<script src="js/editor\.js"></script>\r?\n?')
    for name in PAGES:
        src = os.path.join(BASE, name + ".html")
        if not os.path.exists(src):
            continue
        with open(src, encoding="utf-8") as f:
            html = f.read()
        html = tag.sub("", html)
        with open(os.path.join(build, name + ".html"), "w", encoding="utf-8") as f:
            f.write(html)

    # zip it
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
    zpath = os.path.join(EXPORTS_DIR, f"eternalbootloops-{stamp}.zip")
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for root, _dirs, files in os.walk(build):
            for fn in files:
                full = os.path.join(root, fn)
                z.write(full, os.path.relpath(full, build))
    return {"dir": os.path.relpath(build, BASE), "zip": os.path.relpath(zpath, BASE)}


# --- thought documents (.md / .txt) -----------------------------------------
def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return s[:60] or "doc"


def _strip_md(line):
    line = re.sub(r"^#{1,6}\s+", "", line)            # heading marks
    line = re.sub(r"[*_`>]", "", line)                # emphasis / code / quote
    line = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", line)  # links/images -> text
    return line.strip()


def derive_title(text, fallback):
    for line in text.splitlines():
        h = re.match(r"^#\s+(.*)$", line.strip())
        if h:
            return _strip_md(h.group(1))[:120]
    for line in text.splitlines():
        if line.strip():
            return _strip_md(line)[:120]
    return fallback.replace("-", " ").replace("_", " ").strip() or "Untitled"


def derive_blurb(text, limit=180):
    para = []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("#"):
            continue
        if s == "":
            if para:
                break
            continue
        para.append(_strip_md(s))
    blurb = " ".join(para).strip()
    if len(blurb) > limit:
        blurb = blurb[:limit].rsplit(" ", 1)[0] + "…"
    return blurb


def save_thought_doc(name, text):
    os.makedirs(THOUGHTS_DOC_DIR, exist_ok=True)
    stem, ext = os.path.splitext(os.path.basename(name or "doc.md"))
    fmt = "md" if ext.lower() in (".md", ".markdown") else "txt"
    slug = slugify(stem)
    fname = slug + ("." + fmt)
    with open(os.path.join(THOUGHTS_DOC_DIR, fname), "w", encoding="utf-8") as f:
        f.write(text or "")
    return {
        "slug": slug,
        "file": "content/thoughts/" + fname,
        "format": fmt,
        "title": derive_title(text or "", stem),
        "blurb": derive_blurb(text or ""),
        "date": datetime.date.today().isoformat(),
    }


# --- github import ----------------------------------------------------------
def fetch_github(username):
    """Return public, non-fork repos mapped to project-card shape."""
    import urllib.request
    import urllib.error
    username = (username or "").strip().lstrip("@")
    if not username:
        raise ValueError("Enter a GitHub username.")
    repos = []
    for page in range(1, 4):  # up to 300 repos
        url = (f"https://api.github.com/users/{username}/repos"
               f"?per_page=100&page={page}&sort=updated&type=owner")
        req = urllib.request.Request(url, headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "eternal-boot-loops",
        })
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                batch = json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise ValueError(f"No GitHub user '{username}'.")
            if e.code == 403:
                raise ValueError("GitHub rate limit reached — wait a bit and retry.")
            raise ValueError(f"GitHub error {e.code}.")
        except urllib.error.URLError:
            raise ValueError("Couldn't reach GitHub — check your connection.")
        if not batch:
            break
        repos.extend(batch)
        if len(batch) < 100:
            break

    accents = ["cyan", "magenta", "green"]
    out = []
    for i, repo in enumerate(repos):
        if repo.get("fork"):
            continue
        tags = []
        lang = repo.get("language")
        if lang:
            tags.append(lang.upper())
        for t in (repo.get("topics") or []):
            tu = t.upper()
            if tu not in tags:
                tags.append(tu)
        out.append({
            "kind": "APP",
            "name": repo.get("name", ""),
            "stars": repo.get("stargazers_count", 0),
            "accent": accents[i % 3],
            "blurb": (repo.get("description") or "").strip(),
            "tags": tags[:6],
            "updated": (repo.get("pushed_at") or "")[:10],
            "github": repo.get("html_url", "#"),
            "archived": bool(repo.get("archived")),
        })
    out.sort(key=lambda x: -x["stars"])  # stable; API already sorted by updated
    return out


# --- http handler -----------------------------------------------------------
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # no caching in dev so edits show immediately
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass  # quiet

    def _json(self, obj, code=200):
        payload = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _body(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        if self.path.startswith("/api/ping"):
            return self._json({"ok": True})
        if self.path.startswith("/api/content"):
            return self._json(get_content())
        return super().do_GET()

    def do_POST(self):
        try:
            if self.path.startswith("/api/content"):
                save_content(self._body())
                return self._json({"ok": True})
            if self.path.startswith("/api/thumb"):
                b = self._body()
                path = save_thumb(b.get("name", "thumb.png"), b.get("data", ""))
                return self._json({"ok": True, "path": path})
            if self.path.startswith("/api/github"):
                b = self._body()
                return self._json({"ok": True, "repos": fetch_github(b.get("username", ""))})
            if self.path.startswith("/api/thought-doc"):
                b = self._body()
                return self._json({"ok": True, **save_thought_doc(b.get("name", "doc.md"), b.get("text", ""))})
            if self.path.startswith("/api/publish"):
                return self._json({"ok": True, **publish()})
        except Exception as e:  # noqa
            return self._json({"ok": False, "error": str(e)}, 500)
        return self._json({"ok": False, "error": "unknown endpoint"}, 404)


def main():
    init_db()
    write_config_js(get_content())
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=BASE))
    url = f"http://localhost:{PORT}/index.html"
    print("=" * 54)
    print("  ETERNAL BOOT LOOPS — local editor running")
    print(f"  {url}")
    print("  Click EDIT in the bottom toolbar to make changes.")
    print("  Click PUBLISH to export an uploadable copy.")
    print("  Press Ctrl+C here to stop.")
    print("=" * 54)
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped.")


if __name__ == "__main__":
    main()
