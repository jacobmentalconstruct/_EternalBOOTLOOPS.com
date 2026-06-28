/* =============================================================
   ETERNAL BOOT LOOPS — tiny markdown renderer + document reader
   Dependency-free so the published site stays self-contained.
   Supports: headings, bold, italic, inline code, fenced code,
   blockquotes, ordered/unordered lists, links, images, hr,
   paragraphs with soft line breaks. Plain .txt is rendered too.
   ============================================================= */

(function () {
  "use strict";
  // private-use sentinels that will never appear in real text
  const OPEN = String.fromCharCode(0xE000);
  const CLOSE = String.fromCharCode(0xE001);
  const esc = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function inline(s) {
    const spans = [];
    s = s.replace(/`([^`]+)`/g, (m, c) => {
      spans.push("<code>" + esc(c) + "</code>");
      return OPEN + "S" + (spans.length - 1) + CLOSE;
    });
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^_\w])_([^_\s][^_]*?)_/g, "$1<em>$2</em>");
    s = s.replace(new RegExp(OPEN + "S(\\d+)" + CLOSE, "g"), (m, i) => spans[+i]);
    return s;
  }

  function mdToHtml(src) {
    const codes = [];
    src = src.replace(/```([\w-]*)\n([\s\S]*?)```/g, (m, lang, body) => {
      codes.push('<pre class="code"><code>' + esc(body.replace(/\n$/, "")) + "</code></pre>");
      return OPEN + "B" + (codes.length - 1) + CLOSE;
    });

    const lines = src.replace(/\r\n?/g, "\n").split("\n");
    const blockToken = new RegExp("^" + OPEN + "B\\d+" + CLOSE + "$");
    const out = [];
    let i = 0, m;
    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();
      if (blockToken.test(t)) { out.push(t); i++; continue; }
      if (t === "") { i++; continue; }
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        const n = m[1].length;
        out.push("<h" + n + ">" + inline(m[2].trim()) + "</h" + n + ">"); i++; continue;
      }
      if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, "")); i++;
        }
        out.push("<blockquote>" + mdToHtml(buf.join("\n")) + "</blockquote>"); continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          buf.push("<li>" + inline(lines[i].replace(/^\s*[-*+]\s+/, "")) + "</li>"); i++;
        }
        out.push("<ul>" + buf.join("") + "</ul>"); continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          buf.push("<li>" + inline(lines[i].replace(/^\s*\d+\.\s+/, "")) + "</li>"); i++;
        }
        out.push("<ol>" + buf.join("") + "</ol>"); continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() !== "" &&
        !/^(#{1,6})\s|^\s*>|^\s*[-*+]\s+|^\s*\d+\.\s+|^\s*(?:---|\*\*\*|___)\s*$/.test(lines[i]) &&
        !blockToken.test(lines[i].trim())) {
        buf.push(lines[i]); i++;
      }
      out.push("<p>" + inline(buf.join("\n")).replace(/\n/g, "<br>") + "</p>");
    }
    let html = out.join("\n");
    html = html.replace(new RegExp(OPEN + "B(\\d+)" + CLOSE, "g"), (m2, idx) => codes[+idx]);
    return html;
  }

  function txtToHtml(text) {
    return text.replace(/\r\n?/g, "\n").split(/\n{2,}/)
      .map((b) => "<p>" + esc(b).replace(/\n/g, "<br>") + "</p>").join("\n");
  }

  window.mdToHtml = mdToHtml;
  window.txtToHtml = txtToHtml;

  /* ---- document reader (runs only on the reader page) --------------- */
  function boot() {
    const mount = document.getElementById("doc-mount");
    if (!mount || typeof SITE === "undefined") return;
    const params = new URLSearchParams(location.search);
    const slug = params.get("slug");
    const idx = params.get("i");
    const list = SITE.thoughts || [];
    let t = null;
    if (slug) t = list.find((x) => x.slug === slug);
    if (!t && idx != null) t = list[+idx];
    if (!t) { mount.innerHTML = '<p class="doc-missing">Document not found.</p>'; return; }

    document.title = (t.title || "Untitled") + " // " + (SITE.brand || "");
    const head = document.getElementById("doc-head");
    if (head) {
      head.innerHTML =
        '<span class="date">' + (t.date || "") + "</span>" +
        "<h1>" + (t.title || "Untitled") + "</h1>";
    }
    if (!t.file) { mount.innerHTML = "<p>" + (t.blurb || "") + "</p>"; return; }

    fetch(t.file)
      .then((r) => { if (!r.ok) throw new Error(); return r.text(); })
      .then((text) => {
        mount.innerHTML = t.format === "txt" ? txtToHtml(text) : mdToHtml(text);
      })
      .catch(() => {
        mount.innerHTML = '<p class="doc-missing">Could not load ' + t.file + ".</p>";
      });
  }
  boot();
})();
