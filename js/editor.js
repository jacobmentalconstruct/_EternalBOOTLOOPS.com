/* =============================================================
   ETERNAL BOOT LOOPS — in-page editor
   Loads only when the local Python backend (serve.py) is running.
   On a published/static site there is no backend, so this stays
   completely dormant. The publish step also strips it out entirely.
   ============================================================= */

(function () {
  "use strict";

  /* ---- tiny DOM helper ---------------------------------------------- */
  function node(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") e.className = attrs[k];
      else if (k.startsWith("on") && typeof attrs[k] === "function")
        e.addEventListener(k.slice(2), attrs[k]);
      else if (k === "html") e.innerHTML = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const kid of kids) {
      if (kid == null) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return e;
  }
  const byId = (id) => document.getElementById(id);

  let state = null; // full content object from backend

  /* ---- boot: only activate if backend reachable --------------------- */
  (async function boot() {
    try {
      const ping = await fetch("/api/ping");
      if (!ping.ok || !(await ping.json()).ok) return;
      state = await (await fetch("/api/content")).json();
    } catch (_) {
      return; // no backend -> dormant
    }
    injectStyles();
    buildToolbar();
    decorateAll();
    if (localStorage.getItem("eb-edit") === "1") setEdit(true);
  })();

  /* ---- styles ------------------------------------------------------- */
  function injectStyles() {
    document.head.appendChild(node("style", { html: `
      .eb-only { display: none; }
      body.eb-edit .eb-only { display: inline-flex; }
      .eb-toolbar {
        position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%);
        z-index: 9000; display: flex; align-items: center; gap: 6px;
        background: #0d1424; border: 1px solid #2a3a5c; border-radius: 999px;
        padding: 6px 8px; font-family: var(--mono); box-shadow: 0 6px 30px #000a;
      }
      .eb-toolbar button {
        font-family: var(--mono); font-size: 11px; letter-spacing: .12em;
        text-transform: uppercase; cursor: pointer; border-radius: 999px;
        border: 1px solid transparent; background: transparent; color: #8b97b0;
        padding: 6px 12px; transition: .15s;
      }
      .eb-toolbar button:hover { color: #e8eef7; border-color: #2a3a5c; }
      .eb-toolbar button.on { color: #0a0e17; background: #45d4f0; }
      .eb-toolbar .eb-pub { color: #7bf06a; }
      .eb-toolbar .eb-pub:hover { border-color: #2c5c1f; }
      .eb-toolbar .eb-status { color: #5d6b85; font-size: 10px; padding: 0 6px; }

      .eb-add {
        font-family: var(--mono); font-size: 10px; letter-spacing: .12em;
        text-transform: uppercase; cursor: pointer; color: #45d4f0;
        background: transparent; border: 1px solid #1f4a5c; border-radius: 3px;
        padding: 3px 9px; margin-left: 12px;
      }
      .eb-add:hover { background: #112432; }

      .eb-item-ctrls {
        position: absolute; top: 6px; right: 6px; gap: 4px; z-index: 5;
      }
      .eb-item-ctrls button {
        cursor: pointer; width: 24px; height: 24px; line-height: 1;
        border-radius: 3px; border: 1px solid #2a3a5c; background: #0d1424cc;
        color: #c8d2e0; font-size: 13px;
      }
      .eb-item-ctrls button:hover { background: #16243c; color: #fff; }
      body.eb-edit #projects-mount .card,
      body.eb-edit #videos-mount .vid,
      body.eb-edit #thoughts-mount .thought { outline: 1px dashed #2a3a5c; }

      .eb-overlay {
        position: fixed; inset: 0; z-index: 9500; background: #060912dd;
        display: flex; align-items: flex-start; justify-content: center;
        overflow-y: auto; padding: 40px 16px;
      }
      .eb-modal {
        background: #0d1320; border: 1px solid #2a3a5c; width: 100%;
        max-width: 560px; font-family: var(--mono); color: #c8d2e0;
      }
      .eb-modal h2 {
        margin: 0; padding: 14px 20px; font-size: 12px; letter-spacing: .16em;
        text-transform: uppercase; color: #45d4f0; border-bottom: 1px solid #1c2740;
        background: #0f1626;
      }
      .eb-modal .eb-body { padding: 18px 20px; }
      .eb-modal label {
        display: block; font-size: 10px; letter-spacing: .12em; text-transform: uppercase;
        color: #5d6b85; margin: 14px 0 5px;
      }
      .eb-modal label:first-child { margin-top: 0; }
      .eb-modal input, .eb-modal textarea, .eb-modal select {
        width: 100%; box-sizing: border-box; font-family: var(--mono); font-size: 13px;
        background: #0a0e17; border: 1px solid #2a3a5c; color: #e8eef7;
        padding: 8px 10px; border-radius: 3px;
      }
      .eb-modal textarea { resize: vertical; min-height: 64px; }
      .eb-modal .eb-sub {
        color: #ff5bd1; font-size: 10px; letter-spacing: .16em; text-transform: uppercase;
        margin: 22px 0 4px; border-top: 1px solid #1c2740; padding-top: 16px;
      }
      .eb-thumb-prev { margin-top: 8px; max-width: 160px; border: 1px solid #2a3a5c; display: block; }
      .eb-actions {
        display: flex; justify-content: space-between; gap: 10px;
        padding: 14px 20px; border-top: 1px solid #1c2740; background: #0f1626;
      }
      .eb-actions .right { display: flex; gap: 8px; }
      .eb-btn {
        font-family: var(--mono); font-size: 11px; letter-spacing: .1em; text-transform: uppercase;
        cursor: pointer; padding: 8px 16px; border-radius: 3px; border: 1px solid #2a3a5c;
        background: transparent; color: #c8d2e0;
      }
      .eb-btn:hover { background: #16243c; }
      .eb-btn.primary { background: #45d4f0; color: #0a0e17; border-color: #45d4f0; }
      .eb-btn.danger { color: #ff6b6b; border-color: #5c2030; }
      .eb-hint { color: #5d6b85; font-size: 11px; margin: 4px 0 0; }
      .eb-toast {
        position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%);
        z-index: 9600; background: #0d1320; border: 1px solid #2c5c1f; color: #7bf06a;
        font-family: var(--mono); font-size: 12px; padding: 10px 16px; border-radius: 4px;
        max-width: 80vw; box-shadow: 0 6px 30px #000a;
      }
      .eb-toast.err { border-color: #5c2030; color: #ff6b6b; }
      .eb-toast a { color: #45d4f0; }

      .eb-imp-tools { display: flex; gap: 8px; margin-top: 10px; align-items: center; }
      .eb-imp-list { margin-top: 14px; max-height: 46vh; overflow-y: auto;
        border: 1px solid #1c2740; }
      .eb-imp-row { display: flex; gap: 10px; padding: 10px 12px;
        border-bottom: 1px solid #131c2e; }
      .eb-imp-row:last-child { border-bottom: none; }
      .eb-imp-row input[type=checkbox] { width: 16px; height: 16px; margin-top: 3px; flex: none; }
      .eb-imp-row .nm { color: #e8eef7; font-size: 13px; }
      .eb-imp-row .mt { color: #5d6b85; font-size: 11px; margin: 2px 0; }
      .eb-imp-row .ds { color: #8b97b0; font-size: 12px; }
      .eb-imp-row .star { color: #45d4f0; }
      .eb-imp-row .arch { color: #ff5bd1; }
    `}));
  }

  /* ---- toolbar ------------------------------------------------------ */
  function buildToolbar() {
    const editBtn = node("button", { id: "eb-edit-btn", onclick: () => setEdit() }, "◆ Edit");
    const bar = node("div", { class: "eb-toolbar" },
      editBtn,
      node("button", { class: "eb-only", onclick: openImport }, "⬇ Import"),
      node("button", { class: "eb-only", onclick: openSettings }, "⚙ Settings"),
      node("button", { class: "eb-only eb-pub", onclick: doPublish }, "⬆ Publish"),
      node("span", { class: "eb-status", id: "eb-status" }, "local")
    );
    document.body.appendChild(bar);
  }

  function setEdit(force) {
    const on = force === undefined ? !document.body.classList.contains("eb-edit") : force;
    document.body.classList.toggle("eb-edit", on);
    byId("eb-edit-btn").classList.toggle("on", on);
    byId("eb-edit-btn").textContent = on ? "◆ Editing" : "◆ Edit";
    localStorage.setItem("eb-edit", on ? "1" : "0");
  }

  /* ---- decorate rendered items with controls ------------------------ */
  function decorateAll() {
    decorate("projects", "projects-mount", ".card");
    decorate("videos", "videos-mount", ".vid");
    decorate("thoughts", "thoughts-mount", ".thought");
  }

  function decorate(type, mountId, sel) {
    const mount = byId(mountId);
    if (!mount) return;
    const head = mount.closest(".panel") && mount.closest(".panel").querySelector(".panel-head");
    if (head && !head.querySelector(".eb-add")) {
      head.appendChild(node("button",
        { class: "eb-add eb-only", onclick: () => openForm(type, null) },
        "+ Add"));
    }
    [...mount.querySelectorAll(sel)].forEach((el, i) => {
      if (el.querySelector(".eb-item-ctrls")) return;
      el.style.position = "relative";
      el.appendChild(node("div", { class: "eb-item-ctrls eb-only" },
        node("button", { title: "Edit", onclick: (e) => { stop(e); openForm(type, i); } }, "✎"),
        node("button", { title: "Delete", onclick: (e) => { stop(e); delItem(type, i); } }, "✕")
      ));
    });
  }
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };

  /* ---- field schemas ------------------------------------------------ */
  const SCHEMA = {
    projects: [
      { k: "name", label: "Name" },
      { k: "kind", label: "Kind", def: "APP" },
      { k: "accent", label: "Accent color", type: "select", options: ["cyan", "magenta", "green"] },
      { k: "stars", label: "Stars", type: "number" },
      { k: "blurb", label: "Description", type: "textarea" },
      { k: "tags", label: "Tags (comma-separated)", type: "tags" },
      { k: "updated", label: "Updated (YYYY-MM-DD)" },
      { k: "github", label: "GitHub URL" },
    ],
    videos: [
      { k: "title", label: "Title" },
      { k: "date", label: "Date (YYYY-MM-DD)" },
      { k: "blurb", label: "Description", type: "textarea" },
      { k: "url", label: "Video URL" },
      { k: "thumb", label: "Thumbnail image", type: "image" },
    ],
    thoughts: [
      { k: "title", label: "Title" },
      { k: "date", label: "Date (YYYY-MM-DD)" },
      { k: "blurb", label: "Summary / excerpt", type: "textarea" },
      { k: "doc", label: "Document (.md / .txt)", type: "doc" },
      { k: "url", label: "External link (used only if no document)" },
    ],
  };

  /* ---- item add/edit form ------------------------------------------- */
  function openForm(type, index) {
    const isNew = index == null;
    const rec = isNew ? {} : JSON.parse(JSON.stringify(state[type][index]));
    const fields = SCHEMA[type];
    const inputs = {};
    let docHid = null;
    const body = node("div", { class: "eb-body" });
    const today = new Date().toISOString().slice(0, 10);

    fields.forEach((f) => {
      body.appendChild(node("label", {}, f.label));
      let inp;
      let val = rec[f.k] != null ? rec[f.k] : (f.def || "");
      if (isNew && f.k === "date" && !val) val = today;
      if (f.type === "textarea") {
        inp = node("textarea", {}); inp.value = val;
      } else if (f.type === "select") {
        inp = node("select", {});
        f.options.forEach((o) => inp.appendChild(node("option", { value: o }, o)));
        inp.value = val || f.options[0];
      } else if (f.type === "number") {
        inp = node("input", { type: "number" }); inp.value = val === "" ? 0 : val;
      } else if (f.type === "tags") {
        inp = node("input", { type: "text" }); inp.value = Array.isArray(val) ? val.join(", ") : val;
      } else if (f.type === "image") {
        inp = node("input", { type: "hidden" }); inp.value = val || "";
        const prev = node("img", { class: "eb-thumb-prev" });
        if (val) prev.src = "/" + val; else prev.style.display = "none";
        const file = node("input", {
          type: "file", accept: "image/*",
          onchange: async (e) => {
            const fl = e.target.files[0]; if (!fl) return;
            const data = await readFile(fl);
            toast("uploading thumbnail…");
            const r = await (await fetch("/api/thumb", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: fl.name, data }),
            })).json();
            if (r.ok) { inp.value = r.path; prev.src = "/" + r.path; prev.style.display = "block"; toast("thumbnail saved"); }
            else toast(r.error || "upload failed", true);
          },
        });
        body.appendChild(file);
        body.appendChild(prev);
        inputs[f.k] = inp;
        body.appendChild(inp);
        return;
      } else if (f.type === "doc") {
        docHid = node("input", { type: "hidden" });
        docHid.value = rec.file || "";
        docHid.dataset.slug = rec.slug || "";
        docHid.dataset.format = rec.format || "";
        const status = node("p", { class: "eb-hint" },
          rec.file ? "Current: " + rec.file : "No document attached.");
        const file = node("input", {
          type: "file", accept: ".md,.markdown,.txt,text/markdown,text/plain",
          onchange: async (e) => {
            const fl = e.target.files[0]; if (!fl) return;
            const text = await fl.text();
            toast("uploading document…");
            try {
              const r = await (await fetch("/api/thought-doc", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: fl.name, text }),
              })).json();
              if (!r.ok) throw new Error(r.error || "upload failed");
              docHid.value = r.file; docHid.dataset.slug = r.slug; docHid.dataset.format = r.format;
              status.textContent = "Attached: " + r.file + "  (" + r.format + ")";
              if (inputs.title && !inputs.title.value) inputs.title.value = r.title || "";
              if (inputs.blurb && !inputs.blurb.value) inputs.blurb.value = r.blurb || "";
              if (inputs.date && !inputs.date.value) inputs.date.value = r.date || "";
              toast("document attached — title & excerpt filled");
            } catch (err) { toast(err.message, true); }
          },
        });
        body.appendChild(file);
        body.appendChild(status);
        body.appendChild(docHid);
        return;
      } else {
        inp = node("input", { type: "text" }); inp.value = val;
      }
      inputs[f.k] = inp;
      body.appendChild(inp);
    });

    const onSave = () => {
      const out = {};
      fields.forEach((f) => {
        if (f.type === "doc") return; // handled below
        let v = inputs[f.k].value;
        if (f.type === "number") v = parseInt(v, 10) || 0;
        else if (f.type === "tags") v = v.split(",").map((s) => s.trim()).filter(Boolean);
        out[f.k] = v;
      });
      if (docHid) {
        out.file = docHid.value;
        out.slug = docHid.dataset.slug;
        out.format = docHid.dataset.format;
      }
      if (isNew) state[type].push(out); else state[type][index] = out;
      commit();
    };

    modal(isNew ? `New ${singular(type)}` : `Edit ${singular(type)}`, body, onSave,
      isNew ? null : () => { state[type].splice(index, 1); commit(); });
  }

  function delItem(type, index) {
    if (!confirm("Delete this " + singular(type) + "?")) return;
    state[type].splice(index, 1);
    commit();
  }

  /* ---- import from GitHub ------------------------------------------- */
  function openImport() {
    const body = node("div", { class: "eb-body" });
    body.appendChild(node("label", {}, "GitHub username"));
    const userInp = node("input", { type: "text", placeholder: "e.g. octocat" });
    userInp.value = state.githubUsername || "";
    body.appendChild(userInp);

    const fetchBtn = node("button", { class: "eb-btn", onclick: doFetch }, "Fetch repos");
    const allWrap = node("label", { style: "display:none;align-items:center;gap:6px;color:#8b97b0;font-size:11px" });
    const allBox = node("input", { type: "checkbox", onchange: () => checks.forEach((c) => { if (c) c.checked = allBox.checked; }) });
    allWrap.append(allBox, document.createTextNode("select all"));
    body.appendChild(node("div", { class: "eb-imp-tools" }, fetchBtn, allWrap));

    const hint = node("p", { class: "eb-hint" }, "Public repos only. Forks are skipped. Re-importing updates stars + dates on cards you already have.");
    body.appendChild(hint);
    const list = node("div", { class: "eb-imp-list", style: "display:none" });
    body.appendChild(list);

    let candidates = [];
    let checks = [];

    async function doFetch() {
      const u = userInp.value.trim();
      if (!u) { toast("Enter a username", true); return; }
      hint.textContent = "fetching…"; list.style.display = "none"; list.innerHTML = "";
      try {
        const r = await (await fetch("/api/github", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: u }),
        })).json();
        if (!r.ok) throw new Error(r.error || "fetch failed");
        candidates = r.repos; checks = [];
        if (!candidates.length) { hint.textContent = "No public, non-fork repos found."; return; }
        hint.textContent = candidates.length + " repos found — tick the ones to add.";
        allWrap.style.display = "flex"; allBox.checked = false;
        candidates.forEach((c, i) => {
          const box = node("input", { type: "checkbox" });
          checks[i] = box;
          const have = state.projects.some((p) => p.github === c.github);
          const meta = [
            `<span class="star">★ ${c.stars}</span>`,
            c.tags[0] ? c.tags[0].toLowerCase() : "",
            c.updated ? "updated " + c.updated : "",
            have ? '<span class="arch">already added</span>' : "",
            c.archived ? '<span class="arch">archived</span>' : "",
          ].filter(Boolean).join("  ·  ");
          list.appendChild(node("div", { class: "eb-imp-row" }, box,
            node("div", {},
              node("div", { class: "nm" }, c.name),
              node("div", { class: "mt", html: meta }),
              c.blurb ? node("div", { class: "ds" }, c.blurb) : null)));
        });
        list.style.display = "block";
      } catch (e) { hint.textContent = ""; toast(e.message, true); }
    }

    const onSave = () => {
      const picked = candidates.filter((_, i) => checks[i] && checks[i].checked);
      if (!picked.length) { toast("Nothing selected", true); return false; }
      picked.forEach((c) => {
        const ex = state.projects.find((p) => p.github === c.github);
        if (ex) { ex.stars = c.stars; ex.updated = c.updated; }
        else state.projects.push({
          kind: c.kind, name: c.name, stars: c.stars, accent: c.accent,
          blurb: c.blurb, tags: c.tags, updated: c.updated, github: c.github,
        });
      });
      state.githubUsername = userInp.value.trim();
      commit();
    };

    modal("Import from GitHub", body, onSave);
  }

  /* ---- settings (site / hero / about) ------------------------------- */
  function openSettings() {
    const s = state;
    const body = node("div", { class: "eb-body" });
    const ins = {};
    const field = (key, label, val, type) => {
      body.appendChild(node("label", {}, label));
      let inp = type === "textarea" ? node("textarea", {}) : node("input", { type: type || "text" });
      inp.value = val == null ? "" : val;
      ins[key] = inp; body.appendChild(inp);
    };
    const sub = (t) => body.appendChild(node("div", { class: "eb-sub" }, t));

    sub("Identity");
    field("brand", "Brand", s.brand);
    field("owner", "Owner", s.owner);
    field("role", "Role", s.role);
    field("domain", "Domain", s.domain);
    field("year", "Year", s.year, "number");
    field("githubUsername", "GitHub username (optional)", s.githubUsername);
    field("youtubeChannelId", "YouTube channel ID (optional)", s.youtubeChannelId);

    sub("Hero (home page)");
    field("hero.command", "Command line", s.hero.command);
    field("hero.bootLines", "Boot lines (one per line)", (s.hero.bootLines || []).join("\n"), "textarea");
    field("hero.bio", "Bio", s.hero.bio, "textarea");

    sub("About page");
    field("about.who", "Who (paragraph 1)", s.about.who, "textarea");
    field("about.whoExtra", "Who (paragraph 2)", s.about.whoExtra, "textarea");
    field("about.howIWork", "How I work (one bullet per line)", (s.about.howIWork || []).join("\n"), "textarea");
    field("about.manifest", "Manifest (key: value per line)",
      Object.entries(s.about.manifest || {}).map(([k, v]) => `${k}: ${v}`).join("\n"), "textarea");

    const onSave = () => {
      s.brand = ins.brand.value; s.owner = ins.owner.value; s.role = ins.role.value;
      s.domain = ins.domain.value; s.year = parseInt(ins.year.value, 10) || s.year;
      s.githubUsername = ins.githubUsername.value; s.youtubeChannelId = ins.youtubeChannelId.value;
      s.hero.command = ins["hero.command"].value;
      s.hero.bootLines = splitLines(ins["hero.bootLines"].value);
      s.hero.bio = ins["hero.bio"].value;
      s.about.who = ins["about.who"].value;
      s.about.whoExtra = ins["about.whoExtra"].value;
      s.about.howIWork = splitLines(ins["about.howIWork"].value);
      s.about.manifest = parseKV(ins["about.manifest"].value);
      commit();
    };

    modal("Site settings", body, onSave);
  }

  /* ---- modal shell -------------------------------------------------- */
  function modal(title, bodyNode, onSave, onDelete) {
    const overlay = node("div", { class: "eb-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
    const close = () => overlay.remove();
    const actions = node("div", { class: "eb-actions" },
      onDelete ? node("button", { class: "eb-btn danger", onclick: () => { if (confirm("Delete this item?")) { onDelete(); } } }, "Delete") : node("span"),
      node("div", { class: "right" },
        node("button", { class: "eb-btn", onclick: close }, "Cancel"),
        node("button", { class: "eb-btn primary", onclick: () => onSave() }, "Save"))
    );
    overlay.appendChild(node("div", { class: "eb-modal" },
      node("h2", {}, title), bodyNode, actions));
    document.body.appendChild(overlay);
  }

  /* ---- persist + publish -------------------------------------------- */
  async function commit() {
    setStatus("saving…");
    try {
      const r = await fetch("/api/content", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
      if (!(await r.json()).ok) throw new Error("save failed");
      localStorage.setItem("eb-edit", "1");
      location.reload();
    } catch (e) {
      setStatus("error"); toast(e.message || "save failed", true);
    }
  }

  async function doPublish() {
    setStatus("publishing…");
    try {
      const r = await (await fetch("/api/publish", { method: "POST", body: "{}" })).json();
      if (!r.ok) throw new Error(r.error || "publish failed");
      setStatus("local");
      toast("Published → " + r.zip + "  (folder: " + r.dir + ")");
    } catch (e) {
      setStatus("local"); toast(e.message, true);
    }
  }

  /* ---- utils -------------------------------------------------------- */
  function setStatus(t) { const s = byId("eb-status"); if (s) s.textContent = t; }
  function toast(msg, isErr) {
    const t = node("div", { class: "eb-toast" + (isErr ? " err" : "") }, msg);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), isErr ? 6000 : 4500);
  }
  function readFile(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  const splitLines = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  function parseKV(s) {
    const o = {};
    splitLines(s).forEach((line) => {
      const i = line.indexOf(":");
      if (i > -1) o[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    });
    return o;
  }
  function singular(type) {
    return { projects: "project", videos: "video", thoughts: "thought" }[type] || type;
  }
})();
