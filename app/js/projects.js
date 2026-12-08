/**
 * Token Studio — Projects, Buckets, Storage Links & Wargame Pack Serializer
 * - Multi-project workspace management ("All Projects" + per-project views)
 * - Development Staging bucket + customizable force/category buckets
 * - Per-project & per-token storage path resolution (wargame/<bucket>/, imports/, orbat.csv, templates/)
 * - Full .wargame JSON, 11-column orbat.csv, and 12-column _display template.csv round-trip serialization
 */
(function (global) {
  "use strict";

  const RESERVED_ATTR_KEYS = new Set([
    "_clone", "_color", "_display", "_group", "_image",
    "_on", "_pos", "_revision", "_type", "team", "use",
  ]);
  const STRICT_NUM_RE = /^-?(0|[1-9]\d*)(\.\d+)?$/;

  const DEFAULT_BUCKETS = [
    {
      id: "development",
      label: "Development Area",
      shortLabel: "Development",
      badge: "DEV",
      isStaging: true,
      teamHint: "blue",
      description: "Work-in-progress staging shelf — sort finished tokens into force buckets below.",
    },
    {
      id: "blue",
      label: "Blue Force",
      shortLabel: "blue",
      badge: "BLUE",
      isStaging: false,
      teamHint: "blue",
      description: "Friendly coalition units -> wargame/blue/<token>.png",
    },
    {
      id: "uk_armour",
      label: "UK Armour & Mech",
      shortLabel: "uk_armour",
      badge: "ARM",
      isStaging: false,
      teamHint: "blue",
      description: "Armoured & mechanized units -> wargame/uk_armour/<token>.png",
    },
    {
      id: "raf",
      label: "Air & Aviation",
      shortLabel: "raf",
      badge: "AIR",
      isStaging: false,
      teamHint: "blue",
      description: "Fixed-wing & rotary aviation -> wargame/raf/<token>.png",
    },
    {
      id: "royal_navy",
      label: "Naval Forces",
      shortLabel: "royal_navy",
      badge: "NAV",
      isStaging: false,
      teamHint: "blue",
      description: "Surface fleet & submarines -> wargame/royal_navy/<token>.png",
    },
    {
      id: "red",
      label: "Red / OpFor",
      shortLabel: "red",
      badge: "RED",
      isStaging: false,
      teamHint: "red",
      description: "Opposing force units -> wargame/red/<token>.png",
    },
    {
      id: "green",
      label: "Green / Neutral",
      shortLabel: "green",
      badge: "GRN",
      isStaging: false,
      teamHint: "green",
      description: "Neutral / irregular forces -> wargame/green/<token>.png",
    },
    {
      id: "custom",
      label: "Custom Units",
      shortLabel: "custom",
      badge: "CST",
      isStaging: false,
      teamHint: "blue",
      description: "General custom tokens -> wargame/custom/<token>.png",
    },
  ];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function parseFiniteFloat(val, fallback) {
    const n = parseFloat(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function sanitizeName(raw, fallback) {
    const cleaned = String(raw || fallback || "token")
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!cleaned || /^\.+$/.test(cleaned)) return fallback || "token";
    return cleaned;
  }

  function sanitizeFolder(raw) {
    const parts = String(raw || "development")
      .replace(/\\/g, "/")
      .split("/")
      .map((s) => s.trim().replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, ""))
      .filter((s) => s && !/^\.+$/.test(s));
    return parts.join("/") || "development";
  }

  function sanitizeAttrKey(raw, fallback) {
    const k = String(raw || fallback || "stat")
      .trim()
      .replace(/^\/+/, "")
      .replace(/[^a-zA-Z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!k || RESERVED_ATTR_KEYS.has(k)) return fallback || "custom_stat";
    return k;
  }

  function ensureUniqueAttrKey(attrs, desiredKey, ignoreId) {
    const base = sanitizeAttrKey(desiredKey, "custom_stat");
    const used = new Set(
      (attrs || [])
        .filter((a) => a.id !== ignoreId)
        .map((a) => a.key)
    );
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base}_${n}`)) n++;
    return `${base}_${n}`;
  }

  function normalizeHex(raw, fallback) {
    const fb = fallback || "#000000";
    const s = String(raw || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
    if (/^[0-9a-fA-F]{6}$/.test(s)) return "#" + s.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    }
    return fb.toLowerCase();
  }

  function hexToRgba255(hex) {
    const h = normalizeHex(hex, "#000000").replace("#", "");
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      255,
    ];
  }

  function hexToRgbaFloat(hex) {
    const [r, g, b] = hexToRgba255(hex);
    return [
      Number((r / 255).toFixed(4)),
      Number((g / 255).toFixed(4)),
      Number((b / 255).toFixed(4)),
      1.0,
    ];
  }

  function rgbaToHex(rgba) {
    if (!Array.isArray(rgba) || rgba.length < 3) return "#000000";
    const isFloat = rgba.every((v) => Number(v) >= 0 && Number(v) <= 1.0);
    const scale = isFloat ? 255 : 1;
    const toH = (n) => clamp(Math.round(Number(n) * scale), 0, 255).toString(16).padStart(2, "0");
    return "#" + toH(rgba[0]) + toH(rgba[1]) + toH(rgba[2]);
  }

  function getBucketCatalog(tokens, customBuckets) {
    const byId = new Map();
    for (const b of DEFAULT_BUCKETS) {
      byId.set(b.id, { ...b, count: 0 });
    }
    for (const raw of Array.isArray(customBuckets) ? customBuckets : []) {
      const id = sanitizeFolder(typeof raw === "string" ? raw : raw?.id);
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          label: typeof raw === "object" && raw?.label ? raw.label : id,
          shortLabel: id,
          badge: id.slice(0, 3).toUpperCase(),
          isStaging: false,
          teamHint: id.includes("red") || id.includes("opfor") ? "red" : id.includes("green") ? "green" : "blue",
          description: `Custom bucket -> wargame/${id}/<token>.png`,
          count: 0,
        });
      }
    }
    for (const t of Array.isArray(tokens) ? tokens : []) {
      const id = sanitizeFolder(t.folder || "development");
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          label: id,
          shortLabel: id,
          badge: id.slice(0, 3).toUpperCase(),
          isStaging: false,
          teamHint: t.pieceTeam || "blue",
          description: `Bucket -> wargame/${id}/<token>.png`,
          count: 0,
        });
      }
      byId.get(id).count++;
    }
    return Array.from(byId.values());
  }

  function getProjectStorageInfo(projectName, tokens) {
    const slug = sanitizeName(projectName, "token_pack");
    const buckets = Array.from(
      new Set((tokens || []).map((t) => sanitizeFolder(t.folder || "development")))
    ).sort();

    return {
      projectSlug: slug,
      projectDirRel: `projects/${slug}/`,
      wargamePackRel: `imports/${slug}.wargame`,
      localWargameHref: `projects/${slug}/imports/${slug}.wargame`,
      orbatCsvRel: `wargame/import/orbat.csv`,
      localOrbatCsvHref: `projects/${slug}/wargame/import/orbat.csv`,
      templateCsvRel: `wargame/import/templates/${slug}.csv`,
      localTemplateCsvHref: `projects/${slug}/wargame/import/templates/${slug}.csv`,
      projectJsonRel: `projects/${slug}/${slug}.tokenstudio.json`,
      localManifestHref: `projects/${slug}/manifest.json`,
      buckets: buckets.map((b) => ({
        bucket: b,
        engineDir: `wargame/${b}/`,
        localDirHref: `projects/${slug}/wargame/${b}/`,
      })),
    };
  }

  function getTokenStoragePaths(projectName, token, explicitFileName) {
    const slug = sanitizeName(projectName, "token_pack");
    const bucket = sanitizeFolder(token?.folder || "development");
    const file = explicitFileName || sanitizeName(token?.name, "token");
    return {
      bucket,
      fileName: file,
      engineImage: `${bucket}/${file}.png`,
      wargameDiskPath: `wargame/${bucket}/${file}.png`,
      localPngHref: `projects/${slug}/wargame/${bucket}/${file}.png`,
      localPieceJsonHref: `projects/${slug}/pieces/${bucket}/${file}.json`,
    };
  }

  function resolveExportTokens(tokens) {
    const seenPng = new Set();
    const seenPiece = new Set();
    return (tokens || []).map((t) => {
      const folder = sanitizeFolder(t.folder);
      const base = sanitizeName(t.name, "token");
      let fileName = base;
      let fn = 2;
      while (seenPng.has(`${folder}/${fileName}`)) fileName = `${base}_${fn++}`;
      seenPng.add(`${folder}/${fileName}`);

      let pieceId = base;
      let pn = 2;
      while (seenPiece.has(pieceId)) pieceId = `${base}_${pn++}`;
      seenPiece.add(pieceId);

      return { token: t, folder, fileName, pieceId };
    });
  }

  function buildWargamePiece(t, idx, fileName, folder, projectName) {
    const id = fileName || sanitizeName(t.name, "token");
    const sub = folder || sanitizeFolder(t.folder);
    const projSlug = sanitizeName(projectName, "token_pack");
    const display = [{ value: "/text" }];
    const extra = {};

    for (const a of t.attributes || []) {
      const key = String(a.key || "").trim().replace(/^\/+/, "");
      if (!key || RESERVED_ATTR_KEYS.has(key)) continue;
      const raw = String(a.value ?? "").trim();
      extra[key] = key !== "text" && STRICT_NUM_RE.test(raw) ? Number(raw) : raw;

      if (a.display) {
        const entry = {
          alignment: (a.hAlign ?? 1) | (a.vAlign ?? 8),
          clip: !!a.clip,
          position: [Number((a.nx ?? 0.5).toFixed(4)), Number((a.ny ?? 0.5).toFixed(4))],
          value: `/${key}`,
          wrap: !!a.wrap,
        };
        const hexCol = normalizeHex(a.color, "#000000");
        if (hexCol !== "#000000") entry.color = hexToRgbaFloat(hexCol);
        const fs = Math.round(a.fontSize || 20);
        if (fs !== 20) entry.font_size = fs;
        const rot = Math.round(a.rotation || 0);
        if (rot !== 0) entry.rotation = rot;

        if (key === "text") display[0] = entry;
        else display.push(entry);
      }
    }

    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const posX = Number((col * 3.5 - 5.25).toFixed(2));
    const posZ = Number((row * 3.5 + 2.0).toFixed(2));

    return {
      ...extra,
      _color: [1.0, 1.0, 1.0, 1.0],
      _display: display,
      _group: (t.pieceGroup || `${projSlug}_${sub}`).trim(),
      _image: `${sub}/${id}.png`,
      _on: t.pieceOn || "",
      _pos: [posX, 0.0, posZ],
      _revision: 1,
      _type: "Piece",
      team: t.pieceTeam || "blue",
      text: extra.text !== undefined ? String(extra.text) : "",
      use: t.pieceUse || "force",
    };
  }

  function buildWargamePack(tokens, projectName) {
    const groups = {};
    const pieces = {};
    const projSlug = sanitizeName(projectName, "token_pack");
    const resolved = resolveExportTokens(tokens);

    resolved.forEach(({ token, folder, fileName, pieceId }, idx) => {
      const piece = buildWargamePiece(token, idx, fileName, folder, projSlug);
      if (piece._group) groups[piece._group] = { locked: false, selectable: true };
      pieces[pieceId] = piece;
    });

    return {
      chat: [],
      groups,
      info: {
        _current: 1,
        _history: 1,
        _schema: 4,
        _timestamp: Math.floor(Date.now() / 1000),
        name: projSlug,
      },
      pieces,
      tablesurfaces: {},
    };
  }

  function buildOrbatCsv(tokens, projectName, templateName) {
    const projSlug = sanitizeName(projectName, "token_pack");
    const tpl = sanitizeName(templateName || projSlug, "default");
    const resolved = resolveExportTokens(tokens);
    const header = [
      "unit_name", "_group", "_image", "_template",
      "position_x", "position_y", "combat_strength", "health", "movement", "team", "use",
    ];
    const esc = (v) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [header.join(",")];
    resolved.forEach(({ token, folder, fileName, pieceId }, idx) => {
      const attrMap = new Map((token.attributes || []).map((a) => [a.key, a.value]));
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      rows.push([
        pieceId,
        (token.pieceGroup || `${projSlug}_${folder}`).trim(),
        `${folder}/${fileName}.png`,
        tpl,
        Number((col * 3.5).toFixed(2)),
        Number((row * 3.5).toFixed(2)),
        attrMap.get("combat_strength") ?? "10",
        attrMap.get("health") ?? "100%",
        attrMap.get("movement") ?? "M8",
        token.pieceTeam || "blue",
        token.pieceUse || "force",
      ].map(esc).join(","));
    });
    return rows.join("\n") + "\n";
  }

  function buildTemplateCsv(token) {
    const rows = ["value,font_size,position_x,position_y,color_r,color_g,color_b,color_a,alignment,rotation,clip,wrap"];
    for (const a of (token && token.attributes) || []) {
      if (!a.display) continue;
      const key = String(a.key || "").trim().replace(/^\/+/, "");
      if (!key) continue;
      const [r, g, b, al] = hexToRgba255(a.color);
      rows.push([
        `/${key}`,
        Math.round(a.fontSize || 20),
        Number((a.nx ?? 0.5).toFixed(4)),
        Number((a.ny ?? 0.5).toFixed(4)),
        r, g, b, al,
        (a.hAlign ?? 1) | (a.vAlign ?? 8),
        Math.round(a.rotation || 0),
        a.clip ? "TRUE" : "FALSE",
        a.wrap ? "TRUE" : "FALSE",
      ].join(","));
    }
    return rows.join("\n") + "\n";
  }

  function parseCsvRow(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseTemplateCsvText(csvText, tplName) {
    const clean = String(csvText || "").replace(/^\uFEFF/, "");
    const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error("Template CSV needs a header and at least one field row.");
    const headers = parseCsvRow(lines[0]);
    const idx = (col) => headers.indexOf(col);
    if (idx("value") === -1) throw new Error("Template CSV is missing the required 'value' column.");
    const slots = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvRow(lines[i]);
      if (cols.length < 2) continue;
      const key = (cols[idx("value")] || "text").replace(/^\/+/, "");
      const align = Number(cols[idx("alignment")] ?? 9);
      const hAlign = align & 2 ? 2 : align & 4 ? 4 : 1;
      const vAlign = align & 8 ? 8 : align & 16 ? 16 : 0;
      const rgba = [
        Number(cols[idx("color_r")] ?? 0),
        Number(cols[idx("color_g")] ?? 0),
        Number(cols[idx("color_b")] ?? 0),
        Number(cols[idx("color_a")] ?? 255),
      ];
      slots.push({
        key,
        defaultValue: key === "health" ? "100%" : key === "combat_strength" ? "10" : key === "movement" ? "M8" : "",
        display: true,
        nx: clamp(parseFiniteFloat(cols[idx("position_x")], 0.5), 0, 1),
        ny: clamp(parseFiniteFloat(cols[idx("position_y")], 0.5), 0, 1),
        fontSize: clamp(Math.round(parseFiniteFloat(cols[idx("font_size")], 20)), 6, 120),
        color: rgbaToHex(rgba),
        hAlign,
        vAlign,
        rotation: parseFiniteFloat(cols[idx("rotation")], 0),
        clip: String(cols[idx("clip")] || "").toUpperCase() === "TRUE",
        wrap: String(cols[idx("wrap")] || "").toUpperCase() === "TRUE",
      });
    }
    if (slots.length === 0) throw new Error("No valid template rows found in CSV.");
    return { id: "tpl_" + Date.now(), name: tplName || "Imported Template", slots };
  }

  function importWargamePieces(wgData, createTokenFn, nextAttrIdFn) {
    const pieces = wgData?.pieces;
    if (!pieces || typeof pieces !== "object") throw new Error("No 'pieces' found in .wargame file.");
    const imported = [];
    const allocAttrId = typeof nextAttrIdFn === "function" ? nextAttrIdFn : (() => Date.now() + Math.floor(Math.random() * 10000));

    const buildAttrFromEntry = (key, value, isDefault, d) => {
      const align = Number(d?.alignment ?? 9);
      return {
        id: allocAttrId(),
        key,
        value: String(value ?? ""),
        isDefault,
        display: !!(d && Array.isArray(d.position)),
        nx: clamp(parseFiniteFloat(d?.position?.[0], 0.5), 0, 1),
        ny: clamp(parseFiniteFloat(d?.position?.[1], 0.5), 0, 1),
        fontSize: clamp(Math.round(parseFiniteFloat(d?.font_size, 20)), 6, 120),
        color: d?.color ? rgbaToHex(d.color) : "#000000",
        hAlign: align & 2 ? 2 : align & 4 ? 4 : 1,
        vAlign: align & 8 ? 8 : align & 16 ? 16 : 0,
        rotation: parseFiniteFloat(d?.rotation, 0),
        wrap: !!d?.wrap,
        clip: !!d?.clip,
      };
    };

    for (const [id, p] of Object.entries(pieces)) {
      if (!p || typeof p !== "object") continue;
      const imgParts = String(p._image || "").split("/");
      const folder = sanitizeFolder(imgParts.length > 1 ? imgParts.slice(0, -1).join("/") : (p._group || "custom"));
      const bg = p.team === "red" ? "#F7D1DC" : p.team === "green" ? "#DCE6D5" : "#D2F4F3";
      const tok = createTokenFn(id, folder, bg, true);
      tok.pieceTeam = String(p.team || "blue");
      tok.pieceUse = String(p.use || "force");
      tok.pieceGroup = String(p._group || folder);
      tok.pieceOn = String(p._on || "");

      const displayMap = new Map();
      for (const d of Array.isArray(p._display) ? p._display : []) {
        if (d && d.value) displayMap.set(String(d.value).replace(/^\/+/, ""), d);
      }
      const attrs = [];
      for (const defKey of ["combat_strength", "health", "movement", "text"]) {
        attrs.push(buildAttrFromEntry(defKey, p[defKey] !== undefined ? p[defKey] : "", true, displayMap.get(defKey)));
      }
      const seenDisplayKeys = new Set(["combat_strength", "health", "movement", "text"]);
      for (const [k, v] of Object.entries(p)) {
        if (RESERVED_ATTR_KEYS.has(k) || k.startsWith("_") || seenDisplayKeys.has(k)) continue;
        const cleanKey = ensureUniqueAttrKey(attrs, sanitizeAttrKey(k, "stat"), null);
        seenDisplayKeys.add(k);
        attrs.push(buildAttrFromEntry(cleanKey, v, false, displayMap.get(k)));
      }
      for (const [dispKey, d] of displayMap.entries()) {
        if (seenDisplayKeys.has(dispKey) || RESERVED_ATTR_KEYS.has(dispKey) || dispKey.startsWith("_")) continue;
        const cleanKey = ensureUniqueAttrKey(attrs, sanitizeAttrKey(dispKey, "stat"), null);
        attrs.push(buildAttrFromEntry(cleanKey, "", false, d));
      }
      tok.attributes = attrs;
      imported.push(tok);
    }
    return imported;
  }

  /**
   * Build a curated starter workspace with 2 projects and ready-to-edit tactical tokens
   * sorted across the Development Staging bucket and operational buckets.
   */
  function buildStarterWorkspaceProjects(createPresetTokenFn) {
    const jointTokens = [
      createPresetTokenFn({
        name: "b_challenger2_sqn",
        folder: "uk_armour",
        bgColor: "#D2F4F3",
        width: 290,
        height: 224,
        silhouetteId: "challenger_2",
        label: "CHALLENGER 2 SQN",
        team: "blue",
        group: "jtf_blue_orbat",
        combatStrength: "22",
        health: "100%",
        movement: "M8",
        includeRightStatBoxes: true,
      }),
      createPresetTokenFn({
        name: "b_boxer_mech_inf",
        folder: "uk_armour",
        bgColor: "#D2F4F3",
        width: 290,
        height: 224,
        silhouetteId: "boxer_8x8",
        label: "1 MECH INF BN",
        team: "blue",
        group: "jtf_blue_orbat",
        combatStrength: "16",
        health: "100%",
        movement: "M10",
        includeRightStatBoxes: true,
      }),
      createPresetTokenFn({
        name: "b_typhoon_fgr4_flt",
        folder: "raf",
        bgColor: "#D2F4F3",
        width: 290,
        height: 224,
        silhouetteId: "eurofighter_typhoon",
        label: "II (AC) SQN RAF",
        team: "blue",
        group: "jtf_air_wing",
        combatStrength: "28",
        health: "100%",
        movement: "A24",
        includeRightStatBoxes: true,
      }),
      createPresetTokenFn({
        name: "b_type45_daring",
        folder: "royal_navy",
        bgColor: "#DCE6D5",
        width: 290,
        height: 224,
        silhouetteId: "uk_type45_destroyer",
        label: "HMS DARING D32",
        team: "blue",
        group: "jtf_naval_tg",
        combatStrength: "24",
        health: "100%",
        movement: "N12",
        includeRightStatBoxes: true,
      }),
      createPresetTokenFn({
        name: "draft_recon_jackal",
        folder: "development",
        bgColor: "#F3E8D2",
        width: 290,
        height: 224,
        silhouetteId: "uk_jackal_recon",
        label: "RECON TRP (WIP)",
        team: "blue",
        group: "jtf_recon_dev",
        combatStrength: "8",
        health: "100%",
        movement: "M14",
        includeRightStatBoxes: true,
      }),
    ];

    const opforTokens = [
      createPresetTokenFn({
        name: "r_2s19_msta_bty",
        folder: "red",
        bgColor: "#F7D1DC",
        width: 290,
        height: 224,
        silhouetteId: "msta_s_sph",
        label: "2S19 ARTY BTY",
        team: "red",
        group: "opfor_1st_regt",
        combatStrength: "18",
        health: "100%",
        movement: "M6",
        includeRightStatBoxes: true,
      }),
    ];

    return [
      {
        id: "proj_joint_task_force",
        name: "joint_task_force",
        customBuckets: ["uk_armour", "raf", "royal_navy"],
        tokens: jointTokens,
      },
      {
        id: "proj_opfor_brigade",
        name: "opfor_brigade",
        customBuckets: ["red"],
        tokens: opforTokens,
      },
    ];
  }

  global.TokenStudio = global.TokenStudio || {};
  global.TokenStudio.Projects = {
    RESERVED_ATTR_KEYS,
    STRICT_NUM_RE,
    DEFAULT_BUCKETS,
    sanitizeName,
    sanitizeFolder,
    sanitizeAttrKey,
    ensureUniqueAttrKey,
    normalizeHex,
    hexToRgba255,
    hexToRgbaFloat,
    rgbaToHex,
    getBucketCatalog,
    getProjectStorageInfo,
    getTokenStoragePaths,
    resolveExportTokens,
    buildWargamePiece,
    buildWargamePack,
    buildOrbatCsv,
    buildTemplateCsv,
    parseCsvRow,
    parseTemplateCsvText,
    importWargamePieces,
    buildStarterWorkspaceProjects,
  };
})(window);
