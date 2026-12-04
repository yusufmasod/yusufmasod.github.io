/* Public ORCID works: render safely, with a daily repository snapshot as fallback. */
(function () {
  "use strict";
  var root = document.getElementById("orcid-publications");
  if (!root) return;
  var list = document.getElementById("orcid-publication-list");
  var status = document.getElementById("orcid-publication-status");
  var api = "https://pub.orcid.org/v3.0/0000-0002-5843-3736/works";
  var snapshot = "https://raw.githubusercontent.com/yusufmasod/yusufmasod.github.io/master/assets/data/orcid-works.json";
  var storageKey = "orcid-publications-0000-0002-5843-3736-v1";
  var types = new Set(["journal-article", "conference-paper", "conference-abstract", "conference-poster", "book", "book-chapter", "book-review", "journal-issue", "report", "review", "dissertation-thesis", "edited-book", "encyclopedia-entry", "magazine-article", "newspaper-article", "working-paper", "preprint", "technical-standard", "translation"]);
  function value(field) {
    return field && typeof field.value === "string" ? field.value.trim() : "";
  }
  function dateValue(work) {
    var d = work["publication-date"] || {};
    return [value(d.year), value(d.month), value(d.day)];
  }
  function doi(work) {
    var ids = (work["external-ids"] || {})["external-id"] || [];
    var id = ids.find(function (entry) {
      return String(entry["external-id-type"]).toLowerCase() === "doi" &&
        (!entry["external-id-relationship"] || entry["external-id-relationship"] === "self");
    });
    return id ? String(id["external-id-value"] || "").trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "") : "";
  }
  function safeLink(work, identifier) {
    if (/^10\.\d{4,9}\/\S+$/i.test(identifier)) {
      return "https://doi.org/" + identifier.split("/").map(encodeURIComponent).join("/");
    }
    try {
      var url = new URL(value(work.url));
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch (_) {}
    return "";
  }
  function normalize(data) {
    if (!data || !Array.isArray(data.group)) throw new Error("Invalid ORCID data");
    var seen = new Set();
    var works = [];
    data.group.forEach(function (group) {
      var summaries = (group["work-summary"] || []).filter(function (w) {
        return types.has(w.type) && value(w.title && w.title.title);
      });
      if (!summaries.length) return;
      var w = summaries[0];
      var title = value(w.title.title);
      var identifier = doi(w) || summaries.map(doi).find(Boolean) || "";
      var key = identifier ? identifier.toLowerCase() : title.toLowerCase() + "|" + dateValue(w)[0];
      if (seen.has(key)) return;
      seen.add(key);
      var contributors = ((w.contributors || {}).contributor || []).map(function (c) {
        return value(c["credit-name"]);
      }).filter(Boolean);
      works.push({
        title: title, journal: value(w["journal-title"]), date: dateValue(w),
        type: w.type, url: safeLink(w, identifier), authors: contributors
      });
    });
    return works.sort(function (a, b) {
      var da = a.date.map(function (v) { return v.padStart(2, "0"); }).join("-");
      var db = b.date.map(function (v) { return v.padStart(2, "0"); }).join("-");
      return db.localeCompare(da) || a.title.localeCompare(b.title);
    });
  }
  function render(works, source) {
    list.textContent = "";
    if (!works.length) {
      status.textContent = "No matching public publication records found on ORCID. Selected publications are listed above.";
      return;
    }
    works.forEach(function (work) {
      var item = document.createElement("li");
      var title = document.createElement(work.url ? "a" : "strong");
      title.textContent = work.title;
      if (work.url) {
        title.href = work.url;
        title.rel = "noopener noreferrer";
      }
      item.appendChild(title);
      var details = [work.authors.join(", "), work.journal, work.date[0], work.type.replace(/-/g, " ")].filter(Boolean);
      if (details.length) {
        var meta = document.createElement("small");
        meta.textContent = details.join(" · ");
        item.appendChild(document.createElement("br"));
        item.appendChild(meta);
      }
      item.style.marginBottom = "0.7em";
      list.appendChild(item);
    });
    status.textContent = works.length + " public publication records · " + source;
  }
  async function read(url, accept) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 8000);
    try {
      var response = await fetch(url, {headers: {Accept: accept}, signal: controller.signal});
      if (!response.ok) throw new Error("Publication source unavailable");
      return normalize(await response.json());
    } finally { clearTimeout(timer); }
  }
  function getCache() {
    try {
      var cache = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!cache || !Array.isArray(cache.works) || !Number.isFinite(cache.time)) return null;
      return cache;
    } catch (_) { return null; }
  }
  function saveCache(works) {
    if (!works.length) return;
    try { localStorage.setItem(storageKey, JSON.stringify({time: Date.now(), works: works})); } catch (_) {}
  }
  (async function () {
    var cache = getCache();
    if (cache && Date.now() - cache.time < 86400000) {
      render(cache.works, "Recently retrieved from ORCID");
      return;
    }
    try {
      var live = await read(api, "application/json");
      if (live.length) {
        saveCache(live);
        render(live, "Retrieved from ORCID");
        return;
      }
      if (!cache) {
        render(live, "Retrieved from ORCID");
        return;
      }
    } catch (_) {}
    try {
      var saved = await read(snapshot, "application/json");
      if (saved.length) {
        saveCache(saved);
        render(saved, "Saved ORCID records");
        return;
      }
    } catch (_) {}
    if (cache) {
      render(cache.works, "Previously retrieved ORCID records");
    } else {
      status.textContent = "The automatic list is temporarily unavailable. Please see the selected publications above or visit my ORCID profile.";
    }
  })();
})();
