/* =============================================================
   ETERNAL BOOT LOOPS — renderer
   Injects shared nav/footer and fills content from config.js.
   Each page sets <body data-page="home|projects|videos|thoughts|about">
   and provides mount points by id. No content lives here.
   ============================================================= */

(function () {
  const el = (id) => document.getElementById(id);
  const page = document.body.dataset.page || "home";

  const NAV = [
    ["home", "index.html"],
    ["projects", "projects.html"],
    ["videos", "videos.html"],
    ["thoughts", "thoughts.html"],
    ["about", "about.html"],
  ];

  /* ---- shared chrome ------------------------------------------------- */
  function header() {
    const links = NAV.map(
      ([name, href]) =>
        `<a href="${href}" class="${name === page ? "active" : ""}">${name}</a>`
    ).join("");
    return `
      <header class="topbar"><div class="wrap">
        <a class="brand" href="index.html">${SITE.brand}</a>
        <nav class="nav">${links}</nav>
        <span class="whoami">${SITE.owner} &middot; ${SITE.role}</span>
      </div></header>`;
  }

  function footer() {
    return `
      <footer class="footer"><div class="wrap">
        <div class="seg">
          <span class="ok">runtime: ok</span>
          <span>session: visitor</span>
          <span>build: ${SITE.domain}</span>
        </div>
        <span>&copy; ${SITE.year} ${SITE.owner}</span>
      </div></footer>`;
  }

  /* ---- component renderers ------------------------------------------- */
  function projectCard(p) {
    const tags = p.tags.map((t) => `<span class="tag">${t}</span>`).join("");
    return `
      <article class="card ${p.accent}">
        <div class="card-top">
          <span class="kind">${p.kind}</span>
          <span class="stars">&#9733; ${p.stars}</span>
        </div>
        <h3>${p.name}</h3>
        <p class="blurb">${p.blurb}</p>
        <div class="tags">${tags}</div>
        <div class="card-foot">
          <span>updated ${p.updated}</span>
          <a class="link" href="${p.github}" target="_blank" rel="noopener">view on github &rarr;</a>
        </div>
      </article>`;
  }

  function videoCard(v) {
    const thumb = v.thumb
      ? `<img src="${v.thumb}" alt="">`
      : `no preview &middot; placeholder`;
    return `
      <article class="vid">
        <a class="thumb" href="${v.url}" target="_blank" rel="noopener">${thumb}<span class="play">&#9658;</span></a>
        <div class="vmeta">
          <span class="vtag">transmission &middot; ${v.date}</span>
          <h3>${v.title}</h3>
          <p>${v.blurb}</p>
        </div>
      </article>`;
  }

  function thoughtRow(t, i) {
    const href = t.file
      ? `thought.html?slug=${encodeURIComponent(t.slug || "")}&i=${i}`
      : (t.url || "#");
    const badge = t.file ? `<span class="t-doc">doc</span>` : "";
    return `
      <a class="thought" href="${href}">
        <span class="date">${t.date}</span><span class="t-title">${t.title}</span>${badge}
        <p class="t-blurb">${t.blurb}</p>
      </a>`;
  }

  /* ---- mount --------------------------------------------------------- */
  const headEl = el("site-header");
  const footEl = el("site-footer");
  if (headEl) headEl.outerHTML = header();
  if (footEl) footEl.outerHTML = footer();

  // hero (home)
  if (el("hero-term")) {
    const h = SITE.hero || {};
    const lines = (h.bootLines || [])
      .map((t, i) => `<div class="${i === 0 ? "ok" : "live"}">${t}</div>`)
      .join("");
    el("hero-term").innerHTML =
      `<div class="cmd">${h.command || ""}</div>${lines}<div class="cursor"></div>`;
  }
  if (el("hero-bio")) el("hero-bio").textContent = (SITE.hero || {}).bio || "";

  // lists: home shows a slice; dedicated pages show all
  if (el("projects-mount")) {
    const list = page === "home" ? SITE.projects.slice(0, 3) : SITE.projects;
    el("projects-mount").innerHTML = list.map(projectCard).join("");
  }
  if (el("videos-mount")) {
    const list = page === "home" ? SITE.videos.slice(0, 3) : SITE.videos;
    el("videos-mount").innerHTML = list.map(videoCard).join("");
  }
  if (el("thoughts-mount")) {
    const list = page === "home" ? SITE.thoughts.slice(0, 2) : SITE.thoughts;
    el("thoughts-mount").innerHTML = list.map(thoughtRow).join("");
  }

  // counts in panel headers (data-count="projects|videos|thoughts")
  document.querySelectorAll("[data-count]").forEach((n) => {
    const key = n.dataset.count;
    if (SITE[key]) n.textContent = SITE[key].length;
  });
})();
