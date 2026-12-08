/**
 * Token Studio — Hardened Lightweight Controller
 * - Direct photo-editor canvas tools (Select/Move/Scale/Rotate, Sharp Square, Circle, Text, PNG drop/paste)
 * - Live Piece Data table, normalized _display templates, & exact .wargame / .csv parity
 * - 160 offline military & UK/MOD silhouettes + CORS-safe Wikimedia Commons browser
 * - Cached All Tokens gallery with filtered bulk operations & structured ZIP export
 */
(function (global) {
  "use strict";

  const {
    BG_SWATCHES,
    getViewScale,
    getLayerBounds,
    getAttrVisualBox,
    getHandlePositions,
    hitTestBox,
    renderEditorCanvas,
    renderTokenToPngBlob,
    renderTokenSheetToPngBlob,
    renderTokenThumbnailDataUrl,
  } = global.TokenStudio.Renderer;

  const {
    BUILTIN_SILHOUETTES,
    WIKIMEDIA_PRESETS,
    isOnline,
    queryWikimediaCommons,
    loadRemoteAssetAsDataUri,
  } = global.TokenStudio.Library;

  const { createZipBlob } = global.TokenStudio.Zip;

  const {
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
    parseTemplateCsvText,
    importWargamePieces: importPiecesWithFactory,
    buildStarterWorkspaceProjects,
  } = global.TokenStudio.Projects;

  const STORAGE_KEY = "token_studio_workspace_v3";
  const LEGACY_STORAGE_KEY = "token_studio_workspace_v2";
  const TPL_STORAGE_KEY = "token_studio_templates_v1";

  let nextUid = 1;
  let nextLayerId = 1;
  let nextAttrId = 1;

  const BUILTIN_TEMPLATES = [
    {
      id: "tpl_standard_3box",
      name: "3-Box Default (Right Column)",
      slots: [
        { key: "combat_strength", defaultValue: "10", display: true, nx: 0.832, ny: 0.142, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "health", defaultValue: "100%", display: true, nx: 0.832, ny: 0.387, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "movement", defaultValue: "M8", display: true, nx: 0.841, ny: 0.581, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
      ],
    },
    {
      id: "tpl_4corner",
      name: "4-Corner Stats",
      slots: [
        { key: "text", defaultValue: "1-64", display: true, nx: 0.14, ny: 0.14, fontSize: 16, color: "#000000", hAlign: 2, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "health", defaultValue: "100%", display: true, nx: 0.86, ny: 0.14, fontSize: 16, color: "#000000", hAlign: 4, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "combat_strength", defaultValue: "10", display: true, nx: 0.14, ny: 0.86, fontSize: 18, color: "#000000", hAlign: 2, vAlign: 16, rotation: 0, wrap: false, clip: false },
        { key: "movement", defaultValue: "M8", display: true, nx: 0.86, ny: 0.86, fontSize: 18, color: "#000000", hAlign: 4, vAlign: 16, rotation: 0, wrap: false, clip: false },
      ],
    },
    {
      id: "tpl_bottom_bar",
      name: "Bottom Stat Bar",
      slots: [
        { key: "combat_strength", defaultValue: "10", display: true, nx: 0.2, ny: 0.88, fontSize: 18, color: "#000000", hAlign: 1, vAlign: 16, rotation: 0, wrap: false, clip: false },
        { key: "health", defaultValue: "100%", display: true, nx: 0.5, ny: 0.88, fontSize: 18, color: "#000000", hAlign: 1, vAlign: 16, rotation: 0, wrap: false, clip: false },
        { key: "movement", defaultValue: "M8", display: true, nx: 0.8, ny: 0.88, fontSize: 18, color: "#000000", hAlign: 1, vAlign: 16, rotation: 0, wrap: false, clip: false },
      ],
    },
    {
      id: "tpl_data_only",
      name: "Data Only (No Overlays on Token)",
      slots: [
        { key: "combat_strength", defaultValue: "10", display: false, nx: 0.832, ny: 0.142, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "health", defaultValue: "100%", display: false, nx: 0.832, ny: 0.387, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
        { key: "movement", defaultValue: "M8", display: false, nx: 0.841, ny: 0.581, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
      ],
    },
  ];

  const state = {
    view: "editor",
    activeTool: "select",
    zoom: null,
    spaceHeld: false,
    snapGridSize: 0,
    centerGuides: { x: false, y: false },
    showLiveAttrs: true,
    customTemplates: [],
    projects: [],
    activeProjectId: "",
    projectName: "joint_task_force",
    tokens: [],
    activeTokenIdx: 0,
    lockSquare: false,
    history: [],
    historyIdx: -1,
    builtinCatFilter: "All",
    builtinSearch: "",
    wikiResults: [],
    wikiLoading: false,
    wikiLoadingMore: false,
    wikiError: "",
    wikiLastQueryMode: "",
    wikiLastQueryText: "",
    wikiLastQueryLabel: "",
    wikiNextCursor: null,
    wikiActivePresetId: "",
    wikiReqSeq: 0,
    mgrProjectScope: "ALL_PROJECTS",
    mgrShowPaths: false,
    mgrGroupByBucket: true,
    mgrSearch: "",
    mgrFolderFilter: "ALL",
    mgrSelectedUids: new Set(),
  };

  /** @type {Map<string, HTMLImageElement>} */
  const imgCache = new Map();
  /** @type {Map<number, { hash: string, url: string }>} */
  const mgrThumbCache = new Map();

  let toastTimer = null;
  let arrowHistTimer = null;
  let quotaWarned = false;
  let dragOp = null;
  let panOp = null;
  let layerClipboard = null;
  let lastInspectorKey = "";
  let lastInspectorSync = null;

  // --- Utilities ---

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function parseFiniteFloat(val, fallback) {
    const n = typeof val === "number" ? val : parseFloat(String(val ?? "").trim());
    return Number.isFinite(n) ? n : fallback;
  }

  function copyTextToClipboard(text, label) {
    const val = String(text || "");
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(val).then(
        () => showToast(`Copied ${label || "path"}: ${val}`),
        () => showToast(`${label || "Path"}: ${val}`)
      );
    } else {
      showToast(`${label || "Path"}: ${val}`);
    }
  }

  function getActiveProject() {
    let p = state.projects.find((x) => x.id === state.activeProjectId);
    if (!p && state.projects.length > 0) {
      p = state.projects[0];
      state.activeProjectId = p.id;
    }
    return p || null;
  }

  function syncActiveProjectRefs() {
    const p = getActiveProject();
    if (!p) return;
    p.name = sanitizeName(p.name, "token_pack");
    if (!Array.isArray(p.customBuckets)) p.customBuckets = [];
    if (!Array.isArray(p.tokens) || p.tokens.length === 0) {
      p.tokens = [createToken("draft_unit_1", "development", "#D2F4F3", true)];
    }
    state.projectName = p.name;
    state.tokens = p.tokens;
    state.activeTokenIdx = clamp(state.activeTokenIdx, 0, p.tokens.length - 1);
    const activeTok = getActiveToken();
    if (activeTok) state.lockSquare = activeTok.width === activeTok.height;
  }

  function syncToActiveProject() {
    const p = getActiveProject();
    if (!p) return;
    p.name = sanitizeName(state.projectName, "token_pack");
    state.projectName = p.name;
    p.tokens = state.tokens;
  }

  function getTotalTokensCount() {
    return state.projects.reduce((sum, p) => sum + ((p.tokens && p.tokens.length) || 0), 0);
  }

  function findTokenProjectAndIndex(uid) {
    for (const proj of state.projects) {
      const idx = (proj.tokens || []).findIndex((t) => t.uid === uid);
      if (idx !== -1) return { proj, idx, token: proj.tokens[idx] };
    }
    return null;
  }

  function isDarkHex(hex) {
    const h = normalizeHex(hex, "#d2f4f3").slice(1);
    const toLin = (c) => {
      const s = parseInt(c, 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * toLin(h.slice(0, 2)) + 0.7152 * toLin(h.slice(2, 4)) + 0.0722 * toLin(h.slice(4, 6));
    return lum < 0.35;
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  function getActiveToken() {
    return state.tokens[state.activeTokenIdx] || state.tokens[0];
  }

  function getDisplayScale() {
    const canvas = document.getElementById("tokenCanvas");
    const t = getActiveToken();
    if (!canvas || !t || !t.width) return 1;
    const w = canvas.getBoundingClientRect().width;
    return w > 0 ? w / t.width : getViewScale(t);
  }

  function ensureImageLoaded(src) {
    if (!src || imgCache.has(src)) return;
    const img = new Image();
    img.onload = () => {
      mgrThumbCache.clear();
      renderStage();
      if (state.view === "manager") renderManagerView();
    };
    img.src = src;
    imgCache.set(src, img);
  }

  function awaitTokenImages(tokens) {
    const srcs = new Set();
    for (const t of tokens) {
      if (t.bgImage) srcs.add(t.bgImage);
      for (const l of t.layers || []) {
        if (l.type === "image" && l.src) srcs.add(l.src);
      }
    }
    const pending = [];
    for (const src of srcs) {
      ensureImageLoaded(src);
      const img = imgCache.get(src);
      if (img && !img.complete) {
        pending.push(
          new Promise((res) => {
            img.addEventListener("load", res, { once: true });
            img.addEventListener("error", res, { once: true });
          })
        );
      }
    }
    return Promise.all(pending);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function downloadText(text, filename, mime) {
    downloadBlob(new Blob([text], { type: mime || "text/plain;charset=utf-8" }), filename);
  }

  function enableLivePreview() {
    state.showLiveAttrs = true;
    const chk = document.getElementById("chkPreviewLive");
    if (chk) chk.checked = true;
  }

  // --- Token & Layer Factory ---

  function createDefaultAttributes(label) {
    return [
      { id: nextAttrId++, key: "combat_strength", value: "10", isDefault: true, display: true, nx: 0.832, ny: 0.142, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
      { id: nextAttrId++, key: "health", value: "100%", isDefault: true, display: true, nx: 0.832, ny: 0.387, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
      { id: nextAttrId++, key: "movement", value: "M8", isDefault: true, display: true, nx: 0.841, ny: 0.581, fontSize: 20, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
      { id: nextAttrId++, key: "text", value: label || "", isDefault: true, display: false, nx: 0.5, ny: 0.14, fontSize: 18, color: "#000000", hAlign: 1, vAlign: 8, rotation: 0, wrap: false, clip: false },
    ];
  }

  function getStarterSilhouette() {
    return (
      BUILTIN_SILHOUETTES.find((s) => s.id === "challenger_2") ||
      BUILTIN_SILHOUETTES.find((s) => s.id === "uk_challenger_mbt") ||
      BUILTIN_SILHOUETTES[0]
    );
  }

  function createToken(name, folder, bgColor, withStarterSilhouette) {
    const w = 290;
    const h = 224;
    const bg = bgColor || "#D2F4F3";
    const fgCol = isDarkHex(bg) ? "#f8fafc" : "#111111";
    const layers = [];

    if (withStarterSilhouette) {
      layers.push({
        id: nextLayerId++,
        type: "rect",
        x: Math.round(w * 0.835),
        y: Math.round(h * 0.42),
        w: Math.round(w * 0.22),
        h: Math.round(h * 0.66),
        rotation: 0,
        fillEnabled: true,
        fillColor: "#ffffff",
        strokeEnabled: true,
        strokeColor: "#111111",
        strokeWidth: 2,
        opacity: 92,
        visible: true,
      });

      const sil = getStarterSilhouette();
      if (sil) {
        ensureImageLoaded(sil.src);
        const nw = sil.natW || 180;
        const nh = sil.natH || 90;
        const fit = Math.min((w * 0.60) / nw, (h * 0.54) / nh);
        layers.push({
          id: nextLayerId++,
          type: "image",
          name: sil.name,
          src: sil.src,
          natW: nw,
          natH: nh,
          x: Math.round(w * 0.37),
          y: Math.round(h * 0.44),
          scale: clamp(Math.round(fit * 100), 15, 350),
          rotation: 0,
          flipX: false,
          tintEnabled: true,
          tintColor: fgCol,
          opacity: 100,
          visible: true,
        });
      }
    }

    const txtLayer = {
      id: nextLayerId++,
      type: "text",
      text: (name || "CHALLENGER 1").toUpperCase().replace(/_/g, " "),
      x: Math.round(withStarterSilhouette ? w * 0.38 : w * 0.5),
      y: Math.round(withStarterSilhouette ? h * 0.84 : h * 0.5),
      rotation: 0,
      fontSize: 17,
      fontFamily: "Arial, Helvetica, sans-serif",
      fontWeight: "700",
      color: fgCol,
      boxBgEnabled: false,
      boxBgColor: "#ffffff",
      align: "center",
      opacity: 100,
      visible: true,
    };
    layers.push(txtLayer);

    const attrs = createDefaultAttributes("");
    if (isDarkHex(bg)) {
      for (const a of attrs) a.color = "#f8fafc";
    }

    return {
      uid: nextUid++,
      name: sanitizeName(name || `token_${state.tokens.length + 1}`),
      folder: sanitizeFolder(folder || "uk_armour"),
      width: w,
      height: h,
      bgColor: bg,
      bgTransparent: false,
      bgImage: null,
      bgImageFit: "cover",
      borderColor: isDarkHex(bg) ? "#94a3b8" : "#111111",
      borderWidth: 4,
      showBorder: true,
      pieceTeam: normalizeHex(bg, "") === "#f7d1dc" ? "red" : "blue",
      pieceUse: "force",
      pieceGroup: sanitizeFolder(folder || "development"),
      pieceOn: "",
      attributes: attrs,
      layers,
      selectedKind: "layer",
      selectedId: null,
    };
  }

  function createPresetToken(spec) {
    const w = spec.width || 290;
    const h = spec.height || 224;
    const bg = spec.bgColor || "#D2F4F3";
    const fgCol = isDarkHex(bg) ? "#f8fafc" : "#111111";
    const folder = sanitizeFolder(spec.folder || "development");
    const layers = [];

    if (spec.includeRightStatBoxes) {
      layers.push({
        id: nextLayerId++,
        type: "rect",
        x: Math.round(w * 0.835),
        y: Math.round(h * 0.42),
        w: Math.round(w * 0.22),
        h: Math.round(h * 0.66),
        rotation: 0,
        fillEnabled: true,
        fillColor: "#ffffff",
        strokeEnabled: true,
        strokeColor: "#111111",
        strokeWidth: 2,
        opacity: 92,
        visible: true,
      });
    }

    const sil =
      BUILTIN_SILHOUETTES.find((s) => s.id === spec.silhouetteId) ||
      getStarterSilhouette();
    if (sil) {
      ensureImageLoaded(sil.src);
      const nw = sil.natW || 180;
      const nh = sil.natH || 90;
      const availW = spec.includeRightStatBoxes ? w * 0.60 : w * 0.68;
      const fit = Math.min(availW / nw, (h * 0.54) / nh);
      layers.push({
        id: nextLayerId++,
        type: "image",
        name: sil.name,
        src: sil.src,
        natW: nw,
        natH: nh,
        x: Math.round(spec.includeRightStatBoxes ? w * 0.37 : w * 0.5),
        y: Math.round(h * 0.44),
        scale: clamp(Math.round(fit * 100), 15, 350),
        rotation: 0,
        flipX: false,
        tintEnabled: true,
        tintColor: fgCol,
        opacity: 100,
        visible: true,
      });
    }

    layers.push({
      id: nextLayerId++,
      type: "text",
      text: String(spec.label || spec.name || "UNIT").toUpperCase(),
      x: Math.round(spec.includeRightStatBoxes ? w * 0.38 : w * 0.5),
      y: Math.round(h * 0.84),
      rotation: 0,
      fontSize: 17,
      fontFamily: "Arial, Helvetica, sans-serif",
      fontWeight: "700",
      color: fgCol,
      boxBgEnabled: false,
      boxBgColor: "#ffffff",
      align: "center",
      opacity: 100,
      visible: true,
    });

    const attrs = createDefaultAttributes("");
    attrs[0].value = String(spec.combatStrength ?? "10");
    attrs[1].value = String(spec.health ?? "100%");
    attrs[2].value = String(spec.movement ?? "M8");

    return {
      uid: nextUid++,
      name: sanitizeName(spec.name, "unit"),
      folder,
      width: w,
      height: h,
      bgColor: bg,
      bgTransparent: false,
      bgImage: null,
      bgImageFit: "cover",
      borderColor: isDarkHex(bg) ? "#94a3b8" : "#111111",
      borderWidth: 4,
      showBorder: true,
      pieceTeam: spec.team || (normalizeHex(bg, "") === "#f7d1dc" ? "red" : "blue"),
      pieceUse: "force",
      pieceGroup: spec.group || folder,
      pieceOn: "",
      attributes: attrs,
      layers,
      selectedKind: "layer",
      selectedId: null,
    };
  }

  function cloneToken(orig) {
    const copy = deepClone(orig);
    copy.uid = nextUid++;
    const rawBase = sanitizeName(orig.name, "token");
    const m = rawBase.match(/^(.*?)_(\d+)$/);
    const stem = m ? m[1] : rawBase;
    let nextNum = m ? Number(m[2]) + 1 : 2;
    const existingNames = new Set(state.tokens.map((x) => sanitizeName(x.name, "token")));
    let candidate = `${stem}_${nextNum}`;
    while (existingNames.has(candidate)) {
      nextNum++;
      candidate = `${stem}_${nextNum}`;
    }
    copy.name = sanitizeName(candidate, "token");

    const layerIdMap = new Map();
    for (const l of copy.layers || []) {
      const oldId = l.id;
      l.id = nextLayerId++;
      layerIdMap.set(oldId, l.id);
    }

    const attrIdMap = new Map();
    for (const a of copy.attributes || []) {
      const oldId = a.id;
      a.id = nextAttrId++;
      attrIdMap.set(oldId, a.id);
    }

    if (copy.selectedKind === "attr" && attrIdMap.has(copy.selectedId)) {
      copy.selectedId = attrIdMap.get(copy.selectedId);
    } else if (copy.selectedKind !== "attr" && layerIdMap.has(copy.selectedId)) {
      copy.selectedKind = "layer";
      copy.selectedId = layerIdMap.get(copy.selectedId);
    } else {
      copy.selectedKind = "layer";
      copy.selectedId = null;
    }
    return copy;
  }

  function nextUniqueTokenName(prefix) {
    const cleanPrefix = sanitizeName(prefix, "unit");
    const existing = new Set(state.tokens.map((x) => sanitizeName(x.name, "token")));
    let n = state.tokens.length + 1;
    let candidate = `${cleanPrefix}_${n}`;
    while (existing.has(candidate)) {
      n++;
      candidate = `${cleanPrefix}_${n}`;
    }
    return candidate;
  }

  function focusTextEditor(selectAll) {
    const el = document.getElementById("insTextContent");
    if (!el) return;
    el.focus();
    if (selectAll) {
      el.select();
    } else {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }

  function addTextLayer(opts) {
    const o = opts || {};
    const t = getActiveToken();
    const layer = {
      id: nextLayerId++,
      type: "text",
      text: o.text !== undefined ? o.text : "LABEL",
      x: o.x !== undefined ? Math.round(o.x) : Math.round(t.width / 2),
      y: o.y !== undefined ? Math.round(o.y) : Math.round(t.height * 0.25),
      rotation: 0,
      fontSize: Math.max(16, Math.round(Math.min(t.width, t.height) * 0.09)),
      fontFamily: "Arial, Helvetica, sans-serif",
      fontWeight: "700",
      color: isDarkHex(t.bgColor) ? "#f8fafc" : "#111111",
      boxBgEnabled: false,
      boxBgColor: "#ffffff",
      align: "center",
      opacity: 100,
      visible: true,
    };
    t.layers.push(layer);
    t.selectedKind = "layer";
    t.selectedId = layer.id;
    if (!o.skipHistory) pushHistory();
    syncAllUI();
    focusTextEditor(true);
    return layer;
  }

  function addImageLayerFromSrc(src, label, natW, natH, options) {
    const opts = options || {};
    const t = opts.targetToken || getActiveToken();
    ensureImageLoaded(src);
    const w = natW || 160;
    const h = natH || 120;
    const fit = Math.min((t.width * 0.65) / w, (t.height * 0.65) / h);
    const layer = {
      id: nextLayerId++,
      type: "image",
      name: label || "Image",
      src,
      natW: w,
      natH: h,
      x: opts.x !== undefined ? Math.round(opts.x) : Math.round(t.width / 2),
      y: opts.y !== undefined ? Math.round(opts.y) : Math.round(t.height * 0.48),
      scale: clamp(Math.round(fit * 100), 1, 2000),
      rotation: 0,
      flipX: false,
      tintEnabled: !!opts.tintEnabled,
      tintColor: opts.tintColor || (isDarkHex(t.bgColor) ? "#f8fafc" : "#111111"),
      opacity: 100,
      visible: true,
    };
    t.layers.push(layer);
    if (t === getActiveToken()) {
      t.selectedKind = "layer";
      t.selectedId = layer.id;
    }
    if (!opts.skipHistory) pushHistory();
    syncAllUI();
    return layer;
  }

  function readImageFile(file, onLoaded) {
    if (!file || (!file.type.startsWith("image/") && !file.name.toLowerCase().endsWith(".svg"))) {
      showToast("Please choose a PNG, JPG, or SVG image file.");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showToast(`Failed to read ${file.name}`);
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onerror = () => showToast(`Could not decode image ${file.name}`);
      img.onload = () => {
        imgCache.set(src, img);
        onLoaded(src, img.naturalWidth || 160, img.naturalHeight || 160);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  }

  // --- Persistence & History ---

  function reconcileTokens(rawTokens) {
    const clean = [];
    for (let idx = 0; idx < (rawTokens || []).length; idx++) {
      const src = rawTokens[idx];
      if (!src || typeof src !== "object") continue;

      const uid = Number.isFinite(Number(src.uid)) ? Number(src.uid) : nextUid++;
      if (uid >= nextUid) nextUid = uid + 1;

      const w = clamp(Math.round(parseFiniteFloat(src.width, 256)), 64, 2048);
      const h = clamp(Math.round(parseFiniteFloat(src.height, 256)), 64, 2048);
      const folder = sanitizeFolder(src.folder || "general");
      const layers = [];

      for (const rl of Array.isArray(src.layers) ? src.layers : []) {
        if (!rl || typeof rl !== "object") continue;
        const l = { ...rl };
        l.id = Number.isFinite(Number(l.id)) ? Number(l.id) : nextLayerId++;
        if (l.id >= nextLayerId) nextLayerId = l.id + 1;
        if (l.type === "badge") {
          l.type = "text";
          l.boxBgEnabled = true;
          l.boxBgColor = l.bgColor || "#ffffff";
          l.color = l.textColor || "#111111";
        }
        if (!["text", "image", "rect", "circle"].includes(l.type)) continue;
        l.x = parseFiniteFloat(l.x, Math.round(w / 2));
        l.y = parseFiniteFloat(l.y, Math.round(h / 2));
        l.rotation = parseFiniteFloat(l.rotation, 0);
        l.opacity = clamp(parseFiniteFloat(l.opacity, 100), 0, 100);
        l.visible = l.visible !== false;
        if (l.type === "image") {
          if (!l.src) continue;
          l.natW = Math.max(12, parseFiniteFloat(l.natW, 160));
          l.natH = Math.max(12, parseFiniteFloat(l.natH, 120));
          l.scale = clamp(parseFiniteFloat(l.scale, 100), 1, 2000);
          ensureImageLoaded(l.src);
        } else if (l.type === "text") {
          l.text = String(l.text ?? "");
          l.fontSize = clamp(parseFiniteFloat(l.fontSize, 22), 6, 240);
          l.color = normalizeHex(l.color, "#111111");
        } else {
          l.w = clamp(parseFiniteFloat(l.w, 64), 4, 2048);
          l.h = clamp(parseFiniteFloat(l.h, 64), 4, 2048);
          l.fillColor = normalizeHex(l.fillColor, "#ffffff");
          l.strokeColor = normalizeHex(l.strokeColor, l.fillColor);
          l.strokeWidth = clamp(parseFiniteFloat(l.strokeWidth, 2), 0, 40);
        }
        layers.push(l);
      }

      const attrs = [];
      const rawAttrs = Array.isArray(src.attributes) && src.attributes.length > 0
        ? src.attributes
        : createDefaultAttributes("");
      for (const ra of rawAttrs) {
        if (!ra || typeof ra !== "object") continue;
        const a = { ...ra };
        a.id = Number.isFinite(Number(a.id)) ? Number(a.id) : nextAttrId++;
        if (a.id >= nextAttrId) nextAttrId = a.id + 1;
        a.isDefault = !!a.isDefault || ["text", "combat_strength", "health", "movement"].includes(a.key);
        a.key = a.isDefault ? sanitizeName(a.key, "text") : ensureUniqueAttrKey(attrs, a.key, a.id);
        a.value = String(a.value ?? "");
        a.display = !!a.display;
        a.nx = clamp(parseFiniteFloat(a.nx, 0.5), 0, 1);
        a.ny = clamp(parseFiniteFloat(a.ny, 0.5), 0, 1);
        a.fontSize = clamp(parseFiniteFloat(a.fontSize, 20), 6, 120);
        a.color = normalizeHex(a.color, "#000000");
        a.hAlign = Number(a.hAlign ?? 1);
        a.vAlign = Number(a.vAlign ?? 8);
        a.rotation = parseFiniteFloat(a.rotation, 0);
        attrs.push(a);
      }

      let selectedKind = src.selectedKind === "attr" ? "attr" : "layer";
      let selectedId = src.selectedId ?? null;
      if (selectedKind === "attr") {
        const hit = attrs.find((a) => a.id === selectedId && a.display);
        if (!hit) { selectedKind = "layer"; selectedId = null; }
      } else if (!layers.some((l) => l.id === selectedId)) {
        selectedId = null;
      }

      if (src.bgImage) ensureImageLoaded(src.bgImage);

      clean.push({
        uid,
        name: sanitizeName(src.name, `token_${idx + 1}`),
        folder,
        width: w,
        height: h,
        bgColor: normalizeHex(src.bgColor, "#d2f4f3"),
        bgTransparent: !!src.bgTransparent,
        bgImage: src.bgImage || null,
        bgImageFit: src.bgImageFit === "contain" ? "contain" : "cover",
        borderColor: normalizeHex(src.borderColor, "#111111"),
        borderWidth: clamp(parseFiniteFloat(src.borderWidth, 4), 0, 24),
        showBorder: src.showBorder !== false,
        pieceTeam: String(src.pieceTeam || "blue"),
        pieceUse: String(src.pieceUse || "force"),
        pieceGroup: String(src.pieceGroup || folder),
        pieceOn: String(src.pieceOn || ""),
        attributes: attrs,
        layers,
        selectedKind,
        selectedId,
      });
    }
    return clean;
  }

  function serializeWorkspaceState() {
    syncToActiveProject();
    return JSON.stringify({
      format: "token_studio_workspace_v3",
      activeProjectId: state.activeProjectId,
      activeTokenIdx: state.activeTokenIdx,
      mgrProjectScope: state.mgrProjectScope,
      mgrGroupByBucket: state.mgrGroupByBucket,
      projects: state.projects,
    });
  }

  function saveWorkspace(preSerialized) {
    try {
      const json = typeof preSerialized === "string" ? preSerialized : serializeWorkspaceState();
      localStorage.setItem(STORAGE_KEY, json);
      quotaWarned = false;
    } catch (err) {
      if (!quotaWarned) {
        quotaWarned = true;
        const msg = err && err.name === "SecurityError"
          ? "Browser storage blocked in this context — use Save Project to export."
          : "Browser autosave full (large PNGs) — use Save Project to export.";
        showToast(msg);
      }
    }
  }

  function loadWorkspace() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const cleanProjects = [];
        for (const rp of parsed.projects) {
          if (!rp || typeof rp !== "object") continue;
          const toks = reconcileTokens(rp.tokens);
          if (toks.length === 0) continue;
          cleanProjects.push({
            id: String(rp.id || "proj_" + nextUid++),
            name: sanitizeName(rp.name, "token_pack"),
            customBuckets: Array.isArray(rp.customBuckets) ? rp.customBuckets.map(sanitizeFolder) : [],
            tokens: toks,
          });
        }
        if (cleanProjects.length === 0) return false;
        state.projects = cleanProjects;
        state.activeProjectId = cleanProjects.some((p) => p.id === parsed.activeProjectId)
          ? parsed.activeProjectId
          : cleanProjects[0].id;
        state.activeTokenIdx = Number(parsed.activeTokenIdx) || 0;
        if (parsed.mgrProjectScope) state.mgrProjectScope = parsed.mgrProjectScope;
        if (typeof parsed.mgrGroupByBucket === "boolean") state.mgrGroupByBucket = parsed.mgrGroupByBucket;
        syncActiveProjectRefs();
        return true;
      }

      if (Array.isArray(parsed.tokens) && parsed.tokens.length > 0) {
        const tokens = reconcileTokens(parsed.tokens);
        if (tokens.length === 0) return false;
        const projName = sanitizeName(parsed.projectName, "token_pack");
        state.projects = [{
          id: "proj_main",
          name: projName,
          customBuckets: [],
          tokens,
        }];
        state.activeProjectId = "proj_main";
        state.activeTokenIdx = clamp(parsed.activeTokenIdx || 0, 0, tokens.length - 1);
        syncActiveProjectRefs();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function flushPendingHistory() {
    if (arrowHistTimer) {
      clearTimeout(arrowHistTimer);
      arrowHistTimer = null;
      pushHistory();
    }
  }

  function pushHistory() {
    if (arrowHistTimer) {
      clearTimeout(arrowHistTimer);
      arrowHistTimer = null;
    }
    const snap = serializeWorkspaceState();
    if (state.historyIdx >= 0 && state.history[state.historyIdx] === snap) {
      saveWorkspace(snap);
      return;
    }
    const maxHist = snap.length > 2000000 ? 5 : snap.length > 500000 ? 10 : 40;
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push(snap);
    while (state.history.length > maxHist) state.history.shift();
    state.historyIdx = state.history.length - 1;
    updateHistoryButtons();
    saveWorkspace(snap);
  }

  function scheduleArrowHistory() {
    clearTimeout(arrowHistTimer);
    arrowHistTimer = setTimeout(() => {
      arrowHistTimer = null;
      pushHistory();
    }, 350);
  }

  function restoreSnapshot(snapStr) {
    const prevUid = getActiveToken()?.uid;
    const snap = JSON.parse(snapStr);
    dragOp = null;
    state.snapGridSize = 0;
    state.centerGuides = { x: false, y: false };

    if (Array.isArray(snap.projects) && snap.projects.length > 0) {
      state.projects = snap.projects.map((rp) => ({
        id: String(rp.id || "proj_" + nextUid++),
        name: sanitizeName(rp.name, "token_pack"),
        customBuckets: Array.isArray(rp.customBuckets) ? rp.customBuckets.map(sanitizeFolder) : [],
        tokens: reconcileTokens(rp.tokens),
      })).filter((p) => p.tokens.length > 0);
      state.activeProjectId = state.projects.some((p) => p.id === snap.activeProjectId)
        ? snap.activeProjectId
        : state.projects[0]?.id || "";
    } else if (Array.isArray(snap.tokens)) {
      state.projects = [{
        id: "proj_main",
        name: sanitizeName(snap.projectName, "token_pack"),
        customBuckets: [],
        tokens: reconcileTokens(snap.tokens),
      }];
      state.activeProjectId = "proj_main";
    }

    syncActiveProjectRefs();
    const keepIdx = prevUid !== undefined ? state.tokens.findIndex((t) => t.uid === prevUid) : -1;
    state.activeTokenIdx = keepIdx >= 0 ? keepIdx : clamp(snap.activeTokenIdx || 0, 0, Math.max(0, state.tokens.length - 1));

    const validUids = new Set();
    for (const p of state.projects) {
      for (const t of p.tokens) validUids.add(t.uid);
    }
    for (const uid of Array.from(state.mgrSelectedUids)) {
      if (!validUids.has(uid)) state.mgrSelectedUids.delete(uid);
    }
    saveWorkspace(snapStr);
    applyCanvasZoom(false);
    syncAllUI(true);
    updateHistoryButtons();
  }

  function undo() {
    flushPendingHistory();
    if (state.historyIdx <= 0) return;
    state.historyIdx--;
    restoreSnapshot(state.history[state.historyIdx]);
  }

  function redo() {
    flushPendingHistory();
    if (state.historyIdx >= state.history.length - 1) return;
    state.historyIdx++;
    restoreSnapshot(state.history[state.historyIdx]);
  }

  function updateHistoryButtons() {
    document.getElementById("btnUndo").disabled = state.historyIdx <= 0;
    document.getElementById("btnRedo").disabled = state.historyIdx >= state.history.length - 1;
  }

  // --- Token Operations ---

  function resizeToken(token, newW, newH) {
    const oldW = token.width || 256;
    const oldH = token.height || 256;
    const w = clamp(Math.round(parseFiniteFloat(newW, 256)), 64, 2048);
    const h = clamp(Math.round(parseFiniteFloat(newH, 256)), 64, 2048);
    if (w === oldW && h === oldH) return;

    const sx = w / oldW;
    const sy = h / oldH;
    const sAvg = Math.min(sx, sy);

    token.borderWidth = (token.borderWidth ?? 4) > 0 ? clamp(Math.round(token.borderWidth * sAvg), 1, 24) : 0;
    for (const l of token.layers || []) {
      l.x = Math.round(l.x * sx);
      l.y = Math.round(l.y * sy);
      if (l.type === "text") {
        l.fontSize = clamp(Math.round((l.fontSize || 22) * sAvg), 6, 240);
      } else if (l.type === "rect" || l.type === "circle") {
        l.w = clamp(Math.round((l.w || 64) * sx), 4, 2048);
        l.h = clamp(Math.round((l.h || 64) * sy), 4, 2048);
        if (l.strokeWidth) l.strokeWidth = clamp(Math.round(l.strokeWidth * sAvg), 1, 40);
      } else {
        l.scale = clamp(Math.round((l.scale || 100) * sAvg), 1, 2000);
      }
    }
    token.width = w;
    token.height = h;
  }

  function duplicateToken(idx) {
    const orig = state.tokens[idx];
    if (!orig) return;
    const copy = cloneToken(orig);
    state.tokens.splice(idx + 1, 0, copy);
    state.activeTokenIdx = idx + 1;
    pushHistory();
    applyCanvasZoom(false);
    syncAllUI(true);
    showToast(`Duplicated "${orig.name}"`);
  }

  function deleteToken(idx) {
    if (state.tokens.length <= 1) {
      showToast("At least one token must remain.");
      return;
    }
    const target = state.tokens[idx];
    state.mgrSelectedUids.delete(target.uid);
    mgrThumbCache.delete(target.uid);
    state.tokens.splice(idx, 1);
    state.activeTokenIdx = clamp(state.activeTokenIdx, 0, state.tokens.length - 1);
    pushHistory();
    applyCanvasZoom(false);
    syncAllUI(true);
    showToast(`Deleted "${target.name}"`);
  }

  function deleteSelected() {
    const t = getActiveToken();
    if (!t || t.selectedId === null) return;
    if (t.selectedKind === "attr") {
      const a = (t.attributes || []).find((x) => x.id === t.selectedId);
      if (a) {
        if (a.isDefault) a.display = false;
        else t.attributes = t.attributes.filter((x) => x.id !== a.id);
      }
      t.selectedKind = "layer";
      t.selectedId = null;
    } else {
      t.layers = t.layers.filter((x) => x.id !== t.selectedId);
      t.selectedKind = "layer";
      t.selectedId = null;
    }
    pushHistory();
    syncAllUI(true);
  }

  function switchView(viewName) {
    state.view = viewName;
    document.getElementById("navEditor").classList.toggle("active", viewName === "editor");
    document.getElementById("navManager").classList.toggle("active", viewName === "manager");
    document.getElementById("viewEditor").classList.toggle("active", viewName === "editor");
    document.getElementById("viewManager").classList.toggle("active", viewName === "manager");
    if (viewName === "manager") {
      renderManagerView();
    } else {
      applyCanvasZoom(false);
      syncAllUI(true);
    }
  }

  function switchLeftTab(tabName) {
    document.querySelectorAll(".sidebar-tab").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-tab") === tabName)
    );
    document.querySelectorAll(".tab-pane").forEach((p) =>
      p.classList.toggle("active", p.id === `tab-${tabName}`)
    );
  }

  // --- Stage Bar, Zoom & Contextual Status ---

  function computeFitZoom(token) {
    const vp = document.getElementById("canvasViewport");
    if (!vp) return 1;
    const availW = Math.max(120, vp.clientWidth - 48);
    const availH = Math.max(120, vp.clientHeight - 48);
    const fit = Math.min(availW / (token.width || 256), availH / (token.height || 256));
    return clamp(fit, 0.2, 2);
  }

  function applyCanvasZoom(keepCenter) {
    const t = getActiveToken();
    const canvas = document.getElementById("tokenCanvas");
    const vp = document.getElementById("canvasViewport");
    if (!canvas || !t) return;

    const prevW = canvas.getBoundingClientRect().width || t.width;
    const prevH = canvas.getBoundingClientRect().height || t.height;
    const cxRatio = vp && keepCenter ? (vp.scrollLeft + vp.clientWidth / 2) / Math.max(1, vp.scrollWidth) : 0.5;
    const cyRatio = vp && keepCenter ? (vp.scrollTop + vp.clientHeight / 2) / Math.max(1, vp.scrollHeight) : 0.5;

    const z = state.zoom === null ? computeFitZoom(t) : state.zoom;
    const targetW = Math.max(24, Math.round(t.width * z));
    const targetH = Math.max(24, Math.round(t.height * z));
    canvas.style.width = `${targetW}px`;
    canvas.style.height = `${targetH}px`;

    const lbl = document.getElementById("zoomLabel");
    if (lbl) lbl.textContent = `${Math.round(z * 100)}%`;

    if (vp && keepCenter && (targetW !== prevW || targetH !== prevH)) {
      vp.scrollLeft = Math.max(0, cxRatio * vp.scrollWidth - vp.clientWidth / 2);
      vp.scrollTop = Math.max(0, cyRatio * vp.scrollHeight - vp.clientHeight / 2);
    }
  }

  function stepZoom(factor) {
    const t = getActiveToken();
    const current = state.zoom === null ? computeFitZoom(t) : state.zoom;
    state.zoom = clamp(Number((current * factor).toFixed(3)), 0.2, 8);
    applyCanvasZoom(true);
    renderStage();
  }

  function resetZoomFit() {
    state.zoom = null;
    applyCanvasZoom(false);
    renderStage();
  }

  function updateStageMeta() {
    const t = getActiveToken();
    const metaEl = document.getElementById("stageDimLabel");
    if (!metaEl || !t) return;
    const prefix = `${t.width} × ${t.height} px • ${t.folder}/${t.name}.png`;
    const hints = {
      rect: "Rect tool: drag on canvas • Hold Shift for 1:1 square • Esc to cancel",
      circle: "Circle tool: drag on canvas • Hold Shift for 1:1 circle • Esc to cancel",
      text: "Text tool: click anywhere on token to place text • Esc to cancel",
      select: "Shift+Drag snaps to grid • Space+Drag pans • Drop PNGs or Cmd/Ctrl+V",
    };
    metaEl.textContent = `${prefix} • ${hints[state.activeTool] || hints.select}`;
  }

  function renderStage() {
    const t = getActiveToken();
    const canvas = document.getElementById("tokenCanvas");
    if (!canvas || !t) return;
    renderEditorCanvas(canvas, t, imgCache, state.snapGridSize, state.showLiveAttrs, getDisplayScale(), state.centerGuides);
    updateStageMeta();
  }

  function renderTokenSwitcher() {
    const navMgr = document.getElementById("navManager");
    if (navMgr) navMgr.textContent = `Wargames (${getTotalTokensCount()})`;

    const sel = document.getElementById("selActiveToken");
    const btnPrev = document.getElementById("btnPrevToken");
    const btnNext = document.getElementById("btnNextToken");
    if (sel) {
      sel.innerHTML = "";
      state.tokens.forEach((tok, idx) => {
        const opt = document.createElement("option");
        opt.value = String(idx);
        opt.textContent = `${tok.name} (${idx + 1}/${state.tokens.length})`;
        sel.appendChild(opt);
      });
      sel.value = String(state.activeTokenIdx);
    }
    if (btnPrev) btnPrev.disabled = state.tokens.length <= 1;
    if (btnNext) btnNext.disabled = state.tokens.length <= 1;
  }

  // --- Token, Data & Layers Panels ---

  function renderTokenPanel() {
    const t = getActiveToken();
    document.getElementById("inpTokenName").value = t.name;
    document.getElementById("inpTokenFolder").value = t.folder;

    const dl = document.getElementById("folderSuggestions");
    if (dl) {
      const defaults = DEFAULT_BUCKETS.map((b) => b.id);
      const custom = [];
      for (const p of state.projects) {
        for (const cb of p.customBuckets || []) custom.push(sanitizeFolder(cb));
        for (const x of p.tokens || []) custom.push(sanitizeFolder(x.folder));
      }
      const all = Array.from(new Set([...defaults, ...custom]));
      dl.innerHTML = "";
      for (const f of all) {
        const o = document.createElement("option");
        o.value = f;
        dl.appendChild(o);
      }
    }

    document.getElementById("resWidth").value = String(t.width);
    document.getElementById("resHeight").value = String(t.height);
    document.getElementById("chkLockSquare").checked = state.lockSquare;

    document.querySelectorAll("[data-res]").forEach((btn) => {
      const [bw, bh] = btn.getAttribute("data-res").split("x").map(Number);
      btn.classList.toggle("active", bw === t.width && bh === t.height);
    });

    const bg = normalizeHex(t.bgColor, "#d2f4f3");
    document.getElementById("inpBgColor").value = bg;
    document.getElementById("inpBgHex").value = bg.toUpperCase();
    document.getElementById("chkBgTransparent").checked = !!t.bgTransparent;
    document.querySelectorAll("#bgSwatches .swatch-btn").forEach((swBtn) => {
      const col = normalizeHex(swBtn.dataset.color, "");
      swBtn.classList.toggle("active", !t.bgTransparent && !!col && col === bg);
    });

    const hasBgImg = !!t.bgImage;
    document.getElementById("selBgFit").style.display = hasBgImg ? "block" : "none";
    document.getElementById("selBgFit").value = t.bgImageFit || "cover";
    document.getElementById("btnClearBgImage").style.display = hasBgImg ? "inline-flex" : "none";
    document.getElementById("btnSetBgImage").textContent = hasBgImg ? "Change Bg Image" : "Background Image...";

    document.getElementById("chkShowBorder").checked = !!t.showBorder;
    document.getElementById("inpBorderColor").value = normalizeHex(t.borderColor, "#111111");
    document.getElementById("inpBorderWidth").value = String(t.borderWidth ?? 4);
  }

  function renderLayersList() {
    const t = getActiveToken();
    document.getElementById("layerCountBadge").textContent = String(t.layers.length);
    const list = document.getElementById("layerList");
    list.innerHTML = "";

    if (t.layers.length === 0) {
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = "No layers yet. Use the left tool rail to draw or import PNGs.";
      list.appendChild(hint);
      return;
    }

    for (let i = t.layers.length - 1; i >= 0; i--) {
      const l = t.layers[i];
      const item = document.createElement("div");
      const isSelected = t.selectedKind !== "attr" && t.selectedId === l.id;
      item.className = "layer-item" + (isSelected ? " selected" : "") + (!l.visible ? " hidden-layer" : "");

      const tag = document.createElement("span");
      tag.className = "layer-tag";
      tag.textContent =
        l.type === "text" ? "TXT" :
        l.type === "rect" ? "SQR" :
        l.type === "circle" ? "CIR" : "IMG";

      const name = document.createElement("span");
      name.className = "layer-name";
      const label =
        l.type === "text" ? (l.text || "Text").replace(/\n/g, " ") :
        l.type === "rect" ? `Square (${Math.round(l.w || 60)}×${Math.round(l.h || 60)})` :
        l.type === "circle" ? `Circle (${Math.round(l.w || 60)}×${Math.round(l.h || 60)})` :
        (l.name || "Image");
      name.textContent = label;
      name.title = label;

      const mkBtn = (txt, title, disabled, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "icon-btn";
        b.textContent = txt;
        b.title = title;
        b.disabled = disabled;
        b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
        return b;
      };

      const up = mkBtn("↑", "Move Up", i === t.layers.length - 1, () => {
        [t.layers[i], t.layers[i + 1]] = [t.layers[i + 1], t.layers[i]];
        pushHistory();
        syncAllUI(false);
      });
      const dn = mkBtn("↓", "Move Down", i === 0, () => {
        [t.layers[i], t.layers[i - 1]] = [t.layers[i - 1], t.layers[i]];
        pushHistory();
        syncAllUI(false);
      });
      const vis = mkBtn(l.visible ? "👁" : "∅", l.visible ? "Hide" : "Show", false, () => {
        l.visible = !l.visible;
        if (!l.visible && t.selectedKind !== "attr" && t.selectedId === l.id) {
          t.selectedId = null;
        }
        pushHistory();
        syncAllUI(true);
      });
      const del = mkBtn("✕", "Delete", false, () => {
        t.layers = t.layers.filter((x) => x.id !== l.id);
        if (t.selectedKind !== "attr" && t.selectedId === l.id) t.selectedId = null;
        pushHistory();
        syncAllUI(true);
      });

      item.addEventListener("click", () => {
        t.selectedKind = "layer";
        t.selectedId = l.id;
        syncAllUI(true);
      });

      const actWrap = document.createElement("span");
      actWrap.className = "layer-actions";
      actWrap.append(up, dn, vis, del);
      item.append(tag, name, actWrap);
      list.appendChild(item);
    }
  }

  function loadCustomTemplates() {
    try {
      const raw = localStorage.getItem(TPL_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveCustomTemplates() {
    try { localStorage.setItem(TPL_STORAGE_KEY, JSON.stringify(state.customTemplates)); } catch {}
  }

  function getAllTemplates() {
    return [...BUILTIN_TEMPLATES, ...state.customTemplates];
  }

  function applyTemplateToToken(token, tpl) {
    if (!token || !tpl) return;
    const prevByKey = new Map((token.attributes || []).map((a) => [a.key, a]));
    const updated = [];
    for (const s of tpl.slots || []) {
      const prev = prevByKey.get(s.key);
      updated.push({
        id: prev ? prev.id : nextAttrId++,
        key: s.key,
        value: prev ? prev.value : s.defaultValue,
        isDefault: ["text", "combat_strength", "health", "movement"].includes(s.key),
        display: !!s.display,
        nx: s.nx,
        ny: s.ny,
        fontSize: s.fontSize || 20,
        color: normalizeHex(s.color, "#000000"),
        hAlign: s.hAlign ?? 1,
        vAlign: s.vAlign ?? 8,
        rotation: s.rotation || 0,
        wrap: !!s.wrap,
        clip: !!s.clip,
      });
    }
    for (const prev of token.attributes || []) {
      if (!updated.some((u) => u.key === prev.key)) {
        updated.push({ ...deepClone(prev), display: false });
      }
    }
    token.attributes = updated;
    if (token.selectedKind === "attr") {
      token.selectedKind = "layer";
      token.selectedId = null;
    }
  }

  function syncDelTplButton() {
    const sel = document.getElementById("selTemplate");
    const btn = document.getElementById("btnDelTpl");
    if (!sel || !btn) return;
    const isCustom = state.customTemplates.some((c) => c.id === sel.value);
    btn.style.display = isCustom ? "inline-flex" : "none";
  }

  function renderDataPanel() {
    const t = getActiveToken();
    const sel = document.getElementById("selTemplate");
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = "";
      for (const tpl of getAllTemplates()) {
        const opt = document.createElement("option");
        opt.value = tpl.id;
        opt.textContent = tpl.name;
        sel.appendChild(opt);
      }
      if (prev && getAllTemplates().some((x) => x.id === prev)) sel.value = prev;
      syncDelTplButton();
    }

    document.getElementById("inpMetaTeam").value = t.pieceTeam || "blue";
    const useSel = document.getElementById("selMetaUse");
    const useVal = t.pieceUse || "force";
    if (useSel && !Array.from(useSel.options).some((o) => o.value === useVal)) {
      const opt = document.createElement("option");
      opt.value = useVal;
      opt.textContent = useVal;
      useSel.appendChild(opt);
    }
    if (useSel) useSel.value = useVal;
    document.getElementById("inpMetaGroup").value = t.pieceGroup || t.folder || "general";
    document.getElementById("inpMetaOn").value = t.pieceOn || "";

    const tbody = document.getElementById("pieceDataBody");
    if (!tbody) return;
    tbody.innerHTML = "";

    const badge = document.getElementById("attrCountBadge");
    if (badge) badge.textContent = String((t.attributes || []).length);

    for (const a of t.attributes || []) {
      const isSel = t.selectedKind === "attr" && t.selectedId === a.id;
      const tr = document.createElement("tr");
      if (isSel) tr.className = "selected";

      const tdK = document.createElement("td");
      if (a.isDefault) {
        const sp = document.createElement("span");
        sp.className = "data-key-fixed";
        sp.textContent = a.key;
        sp.title = a.key;
        tdK.appendChild(sp);
      } else {
        const kInp = document.createElement("input");
        kInp.type = "text";
        kInp.value = a.key;
        kInp.placeholder = "key";
        kInp.title = a.key;
        kInp.addEventListener("change", () => {
          a.key = ensureUniqueAttrKey(t.attributes, kInp.value, a.id);
          kInp.value = a.key;
          kInp.title = a.key;
          pushHistory();
          renderStage();
          if (t.selectedKind === "attr" && t.selectedId === a.id) renderInspector(true);
        });
        tdK.appendChild(kInp);
      }

      const tdV = document.createElement("td");
      const vInp = document.createElement("input");
      vInp.type = "text";
      vInp.value = String(a.value ?? "");
      vInp.placeholder = "value";
      vInp.addEventListener("input", () => {
        a.value = vInp.value;
        renderStage();
        if (t.selectedKind === "attr" && t.selectedId === a.id) syncInspectorValues();
      });
      vInp.addEventListener("change", pushHistory);
      tdV.appendChild(vInp);

      const tdEye = document.createElement("td");
      tdEye.style.textAlign = "center";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = !!a.display;
      chk.title = "Show live value on token";
      chk.addEventListener("change", () => {
        a.display = chk.checked;
        if (a.display) {
          enableLivePreview();
        } else if (t.selectedKind === "attr" && t.selectedId === a.id) {
          t.selectedKind = "layer";
          t.selectedId = null;
        }
        pushHistory();
        syncAllUI(true);
      });
      tdEye.appendChild(chk);

      const tdAct = document.createElement("td");
      tdAct.style.whiteSpace = "nowrap";
      const btnPos = document.createElement("button");
      btnPos.type = "button";
      btnPos.className = "icon-btn";
      btnPos.textContent = "⌖";
      btnPos.title = "Select & position on canvas";
      btnPos.addEventListener("click", () => {
        const wasVisible = !!a.display;
        a.display = true;
        enableLivePreview();
        t.selectedKind = "attr";
        t.selectedId = a.id;
        if (!wasVisible) pushHistory();
        syncAllUI(true);
      });
      tdAct.appendChild(btnPos);

      if (!a.isDefault) {
        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "icon-btn";
        btnDel.textContent = "✕";
        btnDel.title = "Delete attribute";
        btnDel.addEventListener("click", () => {
          t.attributes = t.attributes.filter((x) => x.id !== a.id);
          if (t.selectedKind === "attr" && t.selectedId === a.id) {
            t.selectedKind = "layer";
            t.selectedId = null;
          }
          pushHistory();
          syncAllUI(true);
        });
        tdAct.appendChild(btnDel);
      }

      tr.append(tdK, tdV, tdEye, tdAct);
      tbody.appendChild(tr);
    }
  }

  // --- Right Inspector (No-Thrash Build + Value Sync) ---

  function bindRangeNumber(rangeEl, numEl, lblEl, opts) {
    const unit = opts.unit || "";
    const isInt = opts.integer !== false;
    const min = opts.min;
    const max = opts.max;
    const rMin = opts.rMin ?? min;
    const rMax = opts.rMax ?? max;
    const fmt = (v) => (isInt ? Math.round(v) : Number(v.toFixed(opts.decimals || 2)));

    const updateVisual = (v, fromNumInput) => {
      if (rangeEl) rangeEl.value = String(clamp(v, rMin, rMax));
      if (numEl && !fromNumInput) numEl.value = String(fmt(v));
      if (lblEl) lblEl.textContent = `${fmt(v)}${unit}`;
    };

    updateVisual(opts.get(), false);

    if (rangeEl) {
      rangeEl.addEventListener("input", () => {
        const v = clamp(parseFiniteFloat(rangeEl.value, opts.fallback ?? 0), min, max);
        opts.set(v);
        updateVisual(v, false);
        if (opts.onChangeVisual) opts.onChangeVisual(v);
        renderStage();
      });
      rangeEl.addEventListener("change", () => {
        pushHistory();
        if (opts.onCommit) opts.onCommit();
      });
    }

    if (numEl) {
      numEl.addEventListener("input", () => {
        const raw = numEl.value.trim();
        if (raw === "" || raw === "-" || raw === ".") return;
        const parsed = parseFloat(raw);
        if (!Number.isFinite(parsed)) return;
        const v = clamp(isInt ? Math.round(parsed) : parsed, min, max);
        opts.set(v);
        updateVisual(v, true);
        if (opts.onChangeVisual) opts.onChangeVisual(v);
        renderStage();
      });
      numEl.addEventListener("change", () => {
        const v = clamp(parseFiniteFloat(numEl.value, opts.get()), min, max);
        const fixed = isInt ? Math.round(v) : Number(v.toFixed(opts.decimals || 2));
        opts.set(fixed);
        updateVisual(fixed, false);
        pushHistory();
        if (opts.onChangeVisual) opts.onChangeVisual(fixed);
        if (opts.onCommit) opts.onCommit();
        renderStage();
      });
    }
  }

  function renderInspectorHeader(t) {
    const titleEl = document.getElementById("inspectorTitle");
    const btnDup = document.getElementById("btnDupSel");
    const btnDel = document.getElementById("btnDelSel");
    let hasSel = false;
    let title = "Inspector";

    if (t.selectedKind === "attr" && t.selectedId !== null) {
      const a = (t.attributes || []).find((x) => x.id === t.selectedId);
      if (a) {
        hasSel = true;
        title = `Live Field · /${a.key}`;
      }
    } else if (t.selectedId !== null) {
      const l = (t.layers || []).find((x) => x.id === t.selectedId);
      if (l) {
        hasSel = true;
        title =
          l.type === "text" ? "Text Object" :
          l.type === "rect" ? "Square / Rect" :
          l.type === "circle" ? "Circle / Ellipse" : "Image / Silhouette";
      }
    }

    if (titleEl) titleEl.textContent = title;
    if (btnDup) btnDup.disabled = !hasSel;
    if (btnDel) btnDel.disabled = !hasSel;
  }

  function syncInspectorValues() {
    if (typeof lastInspectorSync === "function") lastInspectorSync();
  }

  function setInputIfIdle(id, val) {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) {
      el.value = String(val);
    }
  }

  function renderInspector(force) {
    const t = getActiveToken();
    renderInspectorHeader(t);

    let item = null;
    let key = `${t.uid}:none`;
    if (t.selectedKind === "attr" && t.selectedId !== null) {
      item = (t.attributes || []).find((x) => x.id === t.selectedId) || null;
      if (item) key = `${t.uid}:attr:${item.id}`;
    } else if (t.selectedId !== null) {
      item = (t.layers || []).find((x) => x.id === t.selectedId) || null;
      if (item) key = `${t.uid}:layer:${item.id}:${item.type}`;
    }

    if (!force && key === lastInspectorKey) {
      syncInspectorValues();
      return;
    }

    lastInspectorKey = key;
    lastInspectorSync = null;

    const body = document.getElementById("inspectorBody");
    if (!body) return;
    body.innerHTML = "";

    if (!item) {
      const empty = document.createElement("div");
      empty.className = "empty-hint";
      empty.textContent = "Click any object or live field on the canvas to move, rotate, or scale it.";
      body.appendChild(empty);
      return;
    }

    // --- LIVE ATTRIBUTE INSPECTOR ---
    if (t.selectedKind === "attr") {
      const a = item;
      body.innerHTML = `
        <div class="field">
          <label><span>Value</span><span id="insAttrKeyLbl" style="color:var(--emerald);"></span></label>
          <input type="text" id="insAttrVal" placeholder="Value">
        </div>
        <div class="inspector-sep"><div class="inspector-sublabel">Position &amp; Rotation</div></div>
        <div class="grid-2 field">
          <div><label><span>Norm X (0..1)</span></label><input type="number" id="insAttrNx" step="0.01" min="0" max="1"></div>
          <div><label><span>Norm Y (0..1)</span></label><input type="number" id="insAttrNy" step="0.01" min="0" max="1"></div>
        </div>
        <div class="field">
          <label><span>Rotation</span><span id="insAttrRotLbl"></span></label>
          <div class="row">
            <input type="range" id="insAttrRotRange" min="-180" max="180" step="1">
            <input type="number" id="insAttrRotNum" class="num-compact" min="-360" max="360">
          </div>
          <div class="grid-4" style="margin-top:5px;" id="insAttrRotPresets"></div>
        </div>
        <div class="inspector-sep"><div class="inspector-sublabel">Display Style</div></div>
        <div class="field" style="display:grid; grid-template-columns:76px 1fr; gap:8px;">
          <div><label><span>Font Size</span></label><input type="number" id="insAttrFont" min="6" max="120"></div>
          <div><label><span>Color</span></label><div class="row"><input type="color" id="insAttrColor"><input type="text" id="insAttrColorHex" class="hex-input" maxlength="7"></div></div>
        </div>
        <div class="grid-2 field">
          <div><label><span>H Align</span></label>
            <select id="insAttrH">
              <option value="1">Center</option>
              <option value="2">Left</option>
              <option value="4">Right</option>
            </select>
          </div>
          <div><label><span>V Align</span></label>
            <select id="insAttrV">
              <option value="0">Middle</option>
              <option value="8">Top</option>
              <option value="16">Bottom</option>
            </select>
          </div>
        </div>
        <div class="row field" style="gap:14px;">
          <label class="toggle-label"><input type="checkbox" id="insAttrWrap"> Wrap</label>
          <label class="toggle-label"><input type="checkbox" id="insAttrClip"> Clip</label>
        </div>
      `;

      document.getElementById("insAttrKeyLbl").textContent = `/${a.key}`;
      const valEl = document.getElementById("insAttrVal");
      const nxEl = document.getElementById("insAttrNx");
      const nyEl = document.getElementById("insAttrNy");
      const fnEl = document.getElementById("insAttrFont");
      const clEl = document.getElementById("insAttrColor");
      const clHex = document.getElementById("insAttrColorHex");
      const hEl = document.getElementById("insAttrH");
      const vEl = document.getElementById("insAttrV");
      const wrEl = document.getElementById("insAttrWrap");
      const cpEl = document.getElementById("insAttrClip");
      const rotWrap = document.getElementById("insAttrRotPresets");

      const refreshRotChips = () => {
        rotWrap.querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", Number(b.dataset.deg) === Math.round(a.rotation || 0));
        });
      };
      for (const deg of [-90, 0, 90, 180]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chip";
        b.dataset.deg = String(deg);
        b.textContent = `${deg}°`;
        b.addEventListener("click", () => {
          a.rotation = deg;
          pushHistory();
          syncInspectorValues();
          renderStage();
        });
        rotWrap.appendChild(b);
      }

      bindRangeNumber(
        document.getElementById("insAttrRotRange"),
        document.getElementById("insAttrRotNum"),
        document.getElementById("insAttrRotLbl"),
        {
          min: -360, max: 360, rMin: -180, rMax: 180, unit: "°", fallback: 0,
          get: () => a.rotation || 0,
          set: (v) => { a.rotation = v; },
          onChangeVisual: refreshRotChips,
        }
      );

      valEl.addEventListener("input", () => { a.value = valEl.value; renderStage(); renderDataPanel(); });
      valEl.addEventListener("change", pushHistory);
      nxEl.addEventListener("input", () => {
        const v = parseFloat(nxEl.value);
        if (Number.isFinite(v)) { a.nx = clamp(v, 0, 1); renderStage(); }
      });
      nxEl.addEventListener("change", () => { a.nx = clamp(parseFiniteFloat(nxEl.value, a.nx), 0, 1); syncInspectorValues(); pushHistory(); renderStage(); });
      nyEl.addEventListener("input", () => {
        const v = parseFloat(nyEl.value);
        if (Number.isFinite(v)) { a.ny = clamp(v, 0, 1); renderStage(); }
      });
      nyEl.addEventListener("change", () => { a.ny = clamp(parseFiniteFloat(nyEl.value, a.ny), 0, 1); syncInspectorValues(); pushHistory(); renderStage(); });
      fnEl.addEventListener("input", () => {
        const v = parseFloat(fnEl.value);
        if (Number.isFinite(v)) { a.fontSize = clamp(Math.round(v), 6, 120); renderStage(); }
      });
      fnEl.addEventListener("change", () => { a.fontSize = clamp(Math.round(parseFiniteFloat(fnEl.value, a.fontSize || 20)), 6, 120); syncInspectorValues(); pushHistory(); renderStage(); });
      clEl.addEventListener("input", () => { a.color = clEl.value; clHex.value = clEl.value.toUpperCase(); renderStage(); });
      clEl.addEventListener("change", pushHistory);
      clHex.addEventListener("change", () => { a.color = normalizeHex(clHex.value, a.color); syncInspectorValues(); pushHistory(); renderStage(); });
      hEl.addEventListener("change", () => { a.hAlign = Number(hEl.value); pushHistory(); renderStage(); });
      vEl.addEventListener("change", () => { a.vAlign = Number(vEl.value); pushHistory(); renderStage(); });
      wrEl.addEventListener("change", () => { a.wrap = wrEl.checked; pushHistory(); });
      cpEl.addEventListener("change", () => { a.clip = cpEl.checked; pushHistory(); });

      lastInspectorSync = () => {
        setInputIfIdle("insAttrVal", a.value ?? "");
        setInputIfIdle("insAttrNx", Number(a.nx ?? 0.5).toFixed(3));
        setInputIfIdle("insAttrNy", Number(a.ny ?? 0.5).toFixed(3));
        setInputIfIdle("insAttrFont", Math.round(a.fontSize || 20));
        setInputIfIdle("insAttrRotNum", Math.round(a.rotation || 0));
        document.getElementById("insAttrRotRange").value = String(clamp(Math.round(a.rotation || 0), -180, 180));
        document.getElementById("insAttrRotLbl").textContent = `${Math.round(a.rotation || 0)}°`;
        const col = normalizeHex(a.color, "#000000");
        clEl.value = col;
        setInputIfIdle("insAttrColorHex", col.toUpperCase());
        hEl.value = String(a.hAlign ?? 1);
        vEl.value = String(a.vAlign ?? 8);
        wrEl.checked = !!a.wrap;
        cpEl.checked = !!a.clip;
        refreshRotChips();
      };
      lastInspectorSync();
      return;
    }

    // --- LAYER INSPECTOR (TEXT / SHAPE / IMAGE) ---
    const l = item;
    const transformHtml = `
      <div class="grid-2 field">
        <div><label><span>X (px)</span></label><input type="number" id="insX"></div>
        <div><label><span>Y (px)</span></label><input type="number" id="insY"></div>
      </div>
      <div class="row field">
        <button type="button" class="chip" id="btnCenterBoth" style="flex:1;">Center on Token</button>
      </div>
      <div class="field">
        <label><span>Rotation</span><span id="insRotLbl"></span></label>
        <div class="row">
          <input type="range" id="insRotRange" min="-180" max="180" step="1">
          <input type="number" id="insRotNum" class="num-compact" min="-360" max="360">
        </div>
        <div class="grid-4" style="margin-top:5px;" id="rotPresets"></div>
      </div>
    `;

    const opacityHtml = `
      <div class="field">
        <label><span>Opacity</span><span id="insOpLbl"></span></label>
        <div class="row">
          <input type="range" id="insOpRange" min="0" max="100" step="1">
          <input type="number" id="insOpNum" class="num-compact" min="0" max="100">
        </div>
      </div>
    `;

    if (l.type === "text") {
      body.innerHTML = `
        <div class="field">
          <label><span>Text</span></label>
          <textarea id="insTextContent" rows="2"></textarea>
        </div>
        ${transformHtml}
        <div class="field">
          <label><span>Font Size</span><span id="insFontLbl"></span></label>
          <div class="row">
            <input type="range" id="insFontRange" min="8" max="160" step="1">
            <input type="number" id="insFontNum" class="num-compact" min="6" max="240">
          </div>
        </div>
        <div class="inspector-sep"><div class="inspector-sublabel">Style</div></div>
        <div class="grid-2 field">
          <div><label><span>Font</span></label>
            <select id="insTextFont">
              <option value="Arial, Helvetica, sans-serif">Arial</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="'Courier New', monospace">Courier</option>
              <option value="Impact, sans-serif">Impact</option>
            </select>
          </div>
          <div><label><span>Align</span></label>
            <select id="insTextAlign">
              <option value="center">Center</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </div>
        </div>
        <div class="row field" style="justify-content:space-between;">
          <label class="toggle-label"><input type="checkbox" id="insBold"> Bold Text</label>
          <input type="color" id="insColor" title="Text color">
        </div>
        <div class="row field" style="justify-content:space-between;">
          <label class="toggle-label"><input type="checkbox" id="insBoxBg"> Label Box</label>
          <input type="color" id="insBoxBgColor">
        </div>
        ${opacityHtml}
      `;
    } else if (l.type === "rect" || l.type === "circle") {
      body.innerHTML = `
        <div class="field">
          <label><span>Shape Type</span></label>
          <select id="insShapeType">
            <option value="rect">Square / Rectangle</option>
            <option value="circle">Circle / Ellipse</option>
          </select>
        </div>
        ${transformHtml}
        <div class="grid-2 field">
          <div><label><span>Width (px)</span></label><input type="number" id="insShapeW" min="4" max="2048"></div>
          <div><label><span>Height (px)</span></label><input type="number" id="insShapeH" min="4" max="2048"></div>
        </div>
        <div class="row field">
          <button type="button" class="chip" id="btnShapeEqual" style="flex:1;">Make 1:1</button>
        </div>
        <div class="inspector-sep"><div class="inspector-sublabel">Style</div></div>
        <div class="row field" style="justify-content:space-between;">
          <label class="toggle-label"><input type="checkbox" id="insShapeFillOn"> Fill</label>
          <input type="color" id="insShapeFillCol">
        </div>
        <div class="row field" style="justify-content:space-between;">
          <label class="toggle-label"><input type="checkbox" id="insShapeStrokeOn"> Outline</label>
          <div class="row">
            <input type="color" id="insShapeStrokeCol">
            <input type="number" id="insShapeStrokeW" class="num-compact" min="0" max="40" style="width:54px;">
            <button type="button" class="chip" id="btnMatchStroke" title="Match outline to fill">Match</button>
          </div>
        </div>
        ${opacityHtml}
      `;
    } else {
      body.innerHTML = `
        ${transformHtml}
        <div class="field">
          <label><span>Scale</span><span id="insScaleLbl"></span></label>
          <div class="row">
            <input type="range" id="insScaleRange" min="10" max="400" step="1">
            <input type="number" id="insScaleNum" class="num-compact" min="1" max="2000">
          </div>
          <div class="grid-4" style="margin-top:5px;">
            <button type="button" class="chip" id="btnScaleDn">-10%</button>
            <button type="button" class="chip" id="btnScaleUp">+10%</button>
            <button type="button" class="chip" id="btnFitCanvas">Fit</button>
            <button type="button" class="chip" id="btnFlipX">Flip H</button>
          </div>
        </div>
        <div class="inspector-sep"><div class="inspector-sublabel">Style</div></div>
        <div class="row field" style="justify-content:space-between;">
          <label class="toggle-label"><input type="checkbox" id="insTintOn"> Silhouette Tint</label>
          <input type="color" id="insTintColor">
        </div>
        ${opacityHtml}
      `;
    }

    // Wire common X/Y, Rotation, and Opacity controls
    const rotRow = document.getElementById("rotPresets");
    const refreshRotChips = () => {
      rotRow.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.deg) === Math.round(l.rotation || 0));
      });
    };
    for (const deg of [-90, 0, 90, 180]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.dataset.deg = String(deg);
      b.textContent = `${deg}°`;
      b.addEventListener("click", () => {
        l.rotation = deg;
        pushHistory();
        syncInspectorValues();
        renderStage();
      });
      rotRow.appendChild(b);
    }

    const xEl = document.getElementById("insX");
    const yEl = document.getElementById("insY");
    xEl.addEventListener("input", () => {
      const v = parseFloat(xEl.value);
      if (Number.isFinite(v)) { l.x = Math.round(v); renderStage(); }
    });
    xEl.addEventListener("change", () => { l.x = Math.round(parseFiniteFloat(xEl.value, l.x)); syncInspectorValues(); pushHistory(); renderStage(); });
    yEl.addEventListener("input", () => {
      const v = parseFloat(yEl.value);
      if (Number.isFinite(v)) { l.y = Math.round(v); renderStage(); }
    });
    yEl.addEventListener("change", () => { l.y = Math.round(parseFiniteFloat(yEl.value, l.y)); syncInspectorValues(); pushHistory(); renderStage(); });

    document.getElementById("btnCenterBoth").addEventListener("click", () => {
      l.x = Math.round(t.width / 2);
      l.y = Math.round(t.height / 2);
      pushHistory();
      syncInspectorValues();
      renderStage();
    });

    bindRangeNumber(
      document.getElementById("insRotRange"),
      document.getElementById("insRotNum"),
      document.getElementById("insRotLbl"),
      {
        min: -360, max: 360, rMin: -180, rMax: 180, unit: "°", fallback: 0,
        get: () => l.rotation || 0,
        set: (v) => { l.rotation = v; },
        onChangeVisual: refreshRotChips,
      }
    );

    bindRangeNumber(
      document.getElementById("insOpRange"),
      document.getElementById("insOpNum"),
      document.getElementById("insOpLbl"),
      {
        min: 0, max: 100, unit: "%", fallback: 100,
        get: () => l.opacity ?? 100,
        set: (v) => { l.opacity = v; },
      }
    );

    if (l.type === "text") {
      const txtEl = document.getElementById("insTextContent");
      const ffEl = document.getElementById("insTextFont");
      const faEl = document.getElementById("insTextAlign");
      const cEl = document.getElementById("insColor");
      const bEl = document.getElementById("insBold");
      const bxEl = document.getElementById("insBoxBg");
      const bxcEl = document.getElementById("insBoxBgColor");

      bindRangeNumber(
        document.getElementById("insFontRange"),
        document.getElementById("insFontNum"),
        document.getElementById("insFontLbl"),
        {
          min: 6, max: 240, rMin: 8, rMax: 160, unit: "px", fallback: 22,
          get: () => l.fontSize || 22,
          set: (v) => { l.fontSize = v; },
        }
      );

      txtEl.addEventListener("input", () => { l.text = txtEl.value; renderStage(); renderLayersList(); });
      txtEl.addEventListener("change", pushHistory);
      txtEl.addEventListener("keydown", (e) => { if (e.key === "Escape") txtEl.blur(); });
      ffEl.addEventListener("change", () => { l.fontFamily = ffEl.value; pushHistory(); renderStage(); });
      faEl.addEventListener("change", () => { l.align = faEl.value; pushHistory(); renderStage(); });
      cEl.addEventListener("input", () => { l.color = cEl.value; renderStage(); });
      cEl.addEventListener("change", pushHistory);
      bEl.addEventListener("change", () => { l.fontWeight = bEl.checked ? "700" : "400"; pushHistory(); renderStage(); });
      bxEl.addEventListener("change", () => { l.boxBgEnabled = bxEl.checked; pushHistory(); renderStage(); });
      bxcEl.addEventListener("input", () => { l.boxBgColor = bxcEl.value; l.boxBgEnabled = true; bxEl.checked = true; renderStage(); });
      bxcEl.addEventListener("change", pushHistory);

      lastInspectorSync = () => {
        setInputIfIdle("insTextContent", l.text || "");
        setInputIfIdle("insX", Math.round(l.x));
        setInputIfIdle("insY", Math.round(l.y));
        setInputIfIdle("insRotNum", Math.round(l.rotation || 0));
        document.getElementById("insRotRange").value = String(clamp(Math.round(l.rotation || 0), -180, 180));
        document.getElementById("insRotLbl").textContent = `${Math.round(l.rotation || 0)}°`;
        setInputIfIdle("insFontNum", Math.round(l.fontSize || 22));
        document.getElementById("insFontRange").value = String(clamp(Math.round(l.fontSize || 22), 8, 160));
        document.getElementById("insFontLbl").textContent = `${Math.round(l.fontSize || 22)}px`;
        const op = Math.round(l.opacity ?? 100);
        setInputIfIdle("insOpNum", op);
        document.getElementById("insOpRange").value = String(op);
        document.getElementById("insOpLbl").textContent = `${op}%`;
        ffEl.value = l.fontFamily || "Arial, Helvetica, sans-serif";
        faEl.value = l.align || "center";
        cEl.value = normalizeHex(l.color, "#111111");
        bEl.checked = (l.fontWeight || "700") === "700";
        bxEl.checked = !!l.boxBgEnabled;
        bxcEl.value = normalizeHex(l.boxBgColor, "#ffffff");
        refreshRotChips();
      };
    } else if (l.type === "rect" || l.type === "circle") {
      const stEl = document.getElementById("insShapeType");
      const swEl = document.getElementById("insShapeW");
      const shEl = document.getElementById("insShapeH");
      const fOn = document.getElementById("insShapeFillOn");
      const fCol = document.getElementById("insShapeFillCol");
      const sOn = document.getElementById("insShapeStrokeOn");
      const sCol = document.getElementById("insShapeStrokeCol");
      const sW = document.getElementById("insShapeStrokeW");

      stEl.addEventListener("change", () => { l.type = stEl.value; pushHistory(); syncAllUI(true); });
      swEl.addEventListener("input", () => {
        const v = parseFloat(swEl.value);
        if (Number.isFinite(v)) { l.w = clamp(Math.round(v), 4, 2048); renderStage(); renderLayersList(); }
      });
      swEl.addEventListener("change", () => { l.w = clamp(Math.round(parseFiniteFloat(swEl.value, l.w || 64)), 4, 2048); syncInspectorValues(); pushHistory(); renderStage(); renderLayersList(); });
      shEl.addEventListener("input", () => {
        const v = parseFloat(shEl.value);
        if (Number.isFinite(v)) { l.h = clamp(Math.round(v), 4, 2048); renderStage(); renderLayersList(); }
      });
      shEl.addEventListener("change", () => { l.h = clamp(Math.round(parseFiniteFloat(shEl.value, l.h || 64)), 4, 2048); syncInspectorValues(); pushHistory(); renderStage(); renderLayersList(); });
      document.getElementById("btnShapeEqual").addEventListener("click", () => {
        const s = Math.round(((l.w || 64) + (l.h || 64)) / 2);
        l.w = s;
        l.h = s;
        pushHistory();
        syncInspectorValues();
        renderLayersList();
        renderStage();
      });
      fOn.addEventListener("change", () => { l.fillEnabled = fOn.checked; pushHistory(); renderStage(); });
      fCol.addEventListener("input", () => { l.fillColor = fCol.value; l.fillEnabled = true; fOn.checked = true; renderStage(); });
      fCol.addEventListener("change", pushHistory);
      sOn.addEventListener("change", () => { l.strokeEnabled = sOn.checked; pushHistory(); renderStage(); });
      sCol.addEventListener("input", () => { l.strokeColor = sCol.value; l.strokeEnabled = true; sOn.checked = true; renderStage(); });
      sCol.addEventListener("change", pushHistory);
      document.getElementById("btnMatchStroke").addEventListener("click", () => {
        l.strokeColor = normalizeHex(l.fillColor, "#ffffff");
        sCol.value = l.strokeColor;
        pushHistory();
        renderStage();
      });
      sW.addEventListener("input", () => {
        const v = parseFloat(sW.value);
        if (Number.isFinite(v)) {
          l.strokeWidth = clamp(Math.round(v), 0, 40);
          if (l.strokeWidth > 0) { l.strokeEnabled = true; sOn.checked = true; }
          renderStage();
        }
      });
      sW.addEventListener("change", () => {
        l.strokeWidth = clamp(Math.round(parseFiniteFloat(sW.value, l.strokeWidth ?? 2)), 0, 40);
        syncInspectorValues();
        pushHistory();
        renderStage();
      });

      lastInspectorSync = () => {
        stEl.value = l.type;
        setInputIfIdle("insX", Math.round(l.x));
        setInputIfIdle("insY", Math.round(l.y));
        setInputIfIdle("insShapeW", Math.round(l.w || 64));
        setInputIfIdle("insShapeH", Math.round(l.h || 64));
        setInputIfIdle("insRotNum", Math.round(l.rotation || 0));
        document.getElementById("insRotRange").value = String(clamp(Math.round(l.rotation || 0), -180, 180));
        document.getElementById("insRotLbl").textContent = `${Math.round(l.rotation || 0)}°`;
        const op = Math.round(l.opacity ?? 100);
        setInputIfIdle("insOpNum", op);
        document.getElementById("insOpRange").value = String(op);
        document.getElementById("insOpLbl").textContent = `${op}%`;
        fOn.checked = l.fillEnabled !== false;
        fCol.value = normalizeHex(l.fillColor, "#ffffff");
        sOn.checked = !!l.strokeEnabled;
        sCol.value = normalizeHex(l.strokeColor, "#ffffff");
        setInputIfIdle("insShapeStrokeW", Math.round(l.strokeWidth ?? 2));
        refreshRotChips();
      };
    } else {
      const tOn = document.getElementById("insTintOn");
      const tCol = document.getElementById("insTintColor");
      const flipBtn = document.getElementById("btnFlipX");

      bindRangeNumber(
        document.getElementById("insScaleRange"),
        document.getElementById("insScaleNum"),
        document.getElementById("insScaleLbl"),
        {
          min: 1, max: 2000, rMin: 10, rMax: 400, unit: "%", fallback: 100,
          get: () => l.scale || 100,
          set: (v) => { l.scale = v; },
        }
      );

      document.getElementById("btnScaleDn").addEventListener("click", () => {
        l.scale = clamp(Math.round((l.scale || 100) - 10), 1, 2000);
        pushHistory();
        syncInspectorValues();
        renderStage();
      });
      document.getElementById("btnScaleUp").addEventListener("click", () => {
        l.scale = clamp(Math.round((l.scale || 100) + 10), 1, 2000);
        pushHistory();
        syncInspectorValues();
        renderStage();
      });
      document.getElementById("btnFitCanvas").addEventListener("click", () => {
        const fit = Math.min((t.width * 0.85) / (l.natW || 100), (t.height * 0.85) / (l.natH || 100));
        l.x = Math.round(t.width / 2);
        l.y = Math.round(t.height / 2);
        l.scale = clamp(Math.round(fit * 100), 1, 2000);
        pushHistory();
        syncInspectorValues();
        renderStage();
      });
      flipBtn.addEventListener("click", () => {
        l.flipX = !l.flipX;
        pushHistory();
        syncInspectorValues();
        renderStage();
      });
      tOn.addEventListener("change", () => { l.tintEnabled = tOn.checked; pushHistory(); renderStage(); });
      tCol.addEventListener("input", () => { l.tintColor = tCol.value; l.tintEnabled = true; tOn.checked = true; renderStage(); });
      tCol.addEventListener("change", pushHistory);

      lastInspectorSync = () => {
        setInputIfIdle("insX", Math.round(l.x));
        setInputIfIdle("insY", Math.round(l.y));
        setInputIfIdle("insRotNum", Math.round(l.rotation || 0));
        document.getElementById("insRotRange").value = String(clamp(Math.round(l.rotation || 0), -180, 180));
        document.getElementById("insRotLbl").textContent = `${Math.round(l.rotation || 0)}°`;
        const sc = Math.round(l.scale || 100);
        setInputIfIdle("insScaleNum", sc);
        document.getElementById("insScaleRange").value = String(clamp(sc, 10, 400));
        document.getElementById("insScaleLbl").textContent = `${sc}%`;
        const op = Math.round(l.opacity ?? 100);
        setInputIfIdle("insOpNum", op);
        document.getElementById("insOpRange").value = String(op);
        document.getElementById("insOpLbl").textContent = `${op}%`;
        flipBtn.classList.toggle("active", !!l.flipX);
        tOn.checked = !!l.tintEnabled;
        tCol.value = normalizeHex(l.tintColor, "#111111");
        refreshRotChips();
      };
    }

    lastInspectorSync();
  }

  // --- Shared Library Card Builder (XSS-safe + CORS-safe) ---

  function createLibraryCard(thumbSrc, titleText, onClick, isRemote, badgeText, tooltipText) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "lib-card";
    if (tooltipText) card.title = tooltipText;

    const box = document.createElement("div");
    box.className = "lib-thumb";
    const img = document.createElement("img");
    if (isRemote) img.crossOrigin = "anonymous";
    img.loading = "lazy";
    img.alt = "";
    img.onerror = () => {
      img.style.display = "none";
      box.textContent = isRemote && !isOnline() ? "OFFLINE" : (badgeText || "IMG");
      box.style.color = "#52525b";
      box.style.fontSize = "10px";
      box.style.fontWeight = "700";
    };
    img.src = thumbSrc;
    box.appendChild(img);

    if (badgeText) {
      const badge = document.createElement("span");
      badge.className = "lib-badge";
      badge.textContent = badgeText;
      card.appendChild(badge);
    }

    const lbl = document.createElement("div");
    lbl.className = "lib-title";
    lbl.textContent = titleText;

    card.append(box, lbl);
    card.addEventListener("click", onClick);
    return card;
  }

  function renderBuiltinSilhouettes() {
    const grid = document.getElementById("builtinSilGrid");
    const meta = document.getElementById("silCountMeta");
    grid.innerHTML = "";
    const q = state.builtinSearch.trim().toLowerCase();
    const cat = state.builtinCatFilter;

    const list = BUILTIN_SILHOUETTES.filter((s) => {
      if (cat !== "All" && s.category !== cat) return false;
      if (q) {
        const hay = `${s.name} ${s.category} ${s.bloc || ""} ${(s.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (meta) meta.textContent = `Showing ${list.length} of ${BUILTIN_SILHOUETTES.length} silhouettes`;

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-hint";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = "No silhouettes match.";
      grid.appendChild(empty);
      return;
    }

    list.forEach((s) => {
      grid.appendChild(
        createLibraryCard(
          s.src,
          s.name,
          () => {
            addImageLayerFromSrc(s.src, s.name, s.natW || 180, s.natH || 100, {
              tintEnabled: true,
              tintColor: isDarkHex(getActiveToken().bgColor) ? "#f8fafc" : "#111111",
            });
            showToast(`Added "${s.name}"`);
          },
          false
        )
      );
    });
  }

  function updateWikiOfflineBanner(customMsg) {
    const banner = document.getElementById("wikiOfflineBanner");
    const msgEl = document.getElementById("wikiOfflineMsg");
    if (!banner) return;
    const online = isOnline();
    if (!online || customMsg) {
      banner.style.display = "flex";
      if (msgEl) {
        msgEl.textContent =
          customMsg ||
          "Offline mode — no internet connection. All 160 built-in silhouettes work 100% offline.";
      }
    } else {
      banner.style.display = "none";
    }
  }

  function ensureWikiTabReady() {
    updateWikiOfflineBanner("");
    renderWikimediaSearchResults();
  }

  async function placeWikimediaAsset(url, title) {
    if (!isOnline()) {
      updateWikiOfflineBanner("Offline — connect to the internet to load Wikimedia Commons assets.");
      showToast("Offline: cannot fetch Wikimedia asset. Use UK / MOD Pack offline silhouettes.");
      return;
    }
    try {
      showToast(`Loading "${title}"...`);
      const dataUri = await loadRemoteAssetAsDataUri(url);
      const dims = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          imgCache.set(dataUri, img);
          resolve({ w: img.naturalWidth || 160, h: img.naturalHeight || 160 });
        };
        img.onerror = () => reject(new Error("Decoded image failed to load"));
        img.src = dataUri;
      });
      updateWikiOfflineBanner("");
      const tintOn = document.getElementById("chkWikiAutoTint")?.checked ?? false;
      addImageLayerFromSrc(dataUri, title, dims.w, dims.h, { tintEnabled: tintOn });
      showToast(`Added "${title}"`);
    } catch (err) {
      const msg = (err && err.message) || "Network unavailable";
      if (/offline|network|timed out/i.test(msg)) {
        updateWikiOfflineBanner(msg);
      }
      showToast(`Wikimedia: ${msg}`);
    }
  }

  function renderWikimediaSearchResults() {
    const status = document.getElementById("wikiStatus");
    const grid = document.getElementById("wikiSearchGrid");
    const loadMoreBtn = document.getElementById("btnWikiLoadMore");
    if (!status || !grid) return;
    if (state.wikiLoading) {
      status.textContent = `Searching Wikimedia (${state.wikiLastQueryLabel})...`;
      grid.innerHTML = "";
      if (loadMoreBtn) loadMoreBtn.style.display = "none";
      return;
    }
    if (state.wikiError) {
      status.textContent = state.wikiError;
      grid.innerHTML = "";
      if (loadMoreBtn) loadMoreBtn.style.display = "none";
      return;
    }
    if (state.wikiResults.length === 0) {
      status.textContent = !isOnline()
        ? "Offline — switch to UK / MOD Pack for 174 built-in offline silhouettes."
        : state.wikiLastQueryLabel
        ? `No matching files found for "${state.wikiLastQueryLabel}". Try switching format to "All images" or "Most used".`
        : "Pick a category above or search Wikimedia Commons (SVGs & PNGs enabled).";
      grid.innerHTML = "";
      if (loadMoreBtn) loadMoreBtn.style.display = "none";
      return;
    }

    status.textContent = `${state.wikiResults.length} result(s) • ${state.wikiLastQueryLabel}`;
    grid.innerHTML = "";
    state.wikiResults.forEach((item) => {
      const tip = `${item.title} (${item.extLabel || "IMG"} • ${item.width}×${item.height})`;
      grid.appendChild(
        createLibraryCard(
          item.thumbUrl,
          item.title,
          () => placeWikimediaAsset(item.url, item.title),
          true,
          item.extLabel || "",
          tip
        )
      );
    });
    if (loadMoreBtn) {
      loadMoreBtn.style.display = state.wikiNextCursor !== null ? "block" : "none";
      loadMoreBtn.disabled = !!state.wikiLoadingMore;
      loadMoreBtn.textContent = state.wikiLoadingMore ? "Loading..." : "Load More Results";
    }
  }

  async function runWikimediaSearch(mode, queryText, label, append) {
    if (!isOnline()) {
      state.wikiLoading = false;
      state.wikiLoadingMore = false;
      state.wikiResults = [];
      state.wikiNextCursor = null;
      state.wikiError = "Offline mode — connect to the internet to query Wikimedia Commons.";
      updateWikiOfflineBanner(state.wikiError);
      renderWikimediaSearchResults();
      showToast("Offline: Wikimedia search unavailable.");
      return;
    }
    const reqId = ++state.wikiReqSeq;
    const isAppend = !!append;
    if (isAppend) {
      state.wikiLoadingMore = true;
    } else {
      state.wikiLoading = true;
      state.wikiNextCursor = null;
    }
    state.wikiError = "";
    state.wikiLastQueryMode = mode;
    state.wikiLastQueryText = queryText;
    state.wikiLastQueryLabel = label || queryText;
    updateWikiOfflineBanner("");
    renderWikimediaSearchResults();
    try {
      const fileType = document.getElementById("selWikiFileType")?.value || "svg_png";
      const sort = document.getElementById("selWikiSort")?.value || "relevance";
      const cursor = isAppend ? state.wikiNextCursor : null;
      const { items, nextCursor } = await queryWikimediaCommons(mode, queryText, {
        fileType,
        sort,
        cursor,
        limit: 20,
      });
      if (reqId !== state.wikiReqSeq) return;
      if (isAppend) {
        const seen = new Set(state.wikiResults.map((r) => r.url));
        const fresh = items.filter((r) => !seen.has(r.url));
        state.wikiResults = state.wikiResults.concat(fresh);
      } else {
        state.wikiResults = items;
      }
      state.wikiNextCursor = nextCursor;
    } catch (err) {
      if (reqId !== state.wikiReqSeq) return;
      if (!isAppend) state.wikiResults = [];
      state.wikiNextCursor = null;
      state.wikiError = (err && err.message) || "Search failed.";
      if (/offline|cannot reach|timed out/i.test(state.wikiError)) {
        updateWikiOfflineBanner(state.wikiError);
      }
    } finally {
      if (reqId === state.wikiReqSeq) {
        state.wikiLoading = false;
        state.wikiLoadingMore = false;
        renderWikimediaSearchResults();
      }
    }
  }

  // --- All Tokens, Projects & Bucket Development Board ---

  function getScopedProjects() {
    if (state.mgrProjectScope === "ALL_PROJECTS") return state.projects;
    const match = state.projects.find((p) => p.id === state.mgrProjectScope);
    return match ? [match] : state.projects;
  }

  function getScopedManagerEntries() {
    const projects = getScopedProjects();
    const out = [];
    for (const proj of projects) {
      (proj.tokens || []).forEach((t, idx) => {
        out.push({ proj, t, idx });
      });
    }
    return out;
  }

  function getScopedBucketCatalog(scopedEntries) {
    const tokens = scopedEntries.map((e) => e.t);
    const custom = [];
    for (const p of getScopedProjects()) {
      for (const b of p.customBuckets || []) custom.push(b);
    }
    return getBucketCatalog(tokens, custom);
  }

  function getFilteredManagerTokens() {
    const scoped = getScopedManagerEntries();
    const buckets = getScopedBucketCatalog(scoped);
    const validIds = new Set(buckets.map((b) => b.id));
    const activeBucket = validIds.has(state.mgrFolderFilter) ? state.mgrFolderFilter : "ALL";
    const q = state.mgrSearch.trim().toLowerCase();
    return scoped.filter(({ proj, t }) => {
      const bId = sanitizeFolder(t.folder || "development");
      if (activeBucket !== "ALL" && bId !== activeBucket) return false;
      if (q) {
        const hay = `${t.name} ${bId} ${proj.name} ${t.pieceTeam || ""} ${t.pieceGroup || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function moveTokensToBucket(uids, targetBucketRaw) {
    const target = sanitizeFolder(targetBucketRaw || "development");
    const uidSet = new Set(uids);
    const bucketInfo = DEFAULT_BUCKETS.find((b) => b.id === target);
    let moved = 0;

    for (const proj of state.projects) {
      if (!proj.customBuckets) proj.customBuckets = [];
      if (!DEFAULT_BUCKETS.some((b) => b.id === target) && !proj.customBuckets.includes(target)) {
        proj.customBuckets.push(target);
      }
      for (const t of proj.tokens || []) {
        if (uidSet.has(t.uid)) {
          const prev = sanitizeFolder(t.folder);
          t.folder = target;
          if (!t.pieceGroup || t.pieceGroup === prev || t.pieceGroup.endsWith(`_${prev}`)) {
            t.pieceGroup = `${proj.name}_${target}`;
          }
          if (bucketInfo && (target === "red" || target === "green" || target === "blue")) {
            t.pieceTeam = bucketInfo.teamHint;
          }
          moved++;
        }
      }
    }
    if (moved > 0) {
      pushHistory();
      syncAllUI(false);
      showToast(`Sorted ${moved} token(s) into bucket "${target}"`);
    }
  }

  function wireBucketDropZone(el, bucketId) {
    el.addEventListener("dragover", (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("text/token-uid")) {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add("drop-target");
      }
    });
    el.addEventListener("dragleave", (e) => {
      if (e.relatedTarget && el.contains(e.relatedTarget)) return;
      el.classList.remove("drop-target");
    });
    el.addEventListener("drop", (e) => {
      const rawUid = e.dataTransfer?.getData("text/token-uid");
      el.classList.remove("drop-target");
      if (!rawUid) return;
      e.preventDefault();
      e.stopPropagation();
      const uid = Number(rawUid);
      if (!Number.isFinite(uid)) return;
      const batch = state.mgrSelectedUids.has(uid) && state.mgrSelectedUids.size > 1
        ? Array.from(state.mgrSelectedUids)
        : [uid];
      moveTokensToBucket(batch, bucketId);
    });
  }

  function getTokenThumbnailUrl(t) {
    const hash = JSON.stringify([t.width, t.height, t.bgColor, t.bgTransparent, t.bgImage, t.bgImageFit, t.borderColor, t.borderWidth, t.showBorder, t.layers]);
    const cached = mgrThumbCache.get(t.uid);
    if (cached && cached.hash === hash) return cached.url;
    const url = renderTokenThumbnailDataUrl(t, imgCache, 296);
    mgrThumbCache.set(t.uid, { hash, url });
    return url;
  }

  function updateManagerBulkState(filtered) {
    const bulkBar = document.getElementById("mgrBulkBar");
    bulkBar.classList.toggle("visible", state.mgrSelectedUids.size > 0);
    document.getElementById("mgrSelCount").textContent = `${state.mgrSelectedUids.size} selected`;

    const selAllBtn = document.getElementById("btnMgrSelectAll");
    if (selAllBtn) {
      const allFilteredSelected = filtered.length > 0 && filtered.every(({ t }) => state.mgrSelectedUids.has(t.uid));
      selAllBtn.textContent = allFilteredSelected ? "Deselect All" : "Select All";
      selAllBtn.disabled = filtered.length === 0;
    }
  }

  function getBucketDotColor(bucketId) {
    if (bucketId === "development") return "#f59e0b";
    if (bucketId === "red" || bucketId.includes("opfor")) return "#f43f5e";
    if (bucketId === "green") return "#10b981";
    if (bucketId === "blue" || bucketId.startsWith("uk_") || bucketId === "raf" || bucketId === "royal_navy") return "#38bdf8";
    return "#a78bfa";
  }

  function renderProjectStorageBar() {
    const bar = document.getElementById("mgrStorageBar");
    const toggleBtn = document.getElementById("btnTogglePaths");
    if (toggleBtn) {
      toggleBtn.classList.toggle("active", !!state.mgrShowPaths);
      toggleBtn.textContent = state.mgrShowPaths ? "Storage Paths ▴" : "Storage Paths ▾";
    }
    if (!bar) return;
    bar.style.display = state.mgrShowPaths ? "flex" : "none";
    if (!state.mgrShowPaths) return;

    bar.innerHTML = "";
    const projects = getScopedProjects();

    const makeRow = (label, displayPath, href) => {
      const row = document.createElement("div");
      row.className = "storage-row";
      const lbl = document.createElement("span");
      lbl.className = "storage-row-label";
      lbl.textContent = label;
      let valEl;
      if (href) {
        valEl = document.createElement("a");
        valEl.href = href;
        valEl.target = "_blank";
        valEl.rel = "noopener";
        valEl.textContent = displayPath;
        valEl.title = `Open ${href}`;
      } else {
        valEl = document.createElement("span");
        valEl.className = "storage-val";
        valEl.textContent = displayPath;
      }
      const cp = document.createElement("button");
      cp.type = "button";
      cp.className = "storage-copy-btn";
      cp.textContent = "Copy";
      cp.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        copyTextToClipboard(displayPath, label.toLowerCase());
      });
      row.append(lbl, valEl, cp);
      return row;
    };

    for (const proj of projects) {
      const info = getProjectStorageInfo(proj.name, proj.tokens);
      const card = document.createElement("div");
      card.className = "storage-card";

      const head = document.createElement("div");
      head.className = "storage-card-head";
      head.innerHTML = `<span>Wargame: ${info.projectSlug}</span><span style="color:var(--dim); font-weight:500;">${proj.tokens.length} asset(s)</span>`;

      const grid = document.createElement("div");
      grid.className = "storage-grid";
      grid.append(
        makeRow("Folder", info.projectDirRel, info.localManifestHref),
        makeRow("Images", "wargame/<bucket>/<token>.png", null),
        makeRow("Pack", info.wargamePackRel, info.localWargameHref),
        makeRow("Roster", info.orbatCsvRel, info.localOrbatCsvHref),
        makeRow("Template", info.templateCsvRel, info.localTemplateCsvHref)
      );
      card.append(head, grid);
      bar.appendChild(card);
    }
  }

  function renderProjectMenu() {
    const listEl = document.getElementById("projectMenuList");
    if (!listEl) return;
    listEl.innerHTML = "";

    const makeProjBtn = (id, label, count) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bucket-item" + (state.mgrProjectScope === id ? " active" : "");
      const left = document.createElement("span");
      left.className = "bucket-item-left";
      const nm = document.createElement("span");
      nm.className = "bucket-item-name";
      nm.textContent = label;
      left.appendChild(nm);
      const cnt = document.createElement("span");
      cnt.className = "bucket-count";
      cnt.textContent = String(count);
      btn.append(left, cnt);
      btn.addEventListener("click", () => {
        state.mgrProjectScope = id;
        if (id !== "ALL_PROJECTS") {
          state.activeProjectId = id;
          state.activeTokenIdx = 0;
          syncActiveProjectRefs();
        }
        renderManagerView();
        renderTokenSwitcher();
      });
      return btn;
    };

    listEl.appendChild(makeProjBtn("ALL_PROJECTS", "All Wargames", getTotalTokensCount()));
    for (const p of state.projects) {
      listEl.appendChild(makeProjBtn(p.id, p.name, (p.tokens || []).length));
    }
  }

  function renderBucketMenu(scopedEntries, buckets) {
    const listEl = document.getElementById("bucketMenuList");
    const railTitle = document.getElementById("assetRailTitle");
    if (railTitle) {
      const activeProj = getActiveProject();
      railTitle.textContent =
        state.mgrProjectScope === "ALL_PROJECTS"
          ? "All Assets"
          : `Assets · ${activeProj ? activeProj.name : ""}`;
    }
    if (!listEl) return;
    listEl.innerHTML = "";

    const makeMenuBtn = (id, dotColor, titleText, count, isStaging) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "bucket-item" +
        (state.mgrFolderFilter === id ? " active" : "") +
        (isStaging ? " staging" : "");
      btn.dataset.bucket = id;

      const left = document.createElement("span");
      left.className = "bucket-item-left";
      if (dotColor) {
        const dot = document.createElement("span");
        dot.className = "bucket-dot";
        dot.style.background = dotColor;
        left.appendChild(dot);
      }
      const nm = document.createElement("span");
      nm.className = "bucket-item-name";
      nm.textContent = titleText;
      left.appendChild(nm);

      const cnt = document.createElement("span");
      cnt.className = "bucket-count";
      cnt.textContent = String(count);

      btn.append(left, cnt);
      btn.addEventListener("click", () => {
        state.mgrFolderFilter = id;
        renderManagerView();
      });
      if (id !== "ALL") {
        wireBucketDropZone(btn, id);
      }
      return btn;
    };

    listEl.appendChild(makeMenuBtn("ALL", null, "All Assets", scopedEntries.length, false));

    const devBucket = buckets.find((b) => b.id === "development");
    if (devBucket) {
      listEl.appendChild(makeMenuBtn("development", "#f59e0b", "Development (WIP)", devBucket.count, true));
    }

    const sep = document.createElement("div");
    sep.className = "bucket-menu-sep";
    listEl.appendChild(sep);

    const scopedCustom = new Set();
    for (const p of getScopedProjects()) {
      for (const cb of p.customBuckets || []) scopedCustom.add(sanitizeFolder(cb));
    }
    const visibleBuckets = buckets.filter((b) => {
      if (b.id === "development") return false;
      if (b.count > 0 || scopedCustom.has(b.id) || state.mgrFolderFilter === b.id) return true;
      return false;
    });
    const toRender = visibleBuckets.length > 0
      ? visibleBuckets
      : buckets.filter((b) => ["blue", "red", "custom"].includes(b.id));

    for (const b of toRender) {
      listEl.appendChild(makeMenuBtn(b.id, getBucketDotColor(b.id), b.label, b.count, false));
    }
  }

  function createManagerTokenCard(entry, buckets, showProjectPill) {
    const { proj, t, idx } = entry;
    const isActive = proj.id === state.activeProjectId && idx === state.activeTokenIdx;
    const isChecked = state.mgrSelectedUids.has(t.uid);
    const card = document.createElement("div");
    card.className = "mgr-card" + (isActive ? " active" : "");
    card.draggable = true;
    card.addEventListener("dragstart", (e) => {
      card.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/token-uid", String(t.uid));
      }
    });
    card.addEventListener("dragend", () => card.classList.remove("dragging"));

    const openInEditor = () => {
      state.activeProjectId = proj.id;
      state.activeTokenIdx = idx;
      syncActiveProjectRefs();
      switchView("editor");
    };

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "mgr-thumb-wrap";

    const chkWrap = document.createElement("label");
    chkWrap.className = "card-check-overlay" + (isChecked ? " checked" : "");
    chkWrap.title = "Select token";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = isChecked;
    chk.addEventListener("click", (e) => e.stopPropagation());
    chk.addEventListener("change", () => {
      if (chk.checked) state.mgrSelectedUids.add(t.uid);
      else state.mgrSelectedUids.delete(t.uid);
      chkWrap.classList.toggle("checked", chk.checked);
      updateManagerBulkState(getFilteredManagerTokens());
    });
    chkWrap.appendChild(chk);

    const badgeWrap = document.createElement("div");
    badgeWrap.className = "card-badges-overlay";
    if (showProjectPill) {
      const pPill = document.createElement("span");
      pPill.className = "mgr-proj-pill";
      pPill.textContent = proj.name;
      badgeWrap.appendChild(pPill);
    }
    if (isActive) {
      const pill = document.createElement("span");
      pill.className = "mgr-active-pill";
      pill.textContent = "Editing";
      badgeWrap.appendChild(pill);
    }

    const thumb = document.createElement("div");
    thumb.className = "mgr-thumb";
    const img = document.createElement("img");
    img.src = getTokenThumbnailUrl(t);
    img.alt = t.name;
    thumb.appendChild(img);
    thumb.addEventListener("click", openInEditor);

    thumbWrap.append(chkWrap, badgeWrap, thumb);

    const titleInp = document.createElement("input");
    titleInp.type = "text";
    titleInp.className = "mgr-name-input";
    titleInp.value = t.name;
    titleInp.title = "Click to rename token";
    titleInp.addEventListener("click", (e) => e.stopPropagation());
    titleInp.addEventListener("input", () => {
      t.name = titleInp.value;
      renderTokenSwitcher();
    });
    titleInp.addEventListener("change", () => {
      t.name = sanitizeName(titleInp.value, "token");
      titleInp.value = t.name;
      pushHistory();
      renderManagerView();
      renderTokenSwitcher();
      renderStage();
    });

    const metaRow = document.createElement("div");
    metaRow.className = "card-meta-row";
    const bSel = document.createElement("select");
    bSel.className = "card-bucket-select";
    bSel.title = "Move token to bucket";
    const curBucket = sanitizeFolder(t.folder || "development");
    for (const b of buckets) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.isStaging ? "Development" : b.label;
      bSel.appendChild(opt);
    }
    if (!Array.from(bSel.options).some((o) => o.value === curBucket)) {
      const opt = document.createElement("option");
      opt.value = curBucket;
      opt.textContent = curBucket;
      bSel.appendChild(opt);
    }
    bSel.value = curBucket;
    bSel.addEventListener("change", () => moveTokensToBucket([t.uid], bSel.value));

    const dimLbl = document.createElement("span");
    dimLbl.className = "card-dim-lbl";
    dimLbl.textContent = `${t.width}×${t.height}`;
    metaRow.append(bSel, dimLbl);

    const actions = document.createElement("div");
    actions.className = "card-actions-row";

    const btnEdit = document.createElement("button");
    btnEdit.type = "button";
    btnEdit.className = "chip primary btn-edit-main";
    btnEdit.textContent = "Edit";
    btnEdit.addEventListener("click", openInEditor);

    const btnDup = document.createElement("button");
    btnDup.type = "button";
    btnDup.className = "chip";
    btnDup.textContent = "Duplicate";
    btnDup.title = "Duplicate token (Cmd/Ctrl+D)";
    btnDup.addEventListener("click", (e) => {
      e.stopPropagation();
      state.activeProjectId = proj.id;
      syncActiveProjectRefs();
      duplicateToken(idx);
    });

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "chip danger";
    btnDel.textContent = "✕";
    btnDel.title = "Delete token";
    btnDel.disabled = getTotalTokensCount() <= 1 && proj.tokens.length <= 1;
    btnDel.addEventListener("click", (e) => {
      e.stopPropagation();
      if (proj.tokens.length <= 1 && state.projects.length <= 1) {
        showToast("At least one token must remain.");
        return;
      }
      state.mgrSelectedUids.delete(t.uid);
      mgrThumbCache.delete(t.uid);
      proj.tokens.splice(idx, 1);
      if (proj.tokens.length === 0 && state.projects.length > 1) {
        state.projects = state.projects.filter((p) => p.id !== proj.id);
        if (state.activeProjectId === proj.id) state.activeProjectId = state.projects[0].id;
      }
      syncActiveProjectRefs();
      pushHistory();
      syncAllUI(true);
      showToast(`Deleted "${t.name}"`);
    });

    actions.append(btnEdit, btnDup, btnDel);
    card.append(thumbWrap, titleInp, metaRow, actions);
    return card;
  }

  function createDraftTokenInBucket(bucketId) {
    const proj = getActiveProject();
    if (!proj) return;
    syncActiveProjectRefs();
    const folder = sanitizeFolder(bucketId || "development");
    const newName = nextUniqueTokenName(folder === "development" ? "draft_unit" : "unit");
    const bg = folder === "red" ? "#F7D1DC" : folder === "green" ? "#DCE6D5" : BG_SWATCHES[state.tokens.length % BG_SWATCHES.length].color;
    const tok = createPresetToken({
      name: newName,
      folder,
      bgColor: bg,
      width: 290,
      height: 224,
      silhouetteId: folder === "red" ? "t90m_proryv" : folder === "raf" ? "eurofighter_typhoon" : "challenger_2",
      label: newName.replace(/_/g, " ").toUpperCase(),
      team: folder === "red" ? "red" : folder === "green" ? "green" : "blue",
      group: `${proj.name}_${folder}`,
      combatStrength: "14",
      health: "100%",
      movement: "M8",
      includeRightStatBoxes: true,
    });
    state.tokens.push(tok);
    state.activeTokenIdx = state.tokens.length - 1;
    pushHistory();
    syncAllUI(true);
    showToast(`Created "${newName}" in ${folder}`);
  }

  function renderManagerView() {
    syncActiveProjectRefs();
    if (state.mgrProjectScope !== "ALL_PROJECTS" && !state.projects.some((p) => p.id === state.mgrProjectScope)) {
      state.mgrProjectScope = "ALL_PROJECTS";
    }

    const activeProj = getActiveProject();
    const titleEl = document.getElementById("mgrViewTitle");
    const inpProj = document.getElementById("inpProjectName");
    if (state.mgrProjectScope === "ALL_PROJECTS") {
      if (titleEl) {
        titleEl.style.display = "inline";
        titleEl.textContent = `All Wargames (${getTotalTokensCount()} assets)`;
      }
      if (inpProj) inpProj.style.display = "none";
    } else if (activeProj) {
      if (titleEl) titleEl.style.display = "none";
      if (inpProj) {
        inpProj.style.display = "block";
        inpProj.value = activeProj.name;
      }
    }

    const scopedEntries = getScopedManagerEntries();
    const buckets = getScopedBucketCatalog(scopedEntries);
    if (state.mgrFolderFilter !== "ALL" && !buckets.some((b) => b.id === state.mgrFolderFilter)) {
      state.mgrFolderFilter = "ALL";
    }

    renderProjectMenu();
    renderProjectStorageBar();
    renderBucketMenu(scopedEntries, buckets);

    const filtered = getFilteredManagerTokens();
    updateManagerBulkState(filtered);

    const board = document.getElementById("mgrGrid");
    if (!board) return;
    board.innerHTML = "";
    board.className = "";
    const showProjectPill = state.mgrProjectScope === "ALL_PROJECTS" && state.projects.length > 1;

    const byBucket = new Map();
    for (const entry of filtered) {
      const bId = sanitizeFolder(entry.t.folder || "development");
      if (!byBucket.has(bId)) byBucket.set(bId, []);
      byBucket.get(bId).push(entry);
    }

    const orderedBuckets = [
      ...buckets.filter((b) => b.id === "development"),
      ...buckets.filter((b) => b.id !== "development"),
    ];

    let renderedSections = 0;
    for (const b of orderedBuckets) {
      const entries = byBucket.get(b.id) || [];
      const forceShowStaging = b.id === "development" && (state.mgrFolderFilter === "ALL" || state.mgrFolderFilter === "development") && !state.mgrSearch.trim();
      const isSelectedBucket = state.mgrFolderFilter === b.id;
      if (entries.length === 0 && !forceShowStaging && !isSelectedBucket) continue;

      renderedSections++;
      const sec = document.createElement("section");
      sec.className = "bucket-section" + (b.isStaging ? " staging" : "") + (entries.length === 0 ? " is-empty" : "");
      wireBucketDropZone(sec, b.id);

      const head = document.createElement("div");
      head.className = "bucket-sec-head";

      const titleWrap = document.createElement("div");
      titleWrap.className = "bucket-sec-title";
      const dot = document.createElement("span");
      dot.className = "bucket-dot";
      dot.style.background = getBucketDotColor(b.id);
      const hName = document.createElement("span");
      hName.textContent = b.label;
      const cnt = document.createElement("span");
      cnt.className = "bucket-sec-count";
      cnt.textContent = `(${entries.length})`;
      titleWrap.append(dot, hName, cnt);

      if (b.isStaging && entries.length === 0) {
        const sub = document.createElement("span");
        sub.className = "bucket-sec-sub";
        sub.textContent = "— Drop drafts here while iterating";
        titleWrap.appendChild(sub);
      }

      const btnNewHere = document.createElement("button");
      btnNewHere.type = "button";
      btnNewHere.className = "chip";
      btnNewHere.textContent = b.isStaging ? "+ New Draft" : "+ Add";
      btnNewHere.addEventListener("click", () => createDraftTokenInBucket(b.id));

      head.append(titleWrap, btnNewHere);
      sec.appendChild(head);

      if (entries.length > 0) {
        const grid = document.createElement("div");
        grid.className = "mgr-grid";
        entries.forEach((entry) => grid.appendChild(createManagerTokenCard(entry, buckets, showProjectPill)));
        sec.appendChild(grid);
      } else if (!b.isStaging) {
        const empty = document.createElement("div");
        empty.className = "empty-hint";
        empty.style.padding = "10px";
        empty.textContent = `Drag tokens here or click "+ Add" to place a token in ${b.label}.`;
        sec.appendChild(empty);
      }
      board.appendChild(sec);
    }

    if (renderedSections === 0) {
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = "No tokens match your search.";
      board.appendChild(hint);
    }
  }

  function syncAllUI(forceInspector) {
    renderTokenSwitcher();
    renderTokenPanel();
    renderDataPanel();
    renderLayersList();
    renderInspector(!!forceInspector);
    renderStage();
    if (state.view === "manager") renderManagerView();
  }

  // --- Canvas Interaction, Handles, & Hover Cursors ---

  function canvasEventToTokenCoords(e) {
    const canvas = document.getElementById("tokenCanvas");
    const t = getActiveToken();
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * t.width,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * t.height,
    };
  }

  function setActiveTool(tool) {
    state.activeTool = tool || "select";
    document.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-tool") === state.activeTool);
    });
    const canvas = document.getElementById("tokenCanvas");
    if (canvas) {
      canvas.classList.toggle("drawing", state.activeTool === "rect" || state.activeTool === "circle");
      canvas.style.cursor =
        state.activeTool === "rect" || state.activeTool === "circle" ? "crosshair" :
        state.activeTool === "text" ? "text" : "default";
    }
    updateStageMeta();
  }

  function hitTestSelectionHandles(t, ctx, pt, ds) {
    if (t.selectedId === null) return null;
    const tol = Math.max(8, 12 / ds);
    let box = null;
    let kind = "layer";
    let item = null;

    if (t.selectedKind === "attr" && state.showLiveAttrs) {
      const a = (t.attributes || []).find((x) => x.id === t.selectedId);
      if (a && a.display) {
        box = getAttrVisualBox(ctx, a, t.width, t.height);
        kind = "attr";
        item = a;
      }
    } else if (t.selectedKind !== "attr") {
      const sel = (t.layers || []).find((x) => x.id === t.selectedId);
      if (sel && sel.visible) {
        const b = getLayerBounds(ctx, sel);
        box = { x: sel.x, y: sel.y, w: b.w, h: b.h, rot: sel.rotation || 0 };
        kind = "layer";
        item = sel;
      }
    }
    if (!box) return null;

    const h = getHandlePositions(box.x, box.y, box.w, box.h, box.rot, ds, t.width, t.height);
    let best = null;
    let bestDist = tol;

    const rotDist = Math.hypot(pt.x - h.rot.x, pt.y - h.rot.y);
    if (rotDist <= bestDist) {
      bestDist = rotDist;
      best = { handle: "rot", kind, item, box };
    }
    for (const key of ["tl", "tr", "br", "bl"]) {
      const c = h[key];
      const d = Math.hypot(pt.x - c.x, pt.y - c.y);
      if (d <= bestDist) {
        bestDist = d;
        best = { handle: key, kind, item, box };
      }
    }
    return best;
  }

  function tryStartHandleDrag(canvas, e, t, ctx, pt, ds) {
    const hit = hitTestSelectionHandles(t, ctx, pt, ds);
    if (!hit) return false;
    if (hit.handle === "rot") {
      dragOp = {
        mode: "rotate",
        kind: hit.kind,
        item: hit.item,
        origRot: hit.item.rotation || 0,
        startAngle: Math.atan2(pt.y - hit.box.y, pt.x - hit.box.x),
        changed: false,
      };
    } else {
      dragOp = {
        mode: "scale",
        kind: hit.kind,
        item: hit.item,
        originX: hit.box.x,
        originY: hit.box.y,
        startDist: Math.max(8, Math.hypot(pt.x - hit.box.x, pt.y - hit.box.y)),
        origFontSize: hit.item.fontSize || 20,
        origScale: hit.item.scale || 100,
        origW: hit.item.w || 64,
        origH: hit.item.h || 64,
        changed: false,
      };
    }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    return true;
  }

  function cornerCursorFor(handle, rotDeg) {
    const base = handle === "tl" || handle === "br" ? 135 : 45;
    const ang = (((base + (rotDeg || 0)) % 180) + 180) % 180;
    if (ang < 22.5 || ang >= 157.5) return "ew-resize";
    if (ang < 67.5) return "nesw-resize";
    if (ang < 112.5) return "ns-resize";
    return "nwse-resize";
  }

  function onCanvasPointerDown(e) {
    if (e.button !== 0 || state.spaceHeld) return;
    const canvas = document.getElementById("tokenCanvas");
    const t = getActiveToken();
    const ctx = canvas.getContext("2d");
    const pt = canvasEventToTokenCoords(e);
    const ds = getDisplayScale();

    if (state.activeTool === "rect" || state.activeTool === "circle") {
      const fgCol = isDarkHex(t.bgColor) ? "#f8fafc" : "#ffffff";
      const shape = {
        id: nextLayerId++,
        type: state.activeTool,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        w: 2,
        h: 2,
        rotation: 0,
        fillEnabled: true,
        fillColor: fgCol,
        strokeEnabled: false,
        strokeColor: fgCol,
        strokeWidth: 2,
        opacity: 100,
        visible: true,
      };
      t.layers.push(shape);
      t.selectedKind = "layer";
      t.selectedId = shape.id;
      dragOp = { mode: "draw", item: shape, startX: pt.x, startY: pt.y, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      syncAllUI(true);
      return;
    }

    if (state.activeTool === "text") {
      setActiveTool("select");
      addTextLayer({ x: pt.x, y: pt.y });
      return;
    }

    if (tryStartHandleDrag(canvas, e, t, ctx, pt, ds)) return;

    if (state.showLiveAttrs) {
      const attrs = t.attributes || [];
      for (let i = attrs.length - 1; i >= 0; i--) {
        const a = attrs[i];
        if (!a.display) continue;
        const vb = getAttrVisualBox(ctx, a, t.width, t.height);
        if (hitTestBox(pt.x, pt.y, vb.x, vb.y, vb.w, vb.h, vb.rot)) {
          let targetAttr = a;
          let cloned = false;
          if (e.altKey) {
            targetAttr = deepClone(a);
            targetAttr.id = nextAttrId++;
            targetAttr.isDefault = false;
            targetAttr.key = ensureUniqueAttrKey(t.attributes, `${a.key}_2`, targetAttr.id);
            t.attributes.push(targetAttr);
            cloned = true;
          }
          t.selectedKind = "attr";
          t.selectedId = targetAttr.id;
          dragOp = {
            mode: "move",
            kind: "attr",
            item: targetAttr,
            dx: pt.x - (targetAttr.nx ?? 0.5) * t.width,
            dy: pt.y - (targetAttr.ny ?? 0.5) * t.height,
            moved: false,
            changed: cloned,
          };
          try { canvas.setPointerCapture(e.pointerId); } catch {}
          syncAllUI(true);
          return;
        }
      }
    }

    for (let i = t.layers.length - 1; i >= 0; i--) {
      const l = t.layers[i];
      if (!l.visible) continue;
      const b = getLayerBounds(ctx, l);
      if (hitTestBox(pt.x, pt.y, l.x, l.y, b.w, b.h, l.rotation || 0)) {
        let targetLayer = l;
        let cloned = false;
        if (e.altKey) {
          targetLayer = deepClone(l);
          targetLayer.id = nextLayerId++;
          t.layers.splice(i + 1, 0, targetLayer);
          cloned = true;
        }
        t.selectedKind = "layer";
        t.selectedId = targetLayer.id;
        dragOp = {
          mode: "move",
          kind: "layer",
          item: targetLayer,
          dx: pt.x - targetLayer.x,
          dy: pt.y - targetLayer.y,
          moved: false,
          changed: cloned,
        };
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        syncAllUI(true);
        return;
      }
    }

    t.selectedKind = "layer";
    t.selectedId = null;
    syncAllUI(true);
  }

  function onCanvasPointerMove(e) {
    const canvas = document.getElementById("tokenCanvas");
    const t = getActiveToken();
    const pt = canvasEventToTokenCoords(e);

    if (!dragOp) {
      if (state.spaceHeld || !canvas || !t) return;
      if (state.activeTool !== "select") {
        canvas.style.cursor = state.activeTool === "text" ? "text" : "crosshair";
        return;
      }
      const ctx = canvas.getContext("2d");
      const ds = getDisplayScale();
      const handleHit = hitTestSelectionHandles(t, ctx, pt, ds);
      if (handleHit) {
        canvas.style.cursor = handleHit.handle === "rot" ? "grab" : cornerCursorFor(handleHit.handle, handleHit.box.rot);
        return;
      }
      let overObject = false;
      if (state.showLiveAttrs) {
        for (let i = (t.attributes || []).length - 1; i >= 0; i--) {
          const a = t.attributes[i];
          if (!a.display) continue;
          const vb = getAttrVisualBox(ctx, a, t.width, t.height);
          if (hitTestBox(pt.x, pt.y, vb.x, vb.y, vb.w, vb.h, vb.rot)) {
            overObject = true;
            break;
          }
        }
      }
      if (!overObject) {
        for (let i = t.layers.length - 1; i >= 0; i--) {
          const l = t.layers[i];
          if (!l.visible) continue;
          const b = getLayerBounds(ctx, l);
          if (hitTestBox(pt.x, pt.y, l.x, l.y, b.w, b.h, l.rotation || 0)) {
            overObject = true;
            break;
          }
        }
      }
      canvas.style.cursor = overObject ? "move" : "default";
      return;
    }

    const l = dragOp.item;
    if (dragOp.mode === "draw") {
      let dx = pt.x - dragOp.startX;
      let dy = pt.y - dragOp.startY;
      if (e.shiftKey) {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * side;
        dy = Math.sign(dy || 1) * side;
      }
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragOp.moved = true;
      l.w = clamp(Math.round(Math.abs(dx)), 6, 2048);
      l.h = clamp(Math.round(Math.abs(dy)), 6, 2048);
      l.x = Math.round(dragOp.startX + dx / 2);
      l.y = Math.round(dragOp.startY + dy / 2);
    } else if (dragOp.mode === "move") {
      let nx = Math.round(pt.x - dragOp.dx);
      let ny = Math.round(pt.y - dragOp.dy);
      const cx = Math.round(t.width / 2);
      const cy = Math.round(t.height / 2);
      if (e.shiftKey) {
        const step = Math.max(8, Math.min(32, Math.round(Math.min(t.width, t.height) / 16)));
        nx = Math.abs(nx - cx) <= step * 0.45 ? cx : Math.round(nx / step) * step;
        ny = Math.abs(ny - cy) <= step * 0.45 ? cy : Math.round(ny / step) * step;
        state.snapGridSize = step;
        state.centerGuides = { x: nx === cx, y: ny === cy };
      } else {
        state.snapGridSize = 0;
        const magX = Math.abs(nx - cx) <= 4;
        const magY = Math.abs(ny - cy) <= 4;
        if (magX) nx = cx;
        if (magY) ny = cy;
        state.centerGuides = { x: magX, y: magY };
      }
      const curX = dragOp.kind === "attr" ? (l.nx ?? 0.5) * t.width : l.x;
      const curY = dragOp.kind === "attr" ? (l.ny ?? 0.5) * t.height : l.y;
      if (Math.abs(nx - curX) > 2 || Math.abs(ny - curY) > 2) dragOp.moved = true;
      if (dragOp.kind === "attr") {
        const nextNx = clamp(nx / t.width, 0, 1);
        const nextNy = clamp(ny / t.height, 0, 1);
        if (nextNx !== l.nx || nextNy !== l.ny) dragOp.changed = true;
        l.nx = nextNx;
        l.ny = nextNy;
      } else {
        if (nx !== l.x || ny !== l.y) dragOp.changed = true;
        l.x = nx;
        l.y = ny;
      }
    } else if (dragOp.mode === "rotate") {
      if (canvas) canvas.style.cursor = "grabbing";
      const cx = dragOp.kind === "attr" ? (l.nx ?? 0.5) * t.width : l.x;
      const cy = dragOp.kind === "attr" ? (l.ny ?? 0.5) * t.height : l.y;
      const curAngle = Math.atan2(pt.y - cy, pt.x - cx);
      let deltaAngle = ((curAngle - dragOp.startAngle) * 180) / Math.PI;
      while (deltaAngle > 180) deltaAngle -= 360;
      while (deltaAngle < -180) deltaAngle += 360;
      let deg = Math.round(dragOp.origRot + deltaAngle);
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      if ((deg || 0) !== (l.rotation || 0)) dragOp.changed = true;
      l.rotation = deg || 0;
    } else if (dragOp.mode === "scale") {
      if (dragOp.kind === "attr") {
        const dist = Math.max(6, Math.hypot(pt.x - dragOp.originX, pt.y - dragOp.originY));
        const nextFs = clamp(Math.round(dragOp.origFontSize * (dist / dragOp.startDist)), 6, 120);
        if (nextFs !== l.fontSize) {
          l.fontSize = nextFs;
          dragOp.changed = true;
        }
      } else if (l.type === "rect" || l.type === "circle") {
        let nextW = l.w;
        let nextH = l.h;
        if (e.shiftKey) {
          const dist = Math.max(6, Math.hypot(pt.x - l.x, pt.y - l.y));
          nextW = clamp(Math.round(dragOp.origW * (dist / dragOp.startDist)), 8, 2048);
          nextH = clamp(Math.round(dragOp.origH * (dist / dragOp.startDist)), 8, 2048);
        } else {
          const rad = -((l.rotation || 0) * Math.PI) / 180;
          const dx = pt.x - l.x;
          const dy = pt.y - l.y;
          const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
          const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
          nextW = clamp(Math.round(Math.abs(lx) * 2), 8, 2048);
          nextH = clamp(Math.round(Math.abs(ly) * 2), 8, 2048);
        }
        if (nextW !== l.w || nextH !== l.h) {
          l.w = nextW;
          l.h = nextH;
          dragOp.changed = true;
        }
      } else {
        const dist = Math.max(6, Math.hypot(pt.x - l.x, pt.y - l.y));
        const ratio = dist / dragOp.startDist;
        if (l.type === "text") {
          const nextFs = clamp(Math.round(dragOp.origFontSize * ratio), 6, 240);
          if (nextFs !== l.fontSize) {
            l.fontSize = nextFs;
            dragOp.changed = true;
          }
        } else {
          const nextSc = clamp(Math.round(dragOp.origScale * ratio), 1, 2000);
          if (nextSc !== l.scale) {
            l.scale = nextSc;
            dragOp.changed = true;
          }
        }
      }
    }

    renderStage();
    syncInspectorValues();
  }

  function onCanvasPointerUp(e) {
    if (!dragOp) return;
    const canvas = document.getElementById("tokenCanvas");
    if (e && canvas) {
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
    }
    const finished = dragOp;
    dragOp = null;
    state.snapGridSize = 0;
    state.centerGuides = { x: false, y: false };
    if (canvas) canvas.style.cursor = "default";

    if (finished.mode === "draw") {
      if (!finished.moved) {
        const activeTok = getActiveToken();
        if (finished.item.type === "rect" && activeTok) {
          finished.item.w = clamp(Math.round(activeTok.width * 0.22), 28, 320);
          finished.item.h = clamp(Math.round(activeTok.height * 0.66), 48, 480);
        } else {
          finished.item.w = 72;
          finished.item.h = 72;
        }
      }
      setActiveTool("select");
      pushHistory();
      syncAllUI(true);
      return;
    }

    if (finished.mode === "scale" && (finished.item.type === "rect" || finished.item.type === "circle")) {
      renderLayersList();
    }
    renderStage();
    syncInspectorValues();
    if (finished.changed) pushHistory();
  }

  function onKeyDown(e) {
    const tag = (e.target && e.target.tagName) || "";
    if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }

    if (state.view === "manager") {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        if (state.mgrSelectedUids.size > 0) {
          document.getElementById("btnMgrBulkDup")?.click();
        } else {
          duplicateToken(state.activeTokenIdx);
        }
      }
      return;
    }

    if (state.view !== "editor") return;
    const k = e.key.toLowerCase();

    if (e.code === "Space" && !state.spaceHeld) {
      e.preventDefault();
      state.spaceHeld = true;
      document.getElementById("canvasViewport")?.classList.add("panning");
      return;
    }

    const t = getActiveToken();
    const selLayer = t && t.selectedKind !== "attr" ? (t.layers || []).find((x) => x.id === t.selectedId) : null;
    const selAttr = t && t.selectedKind === "attr" ? (t.attributes || []).find((x) => x.id === t.selectedId) : null;

    if ((e.metaKey || e.ctrlKey) && k === "d" && t && t.selectedId !== null) {
      e.preventDefault();
      document.getElementById("btnDupSel")?.click();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && k === "c" && selLayer) {
      e.preventDefault();
      layerClipboard = deepClone(selLayer);
      showToast("Copied layer");
      return;
    }

    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      if (e.key === "+" || e.key === "=") { e.preventDefault(); stepZoom(1.25); return; }
      if (e.key === "-" || e.key === "_") { e.preventDefault(); stepZoom(0.8); return; }
      if (e.key === "0") { e.preventDefault(); resetZoomFit(); return; }
      if (e.key === "1") { e.preventDefault(); state.zoom = 1; applyCanvasZoom(true); renderStage(); return; }
    }

    if (!e.metaKey && !e.ctrlKey && !e.altKey && selLayer && (e.key === "[" || e.key === "]" || e.key === "{" || e.key === "}")) {
      const idx = t.layers.findIndex((x) => x.id === selLayer.id);
      if (idx !== -1) {
        e.preventDefault();
        const moveUp = e.key === "]" || e.key === "}";
        const toExtreme = e.shiftKey || e.key === "{" || e.key === "}";
        if (moveUp && idx < t.layers.length - 1) {
          t.layers.splice(idx, 1);
          if (toExtreme) t.layers.push(selLayer);
          else t.layers.splice(idx + 1, 0, selLayer);
          pushHistory();
          syncAllUI(false);
        } else if (!moveUp && idx > 0) {
          t.layers.splice(idx, 1);
          if (toExtreme) t.layers.unshift(selLayer);
          else t.layers.splice(idx - 1, 0, selLayer);
          pushHistory();
          syncAllUI(false);
        }
        return;
      }
    }

    // If a text layer is selected and user types any printable key directly, start editing text immediately
    if (
      selLayer &&
      selLayer.type === "text" &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !(state.activeTool !== "select" && ["r", "o", "v"].includes(k))
    ) {
      e.preventDefault();
      e.stopPropagation();
      selLayer.text = selLayer.text === "LABEL" ? e.key : (selLayer.text || "") + e.key;
      renderStage();
      renderLayersList();
      syncInspectorValues();
      setTimeout(() => focusTextEditor(false), 0);
      pushHistory();
      return;
    }

    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === "+" || e.key === "=") { e.preventDefault(); stepZoom(1.25); return; }
      if (e.key === "-" || e.key === "_") { e.preventDefault(); stepZoom(0.8); return; }
      if (e.key === "0") { e.preventDefault(); resetZoomFit(); return; }
      if (e.key === "1") { e.preventDefault(); state.zoom = 1; applyCanvasZoom(true); renderStage(); return; }

      if ((e.key === "Enter" || e.key === "F2") && (selLayer?.type === "text" || selAttr)) {
        e.preventDefault();
        if (selLayer?.type === "text") {
          focusTextEditor(true);
        } else {
          const valEl = document.getElementById("insAttrVal");
          if (valEl) { valEl.focus(); valEl.select(); }
        }
        return;
      }
      if (k === "escape") {
        if (state.activeTool !== "select") {
          setActiveTool("select");
        } else if (t && t.selectedId !== null) {
          t.selectedKind = "layer";
          t.selectedId = null;
          syncAllUI(true);
        }
        return;
      }
      if (k === "v") { setActiveTool("select"); return; }
      if (k === "r") { setActiveTool("rect"); return; }
      if (k === "o") { setActiveTool("circle"); return; }
      if (k === "t") { setActiveTool("text"); return; }
      if (k === "l") { switchLeftTab("library"); return; }
      if (k === "i") { document.getElementById("imgFileInput").click(); return; }
    }

    if (!t || t.selectedId === null) return;

    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      deleteSelected();
      return;
    }

    const step = e.shiftKey ? 10 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();

    if (t.selectedKind === "attr") {
      const a = (t.attributes || []).find((x) => x.id === t.selectedId);
      if (!a) return;
      a.nx = clamp((a.nx ?? 0.5) + delta[0] / t.width, 0, 1);
      a.ny = clamp((a.ny ?? 0.5) + delta[1] / t.height, 0, 1);
    } else if (selLayer) {
      selLayer.x += delta[0];
      selLayer.y += delta[1];
    }

    renderStage();
    syncInspectorValues();
    scheduleArrowHistory();
  }

  // --- Wargame Serialization, Import & Exports ---

  function importWargamePieces(wgData) {
    return importPiecesWithFactory(wgData, createToken, () => nextAttrId++);
  }

  async function handleExportPng() {
    const t = getActiveToken();
    await awaitTokenImages([t]);
    const blob = await renderTokenToPngBlob(t, imgCache);
    if (!blob) {
      showToast("Export failed: unable to encode PNG.");
      return;
    }
    const filename = `${sanitizeName(t.name, "token")}.png`;
    downloadBlob(blob, filename);
    showToast(`Exported ${filename}`);
  }

  function handleExportJson() {
    const proj = sanitizeName(state.projectName, "token_pack");
    const wg = buildWargamePack(state.tokens, proj);
    downloadText(JSON.stringify(wg, null, 2), `${proj}.wargame`, "application/json;charset=utf-8");
    showToast(`Exported JSON: ${proj}.wargame (${state.tokens.length} piece(s))`);
  }

  function handleSaveProject() {
    syncToActiveProject();
    const proj = sanitizeName(state.projectName, "token_pack");
    const payload = {
      format: "token_studio_project_v3",
      exportedAt: new Date().toISOString(),
      projectName: proj,
      activeProjectId: state.activeProjectId,
      customTemplates: state.customTemplates,
      projects: state.projects,
      tokens: state.tokens,
    };
    downloadText(JSON.stringify(payload, null, 2), `${proj}.tokenstudio.json`, "application/json;charset=utf-8");
    showToast(`Saved ${proj}.tokenstudio.json (${getTotalTokensCount()} total token(s))`);
  }

  async function handleExportZip() {
    syncToActiveProject();
    const proj = sanitizeName(state.projectName, "token_pack");
    const root = `${proj}_pack`;
    const entries = [];
    const manifest = [];
    const resolved = resolveExportTokens(state.tokens);

    await awaitTokenImages(state.tokens);

    for (let idx = 0; idx < resolved.length; idx++) {
      const { token, folder, fileName, pieceId } = resolved[idx];
      const pngPath = `${root}/wargame/${folder}/${fileName}.png`;
      const blob = await renderTokenToPngBlob(token, imgCache);
      if (!blob) {
        showToast(`Failed encoding ${fileName}.png`);
        return;
      }
      entries.push({ path: pngPath, data: new Uint8Array(await blob.arrayBuffer()) });

      const jsonPath = `${root}/pieces/${folder}/${fileName}.json`;
      entries.push({
        path: jsonPath,
        data: JSON.stringify(buildWargamePiece(token, idx, fileName, folder, proj), null, 2),
      });

      manifest.push({
        pieceId,
        name: fileName,
        bucket: folder,
        engineImage: `${folder}/${fileName}.png`,
        wargamePng: `wargame/${folder}/${fileName}.png`,
        pieceJson: `pieces/${folder}/${fileName}.json`,
        width: token.width,
        height: token.height,
      });
    }

    entries.push({
      path: `${root}/imports/${proj}.wargame`,
      data: JSON.stringify(buildWargamePack(state.tokens, proj), null, 2),
    });
    entries.push({
      path: `${root}/wargame/import/orbat.csv`,
      data: buildOrbatCsv(state.tokens, proj, proj),
    });
    entries.push({
      path: `${root}/wargame/import/templates/${proj}.csv`,
      data: buildTemplateCsv(getActiveToken()),
    });
    entries.push({
      path: `${root}/manifest.json`,
      data: JSON.stringify({ projectName: proj, exportedAt: new Date().toISOString(), storage: getProjectStorageInfo(proj, state.tokens), tokens: manifest }, null, 2),
    });
    entries.push({
      path: `${root}/${proj}.tokenstudio.json`,
      data: JSON.stringify({ format: "token_studio_project_v3", projectName: proj, customTemplates: state.customTemplates, projects: state.projects, tokens: state.tokens }, null, 2),
    });

    downloadBlob(createZipBlob(entries), `${root}.zip`);
    showToast(`Exported ${root}.zip (${state.tokens.length} token(s), wargame/ + imports/)`);
  }

  // --- Wiring Events ---

  function bindEvents() {
    document.getElementById("navEditor").addEventListener("click", () => switchView("editor"));
    document.getElementById("navManager").addEventListener("click", () => switchView("manager"));
    document.getElementById("btnUndo").addEventListener("click", undo);
    document.getElementById("btnRedo").addEventListener("click", redo);
    document.getElementById("btnExportPng").addEventListener("click", handleExportPng);
    document.getElementById("btnExportJson").addEventListener("click", handleExportJson);
    document.getElementById("btnExportZip").addEventListener("click", handleExportZip);

    // Inline Stage Token Switcher
    document.getElementById("selActiveToken").addEventListener("change", (e) => {
      state.activeTokenIdx = clamp(Number(e.target.value) || 0, 0, state.tokens.length - 1);
      applyCanvasZoom(false);
      syncAllUI(true);
    });
    document.getElementById("btnPrevToken").addEventListener("click", () => {
      if (state.tokens.length <= 1) return;
      state.activeTokenIdx = (state.activeTokenIdx - 1 + state.tokens.length) % state.tokens.length;
      applyCanvasZoom(false);
      syncAllUI(true);
    });
    document.getElementById("btnNextToken").addEventListener("click", () => {
      if (state.tokens.length <= 1) return;
      state.activeTokenIdx = (state.activeTokenIdx + 1) % state.tokens.length;
      applyCanvasZoom(false);
      syncAllUI(true);
    });
    document.getElementById("btnQuickDupToken").addEventListener("click", () => {
      duplicateToken(state.activeTokenIdx);
    });
    document.getElementById("btnQuickNewToken").addEventListener("click", () => {
      const newName = nextUniqueTokenName("draft_unit");
      const sw = BG_SWATCHES[state.tokens.length % BG_SWATCHES.length].color;
      state.tokens.push(createPresetToken({
        name: newName,
        folder: "development",
        bgColor: sw,
        width: 290,
        height: 224,
        silhouetteId: "challenger_2",
        label: newName.replace(/_/g, " ").toUpperCase(),
        combatStrength: "14",
        health: "100%",
        movement: "M8",
        includeRightStatBoxes: true,
      }));
      state.activeTokenIdx = state.tokens.length - 1;
      state.lockSquare = false;
      pushHistory();
      applyCanvasZoom(false);
      syncAllUI(true);
      showToast(`Created ${newName} in Development Area`);
    });

    // Data tab: Templates & Piece Metadata & Attributes
    const selTpl = document.getElementById("selTemplate");
    selTpl.addEventListener("change", syncDelTplButton);
    document.getElementById("btnDelTpl").addEventListener("click", () => {
      const idx = state.customTemplates.findIndex((c) => c.id === selTpl.value);
      if (idx === -1) return;
      const removed = state.customTemplates.splice(idx, 1)[0];
      saveCustomTemplates();
      renderDataPanel();
      showToast(`Deleted template "${removed.name}"`);
    });
    document.getElementById("btnApplyTpl").addEventListener("click", () => {
      const tpl = getAllTemplates().find((x) => x.id === selTpl.value);
      if (!tpl) return;
      applyTemplateToToken(getActiveToken(), tpl);
      enableLivePreview();
      pushHistory();
      syncAllUI(true);
      showToast(`Applied template "${tpl.name}"`);
    });
    document.getElementById("btnApplyTplAll").addEventListener("click", () => {
      const tpl = getAllTemplates().find((x) => x.id === selTpl.value);
      if (!tpl) return;
      state.tokens.forEach((tok) => applyTemplateToToken(tok, tpl));
      enableLivePreview();
      pushHistory();
      syncAllUI(true);
      showToast(`Applied template "${tpl.name}" to all ${state.tokens.length} token(s)`);
    });
    document.getElementById("btnSaveTpl").addEventListener("click", () => {
      const t = getActiveToken();
      const inp = document.getElementById("inpNewTplName");
      const name = (inp.value || "").trim() || `${t.name} Template`;
      const slots = (t.attributes || []).map((a) => ({
        key: a.key,
        defaultValue: a.value || "",
        display: !!a.display,
        nx: Number((a.nx ?? 0.5).toFixed(4)),
        ny: Number((a.ny ?? 0.5).toFixed(4)),
        fontSize: Math.round(a.fontSize || 20),
        color: normalizeHex(a.color, "#000000"),
        hAlign: a.hAlign ?? 1,
        vAlign: a.vAlign ?? 8,
        rotation: Math.round(a.rotation || 0),
        wrap: !!a.wrap,
        clip: !!a.clip,
      }));
      const tpl = { id: "tpl_" + Date.now(), name, slots };
      state.customTemplates.unshift(tpl);
      saveCustomTemplates();
      inp.value = "";
      renderDataPanel();
      selTpl.value = tpl.id;
      syncDelTplButton();
      showToast(`Saved template "${name}"`);
    });

    const bindMeta = (id, prop) => {
      const el = document.getElementById(id);
      el.addEventListener("input", () => { getActiveToken()[prop] = el.value; });
      el.addEventListener("change", pushHistory);
    };
    bindMeta("inpMetaTeam", "pieceTeam");
    bindMeta("inpMetaGroup", "pieceGroup");
    bindMeta("inpMetaOn", "pieceOn");
    document.getElementById("selMetaUse").addEventListener("change", (e) => {
      getActiveToken().pieceUse = e.target.value;
      pushHistory();
    });

    const addCustomAttrFromInputs = () => {
      const t = getActiveToken();
      const kEl = document.getElementById("inpNewAttrKey");
      const vEl = document.getElementById("inpNewAttrVal");
      const key = ensureUniqueAttrKey(t.attributes, kEl?.value || `custom_${(t.attributes?.length || 0) + 1}`);
      const value = (vEl?.value || "").trim() || "0";
      const slotsY = [0.28, 0.44, 0.60, 0.74];
      const customIdx = (t.attributes || []).filter((a) => !a.isDefault).length;

      const attr = {
        id: nextAttrId++,
        key,
        value,
        isDefault: false,
        display: true,
        nx: 0.5,
        ny: slotsY[customIdx % slotsY.length],
        fontSize: 18,
        color: isDarkHex(t.bgColor) ? "#f8fafc" : "#000000",
        hAlign: 1,
        vAlign: 0,
        rotation: 0,
        wrap: false,
        clip: false,
      };
      t.attributes.push(attr);
      t.selectedKind = "attr";
      t.selectedId = attr.id;
      enableLivePreview();
      if (kEl) kEl.value = "";
      if (vEl) vEl.value = "";
      pushHistory();
      syncAllUI(true);
      showToast(`Added /${key} = ${value}`);
    };

    document.getElementById("btnAddAttr").addEventListener("click", addCustomAttrFromInputs);
    document.getElementById("inpNewAttrKey").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addCustomAttrFromInputs(); }
    });
    document.getElementById("inpNewAttrVal").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addCustomAttrFromInputs(); }
    });

    document.getElementById("chkPreviewLive").addEventListener("change", (e) => {
      state.showLiveAttrs = e.target.checked;
      const t = getActiveToken();
      if (!state.showLiveAttrs && t.selectedKind === "attr") {
        t.selectedKind = "layer";
        t.selectedId = null;
        renderDataPanel();
        renderInspector(true);
      }
      renderStage();
    });

    // Left tabs & Library sub-tabs
    document.querySelectorAll(".sidebar-tab").forEach((btn) =>
      btn.addEventListener("click", () => switchLeftTab(btn.getAttribute("data-tab")))
    );
    const tabB = document.getElementById("libTabBuiltin");
    const tabW = document.getElementById("libTabWiki");
    tabB.addEventListener("click", () => {
      tabB.classList.add("active");
      tabW.classList.remove("active");
      document.getElementById("libPaneBuiltin").style.display = "block";
      document.getElementById("libPaneWiki").style.display = "none";
    });
    tabW.addEventListener("click", () => {
      tabW.classList.add("active");
      tabB.classList.remove("active");
      document.getElementById("libPaneWiki").style.display = "block";
      document.getElementById("libPaneBuiltin").style.display = "none";
      ensureWikiTabReady();
    });
    document.getElementById("btnWikiRetry").addEventListener("click", () => {
      state.wikiError = "";
      ensureWikiTabReady();
      showToast(isOnline() ? "Wikimedia connection ready" : "Still offline — using built-in silhouettes");
    });
    global.addEventListener("online", () => {
      updateWikiOfflineBanner("");
      if (document.getElementById("libPaneWiki")?.style.display !== "none") ensureWikiTabReady();
    });
    global.addEventListener("offline", () => {
      updateWikiOfflineBanner("Offline mode — internet disconnected. All 160 built-in silhouettes work offline.");
    });
    global.addEventListener("unhandledrejection", (ev) => {
      const msg = String(ev?.reason?.message || ev?.reason || "");
      if (/wikimedia|fetch|network|offline|abort/i.test(msg)) {
        ev.preventDefault();
        updateWikiOfflineBanner("Wikimedia network unavailable — working safely in offline mode.");
      }
    });

    // Tool Rail
    document.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => setActiveTool(btn.getAttribute("data-tool")));
    });
    const imgInput = document.getElementById("imgFileInput");
    document.getElementById("toolAddImage").addEventListener("click", () => imgInput.click());
    imgInput.addEventListener("change", () => {
      Array.from(imgInput.files || []).forEach((f) => {
        readImageFile(f, (src, w, h) => {
          addImageLayerFromSrc(src, f.name, w, h, { tintEnabled: false });
          showToast(`Imported ${f.name}`);
        });
      });
      imgInput.value = "";
    });
    document.getElementById("toolOpenLibrary").addEventListener("click", () => switchLeftTab("library"));

    // Inspector Header Duplicate / Delete
    document.getElementById("btnDupSel").addEventListener("click", () => {
      const t = getActiveToken();
      if (t.selectedKind === "attr") {
        const a = (t.attributes || []).find((x) => x.id === t.selectedId);
        if (!a) return;
        const copy = deepClone(a);
        copy.id = nextAttrId++;
        copy.isDefault = false;
        copy.key = ensureUniqueAttrKey(t.attributes, `${a.key}_2`, copy.id);
        copy.ny = clamp((a.ny ?? 0.5) + 0.08, 0, 1);
        t.attributes.push(copy);
        t.selectedKind = "attr";
        t.selectedId = copy.id;
        pushHistory();
        syncAllUI(true);
        return;
      }
      const l = (t.layers || []).find((x) => x.id === t.selectedId);
      if (!l) return;
      const copy = deepClone(l);
      copy.id = nextLayerId++;
      copy.x += 14;
      copy.y += 14;
      t.layers.push(copy);
      t.selectedKind = "layer";
      t.selectedId = copy.id;
      pushHistory();
      syncAllUI(true);
    });
    document.getElementById("btnDelSel").addEventListener("click", deleteSelected);

    // Token Name & Folder
    const nameEl = document.getElementById("inpTokenName");
    nameEl.addEventListener("input", () => {
      getActiveToken().name = nameEl.value;
      renderTokenSwitcher();
      renderStage();
    });
    nameEl.addEventListener("change", () => {
      getActiveToken().name = sanitizeName(nameEl.value, "token");
      pushHistory();
      syncAllUI(false);
    });
    const folderEl = document.getElementById("inpTokenFolder");
    folderEl.addEventListener("focus", () => { folderEl.dataset.prevFolder = getActiveToken().folder; });
    folderEl.addEventListener("input", () => { getActiveToken().folder = folderEl.value; renderStage(); });
    folderEl.addEventListener("change", () => {
      const t = getActiveToken();
      const prev = folderEl.dataset.prevFolder ?? t.folder;
      t.folder = sanitizeFolder(folderEl.value);
      if (!t.pieceGroup || t.pieceGroup === prev) t.pieceGroup = t.folder;
      folderEl.dataset.prevFolder = t.folder;
      pushHistory();
      syncAllUI(false);
    });

    // Size Controls
    document.querySelectorAll("[data-res]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [w, h] = btn.getAttribute("data-res").split("x").map(Number);
        state.lockSquare = w === h;
        resizeToken(getActiveToken(), w, h);
        pushHistory();
        applyCanvasZoom(false);
        syncAllUI(true);
      });
    });
    const rwEl = document.getElementById("resWidth");
    const rhEl = document.getElementById("resHeight");
    rwEl.addEventListener("change", () => {
      const t = getActiveToken();
      const w = clamp(Math.round(parseFiniteFloat(rwEl.value, t.width)), 64, 2048);
      resizeToken(t, w, state.lockSquare ? w : t.height);
      pushHistory();
      applyCanvasZoom(false);
      syncAllUI(true);
    });
    rhEl.addEventListener("change", () => {
      const t = getActiveToken();
      const h = clamp(Math.round(parseFiniteFloat(rhEl.value, t.height)), 64, 2048);
      resizeToken(t, state.lockSquare ? h : t.width, h);
      pushHistory();
      applyCanvasZoom(false);
      syncAllUI(true);
    });
    document.getElementById("chkLockSquare").addEventListener("change", (e) => {
      state.lockSquare = e.target.checked;
      const t = getActiveToken();
      if (state.lockSquare && t.width !== t.height) {
        resizeToken(t, t.width, t.width);
        pushHistory();
        applyCanvasZoom(false);
        syncAllUI(true);
      }
    });

    // Background & Border
    const swatchWrap = document.getElementById("bgSwatches");
    BG_SWATCHES.forEach((sw) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch-btn";
      b.dataset.color = sw.color;
      b.style.background = sw.color;
      b.title = sw.name;
      b.addEventListener("click", () => {
        const t = getActiveToken();
        const wasDark = isDarkHex(t.bgColor);
        const nowDark = isDarkHex(sw.color);
        t.bgColor = sw.color;
        t.bgTransparent = false;
        if (wasDark !== nowDark) {
          const oldFg = wasDark ? "#f8fafc" : "#111111";
          const newFg = nowDark ? "#f8fafc" : "#111111";
          if (normalizeHex(t.borderColor, "") === (wasDark ? "#94a3b8" : "#111111")) {
            t.borderColor = nowDark ? "#94a3b8" : "#111111";
          }
          for (const l of t.layers || []) {
            if (l.type === "text" && !l.boxBgEnabled && normalizeHex(l.color, "") === oldFg) {
              l.color = newFg;
            } else if (l.type === "image" && l.tintEnabled && normalizeHex(l.tintColor, "") === oldFg) {
              l.tintColor = newFg;
            }
          }
        }
        mgrThumbCache.delete(t.uid);
        pushHistory();
        syncAllUI(false);
      });
      swatchWrap.appendChild(b);
    });

    const bgCol = document.getElementById("inpBgColor");
    const bgHex = document.getElementById("inpBgHex");
    bgCol.addEventListener("input", () => {
      const t = getActiveToken();
      t.bgColor = bgCol.value;
      t.bgTransparent = false;
      bgHex.value = bgCol.value.toUpperCase();
      document.getElementById("chkBgTransparent").checked = false;
      renderStage();
    });
    bgCol.addEventListener("change", pushHistory);
    bgHex.addEventListener("change", () => {
      const t = getActiveToken();
      t.bgColor = normalizeHex(bgHex.value, t.bgColor);
      t.bgTransparent = false;
      pushHistory();
      syncAllUI(false);
    });
    document.getElementById("chkBgTransparent").addEventListener("change", (e) => {
      getActiveToken().bgTransparent = e.target.checked;
      pushHistory();
      renderStage();
    });

    const bgImgInput = document.getElementById("bgImageInput");
    document.getElementById("btnSetBgImage").addEventListener("click", () => bgImgInput.click());
    bgImgInput.addEventListener("change", () => {
      if (bgImgInput.files?.[0]) {
        readImageFile(bgImgInput.files[0], (src) => {
          getActiveToken().bgImage = src;
          pushHistory();
          syncAllUI(false);
          showToast("Background image set");
        });
      }
      bgImgInput.value = "";
    });
    document.getElementById("selBgFit").addEventListener("change", (e) => {
      getActiveToken().bgImageFit = e.target.value;
      pushHistory();
      renderStage();
    });
    document.getElementById("btnClearBgImage").addEventListener("click", () => {
      getActiveToken().bgImage = null;
      pushHistory();
      syncAllUI(false);
      showToast("Background image cleared");
    });

    document.getElementById("chkShowBorder").addEventListener("change", (e) => {
      getActiveToken().showBorder = e.target.checked;
      pushHistory();
      renderStage();
    });
    document.getElementById("inpBorderColor").addEventListener("input", (e) => {
      const t = getActiveToken();
      t.borderColor = e.target.value;
      t.showBorder = true;
      document.getElementById("chkShowBorder").checked = true;
      renderStage();
    });
    document.getElementById("inpBorderColor").addEventListener("change", pushHistory);
    document.getElementById("inpBorderWidth").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v)) {
        const t = getActiveToken();
        t.borderWidth = clamp(Math.round(v), 0, 24);
        if (t.borderWidth > 0) {
          t.showBorder = true;
          document.getElementById("chkShowBorder").checked = true;
        }
        renderStage();
      }
    });
    document.getElementById("inpBorderWidth").addEventListener("change", () => {
      const t = getActiveToken();
      t.borderWidth = clamp(Math.round(parseFiniteFloat(document.getElementById("inpBorderWidth").value, t.borderWidth)), 0, 24);
      if (t.borderWidth > 0) {
        t.showBorder = true;
        document.getElementById("chkShowBorder").checked = true;
      }
      document.getElementById("inpBorderWidth").value = String(t.borderWidth);
      pushHistory();
      renderStage();
    });

    // Built-in Silhouettes Filter
    document.querySelectorAll("[data-silcat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.builtinCatFilter = btn.getAttribute("data-silcat");
        document.querySelectorAll("[data-silcat]").forEach((b) => b.classList.toggle("active", b === btn));
        renderBuiltinSilhouettes();
      });
    });
    document.getElementById("inpSilSearch").addEventListener("input", (e) => {
      state.builtinSearch = e.target.value;
      renderBuiltinSilhouettes();
    });

    // Wikimedia Presets & Search
    const presetWrap = document.getElementById("wikiPresetChips");
    const syncWikiPresetActive = () => {
      presetWrap.querySelectorAll(".chip").forEach((c) => {
        c.classList.toggle("active", c.dataset.presetId === state.wikiActivePresetId);
      });
    };
    WIKIMEDIA_PRESETS.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.presetId = p.id;
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        state.wikiActivePresetId = p.id;
        syncWikiPresetActive();
        runWikimediaSearch(p.type, p.query, p.label, false);
      });
      presetWrap.appendChild(btn);
    });
    const wikiInp = document.getElementById("inpWikiSearch");
    const wikiClearBtn = document.getElementById("btnWikiClear");
    const syncWikiClearBtn = () => {
      if (wikiClearBtn) wikiClearBtn.style.display = wikiInp.value.trim() ? "inline-flex" : "none";
    };
    wikiInp.addEventListener("input", syncWikiClearBtn);
    if (wikiClearBtn) {
      wikiClearBtn.addEventListener("click", () => {
        wikiInp.value = "";
        syncWikiClearBtn();
        state.wikiActivePresetId = "";
        syncWikiPresetActive();
        state.wikiResults = [];
        state.wikiNextCursor = null;
        state.wikiLastQueryMode = "";
        state.wikiLastQueryText = "";
        state.wikiLastQueryLabel = "";
        state.wikiError = "";
        renderWikimediaSearchResults();
        wikiInp.focus();
      });
    }
    document.getElementById("btnWikiSearch").addEventListener("click", () => {
      const q = wikiInp.value.trim();
      if (q) {
        state.wikiActivePresetId = "";
        syncWikiPresetActive();
        runWikimediaSearch("search", q, q, false);
      }
    });
    wikiInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        document.getElementById("btnWikiSearch").click();
      }
    });
    const rerunActiveWikiSearch = () => {
      if (state.wikiLastQueryText) {
        runWikimediaSearch(state.wikiLastQueryMode || "search", state.wikiLastQueryText, state.wikiLastQueryLabel, false);
      }
    };
    document.getElementById("selWikiFileType")?.addEventListener("change", rerunActiveWikiSearch);
    document.getElementById("selWikiSort")?.addEventListener("change", rerunActiveWikiSearch);
    document.getElementById("btnWikiLoadMore")?.addEventListener("click", () => {
      if (state.wikiLastQueryText && state.wikiNextCursor !== null && !state.wikiLoadingMore) {
        runWikimediaSearch(state.wikiLastQueryMode || "search", state.wikiLastQueryText, state.wikiLastQueryLabel, true);
      }
    });

    // Zoom & Viewport Pan
    document.getElementById("btnZoomIn").addEventListener("click", () => stepZoom(1.25));
    document.getElementById("btnZoomOut").addEventListener("click", () => stepZoom(0.8));
    document.getElementById("btnZoomFit").addEventListener("click", resetZoomFit);
    document.getElementById("zoomLabel").addEventListener("click", () => {
      state.zoom = 1;
      applyCanvasZoom(true);
      renderStage();
    });

    const vp = document.getElementById("canvasViewport");
    vp.addEventListener("pointerdown", (e) => {
      if (state.spaceHeld || e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        panOp = { x: e.clientX, y: e.clientY, sl: vp.scrollLeft, st: vp.scrollTop };
        vp.classList.add("panning-active");
        try { vp.setPointerCapture(e.pointerId); } catch {}
      }
    }, true);
    vp.addEventListener("pointermove", (e) => {
      if (!panOp) return;
      e.preventDefault();
      vp.scrollLeft = panOp.sl - (e.clientX - panOp.x);
      vp.scrollTop = panOp.st - (e.clientY - panOp.y);
    });
    const endPan = (e) => {
      if (!panOp) return;
      if (e) { try { vp.releasePointerCapture(e.pointerId); } catch {} }
      panOp = null;
      vp.classList.remove("panning-active");
    };
    vp.addEventListener("pointerup", endPan);
    vp.addEventListener("pointercancel", endPan);
    vp.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        stepZoom(e.deltaY < 0 ? 1.15 : 0.87);
      }
    }, { passive: false });

    global.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        state.spaceHeld = false;
        vp.classList.remove("panning", "panning-active");
      }
      if (e.key === "Shift" && state.snapGridSize) {
        state.snapGridSize = 0;
        renderStage();
      }
    });
    global.addEventListener("blur", () => {
      if (dragOp && dragOp.mode === "draw" && !dragOp.moved) {
        const activeTok = getActiveToken();
        if (activeTok) {
          activeTok.layers = activeTok.layers.filter((x) => x.id !== dragOp.item.id);
          if (activeTok.selectedId === dragOp.item.id) activeTok.selectedId = null;
        }
      }
      state.spaceHeld = false;
      state.snapGridSize = 0;
      state.centerGuides = { x: false, y: false };
      dragOp = null;
      panOp = null;
      vp.classList.remove("panning", "panning-active");
      renderStage();
    });
    global.addEventListener("resize", () => {
      if (state.zoom === null && state.view === "editor") applyCanvasZoom(false);
    });

    // All Tokens, Projects & Bucket Board Actions
    document.getElementById("mgrSearch").addEventListener("input", (e) => {
      state.mgrSearch = e.target.value;
      renderManagerView();
    });
    document.getElementById("btnTogglePaths").addEventListener("click", () => {
      state.mgrShowPaths = !state.mgrShowPaths;
      renderProjectStorageBar();
    });
    document.getElementById("btnNewProject").addEventListener("click", () => {
      const existing = new Set(state.projects.map((p) => sanitizeName(p.name, "wargame")));
      let n = state.projects.length + 1;
      let pName = `wargame_${n}`;
      while (existing.has(pName)) pName = `wargame_${++n}`;
      const newProj = {
        id: "proj_" + Date.now() + "_" + n,
        name: pName,
        customBuckets: ["blue", "red"],
        tokens: [
          createPresetToken({
            name: "draft_unit_1",
            folder: "development",
            bgColor: "#D2F4F3",
            width: 290,
            height: 224,
            silhouetteId: "challenger_2",
            label: "DRAFT UNIT 1",
            combatStrength: "12",
            health: "100%",
            movement: "M8",
            includeRightStatBoxes: true,
          }),
        ],
      };
      state.projects.push(newProj);
      state.activeProjectId = newProj.id;
      state.mgrProjectScope = newProj.id;
      state.activeTokenIdx = 0;
      syncActiveProjectRefs();
      pushHistory();
      syncAllUI(true);
      showToast(`Created new wargame "${pName}"`);
    });

    const addBucketFromInput = () => {
      const inp = document.getElementById("inpNewBucket");
      const raw = (inp?.value || "").trim();
      if (!raw) return;
      const bId = sanitizeFolder(raw);
      const proj = getActiveProject();
      if (proj) {
        if (!proj.customBuckets) proj.customBuckets = [];
        if (!DEFAULT_BUCKETS.some((b) => b.id === bId) && !proj.customBuckets.includes(bId)) {
          proj.customBuckets.push(bId);
        }
      }
      if (inp) inp.value = "";
      state.mgrFolderFilter = bId;
      pushHistory();
      syncAllUI(false);
      showToast(`Bucket "${bId}" ready (wargame/${bId}/)`);
    };
    document.getElementById("btnAddBucket").addEventListener("click", addBucketFromInput);
    document.getElementById("inpNewBucket").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addBucketFromInput();
      }
    });

    document.getElementById("btnMgrSelectAll").addEventListener("click", () => {
      const filtered = getFilteredManagerTokens();
      const allSel = filtered.length > 0 && filtered.every(({ t }) => state.mgrSelectedUids.has(t.uid));
      if (allSel) {
        filtered.forEach(({ t }) => state.mgrSelectedUids.delete(t.uid));
      } else {
        filtered.forEach(({ t }) => state.mgrSelectedUids.add(t.uid));
      }
      renderManagerView();
    });
    document.getElementById("inpProjectName").addEventListener("change", (e) => {
      const proj = getActiveProject();
      const clean = sanitizeName(e.target.value, "token_pack");
      state.projectName = clean;
      if (proj) proj.name = clean;
      e.target.value = clean;
      pushHistory();
      syncAllUI(false);
    });
    document.getElementById("btnSaveProject").addEventListener("click", handleSaveProject);

    const loadProjInput = document.getElementById("loadProjectInput");
    document.getElementById("btnLoadProject").addEventListener("click", () => loadProjInput.click());
    loadProjInput.addEventListener("change", () => {
      const f = loadProjInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onerror = () => showToast(`Failed to read ${f.name}`);
      reader.onload = () => {
        try {
          const text = String(reader.result || "");
          if (f.name.toLowerCase().endsWith(".csv")) {
            const tpl = parseTemplateCsvText(text, f.name.replace(/\.csv$/i, ""));
            state.customTemplates.unshift(tpl);
            saveCustomTemplates();
            renderDataPanel();
            selTpl.value = tpl.id;
            syncDelTplButton();
            showToast(`Imported template "${tpl.name}" (${tpl.slots.length} field(s))`);
            return;
          }

          const parsed = JSON.parse(text);
          if (parsed && parsed.pieces && typeof parsed.pieces === "object") {
            const imported = importWargamePieces(parsed);
            if (imported.length === 0) throw new Error("No pieces found in .wargame file.");
            const pName = sanitizeName(parsed.info?.name || f.name.replace(/\.(wargame|json)$/i, ""), "imported_pack");
            const newProj = {
              id: "proj_" + Date.now(),
              name: pName,
              customBuckets: [],
              tokens: imported,
            };
            state.projects.push(newProj);
            state.activeProjectId = newProj.id;
            state.mgrProjectScope = "ALL_PROJECTS";
            state.activeTokenIdx = 0;
            state.mgrSelectedUids.clear();
            mgrThumbCache.clear();
            syncActiveProjectRefs();
            pushHistory();
            applyCanvasZoom(false);
            syncAllUI(true);
            showToast(`Imported ${imported.length} piece(s) into project "${pName}"`);
            return;
          }

          if (Array.isArray(parsed?.projects) && parsed.projects.length > 0) {
            const loadedProjects = parsed.projects.map((rp, i) => ({
              id: String(rp.id || "proj_" + Date.now() + "_" + i),
              name: sanitizeName(rp.name, "token_pack"),
              customBuckets: Array.isArray(rp.customBuckets) ? rp.customBuckets.map(sanitizeFolder) : [],
              tokens: reconcileTokens(rp.tokens),
            })).filter((p) => p.tokens.length > 0);
            if (loadedProjects.length === 0) throw new Error("No valid tokens found in project file.");
            if (Array.isArray(parsed.customTemplates)) {
              state.customTemplates = parsed.customTemplates;
              saveCustomTemplates();
            }
            state.projects = loadedProjects;
            state.activeProjectId = loadedProjects[0].id;
            state.mgrProjectScope = "ALL_PROJECTS";
            state.activeTokenIdx = 0;
            state.mgrSelectedUids.clear();
            mgrThumbCache.clear();
            syncActiveProjectRefs();
            state.history = [];
            state.historyIdx = -1;
            pushHistory();
            applyCanvasZoom(false);
            syncAllUI(true);
            showToast(`Loaded ${loadedProjects.length} project(s) (${getTotalTokensCount()} tokens)`);
            return;
          }

          if (!parsed || !Array.isArray(parsed.tokens) || parsed.tokens.length === 0) {
            throw new Error("Unrecognized project or .wargame file.");
          }
          const loaded = reconcileTokens(parsed.tokens);
          if (loaded.length === 0) throw new Error("No valid tokens found.");
          if (Array.isArray(parsed.customTemplates)) {
            state.customTemplates = parsed.customTemplates;
            saveCustomTemplates();
          }
          const pName = sanitizeName(parsed.projectName, "token_pack");
          const newProj = { id: "proj_" + Date.now(), name: pName, customBuckets: [], tokens: loaded };
          state.projects.push(newProj);
          state.activeProjectId = newProj.id;
          state.mgrProjectScope = "ALL_PROJECTS";
          state.activeTokenIdx = 0;
          state.mgrSelectedUids.clear();
          mgrThumbCache.clear();
          syncActiveProjectRefs();
          pushHistory();
          applyCanvasZoom(false);
          syncAllUI(true);
          showToast(`Loaded project "${pName}" (${loaded.length} tokens)`);
        } catch (err) {
          showToast("Load error: " + err.message);
        }
      };
      reader.readAsText(f);
      loadProjInput.value = "";
    });

    document.getElementById("btnMgrNewToken").addEventListener("click", () => {
      const targetBucket = state.mgrFolderFilter !== "ALL" ? state.mgrFolderFilter : "development";
      createDraftTokenInBucket(targetBucket);
    });

    document.getElementById("btnMgrBulkFolder").addEventListener("click", () => {
      const target = sanitizeFolder(document.getElementById("inpMgrBulkFolder").value || "development");
      moveTokensToBucket(Array.from(state.mgrSelectedUids), target);
    });

    document.getElementById("btnMgrBulkResize").addEventListener("click", () => {
      const raw = String(document.getElementById("selMgrBulkRes").value || "290x224");
      const [rw, rh] = raw.includes("x") ? raw.split("x").map(Number) : [Number(raw) || 256, Number(raw) || 256];
      let resized = 0;
      for (const p of state.projects) {
        for (const t of p.tokens || []) {
          if (state.mgrSelectedUids.has(t.uid)) {
            resizeToken(t, rw, rh);
            mgrThumbCache.delete(t.uid);
            resized++;
          }
        }
      }
      syncActiveProjectRefs();
      pushHistory();
      applyCanvasZoom(false);
      syncAllUI(true);
      showToast(`Resized ${resized} token(s) to ${rw}×${rh}`);
    });

    document.getElementById("btnMgrBulkStyle").addEventListener("click", () => {
      const src = getActiveToken();
      if (!src) return;
      let styled = 0;
      for (const p of state.projects) {
        for (const t of p.tokens || []) {
          if (state.mgrSelectedUids.has(t.uid) && t.uid !== src.uid) {
            t.bgColor = src.bgColor;
            t.bgTransparent = !!src.bgTransparent;
            t.bgImage = src.bgImage || null;
            t.bgImageFit = src.bgImageFit || "cover";
            t.borderColor = src.borderColor;
            t.borderWidth = src.borderWidth ?? 4;
            t.showBorder = !!src.showBorder;
            mgrThumbCache.delete(t.uid);
            styled++;
          }
        }
      }
      pushHistory();
      syncAllUI(false);
      showToast(styled ? `Applied "${src.name}" style to ${styled} token(s)` : "No other selected tokens to style.");
    });

    document.getElementById("btnMgrBulkDup").addEventListener("click", () => {
      let count = 0;
      for (const p of state.projects) {
        const toClone = (p.tokens || []).filter((t) => state.mgrSelectedUids.has(t.uid));
        for (const orig of toClone) {
          p.tokens.push(cloneToken(orig));
          count++;
        }
      }
      syncActiveProjectRefs();
      pushHistory();
      syncAllUI(true);
      showToast(`Duplicated ${count} token(s)`);
    });

    document.getElementById("btnMgrBulkExportPngs")?.addEventListener("click", async () => {
      const selected = [];
      for (const p of state.projects) {
        for (const t of p.tokens || []) {
          if (state.mgrSelectedUids.has(t.uid)) selected.push(t);
        }
      }
      if (selected.length === 0) return;
      showToast(`Rendering ${selected.length} clean PNG(s)...`);
      await awaitTokenImages(selected);
      const resolved = resolveExportTokens(selected);
      const entries = [];
      for (let i = 0; i < resolved.length; i++) {
        const { token, folder, fileName } = resolved[i];
        const blob = await renderTokenToPngBlob(token, imgCache);
        if (!blob) {
          showToast(`Failed encoding ${fileName}.png`);
          return;
        }
        entries.push({ path: `${folder}/${fileName}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const proj = sanitizeName(state.projectName, "tokens");
      const zipName = `${proj}_selected_pngs.zip`;
      downloadBlob(createZipBlob(entries), zipName);
      showToast(`Exported ${selected.length} clean PNG(s) (no live data) → ${zipName}`);
    });

    document.getElementById("btnMgrBulkExportSheet")?.addEventListener("click", async () => {
      const selected = [];
      for (const p of state.projects) {
        for (const t of p.tokens || []) {
          if (state.mgrSelectedUids.has(t.uid)) selected.push(t);
        }
      }
      if (selected.length === 0) return;
      showToast(`Building ${selected.length}-token PNG sheet...`);
      await awaitTokenImages(selected);
      const blob = await renderTokenSheetToPngBlob(selected, imgCache);
      if (!blob) {
        showToast("Failed encoding token sheet PNG");
        return;
      }
      const proj = sanitizeName(state.projectName, "tokens");
      const sheetName = `${proj}_sheet_${selected.length}.png`;
      downloadBlob(blob, sheetName);
      showToast(`Exported ${selected.length}-token sheet (no live data) → ${sheetName}`);
    });

    document.getElementById("btnMgrBulkDelete").addEventListener("click", () => {
      const total = getTotalTokensCount();
      if (state.mgrSelectedUids.size >= total) {
        showToast("At least one token must remain.");
        return;
      }
      const count = state.mgrSelectedUids.size;
      for (const uid of state.mgrSelectedUids) mgrThumbCache.delete(uid);
      for (const p of state.projects) {
        p.tokens = (p.tokens || []).filter((t) => !state.mgrSelectedUids.has(t.uid));
      }
      state.projects = state.projects.filter((p) => p.tokens.length > 0);
      if (!state.projects.some((p) => p.id === state.activeProjectId)) {
        state.activeProjectId = state.projects[0]?.id || "";
      }
      state.mgrSelectedUids.clear();
      syncActiveProjectRefs();
      pushHistory();
      applyCanvasZoom(false);
      syncAllUI(true);
      showToast(`Deleted ${count} token(s)`);
    });

    global.addEventListener("dragover", (e) => e.preventDefault());
    global.addEventListener("drop", (e) => e.preventDefault());

    // Stage drag & drop (multiple PNGs placed at exact drop point without double undo)
    const stage = document.getElementById("stageDropZone");
    stage.addEventListener("dragover", (e) => { e.preventDefault(); stage.classList.add("dragover"); });
    stage.addEventListener("dragleave", (e) => {
      if (e.relatedTarget && stage.contains(e.relatedTarget)) return;
      stage.classList.remove("dragover");
    });
    stage.addEventListener("drop", (e) => {
      e.preventDefault();
      stage.classList.remove("dragover");
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;
      const canvas = document.getElementById("tokenCanvas");
      const rect = canvas.getBoundingClientRect();
      const targetTok = getActiveToken();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      const dropX = inside ? Math.round(((e.clientX - rect.left) / (rect.width || 1)) * targetTok.width) : Math.round(targetTok.width / 2);
      const dropY = inside ? Math.round(((e.clientY - rect.top) / (rect.height || 1)) * targetTok.height) : Math.round(targetTok.height / 2);

      files.forEach((f, idx) => {
        readImageFile(f, (src, w, h) => {
          addImageLayerFromSrc(src, f.name, w, h, {
            targetToken: targetTok,
            x: clamp(dropX + idx * 14, 0, targetTok.width),
            y: clamp(dropY + idx * 14, 0, targetTok.height),
            tintEnabled: false,
          });
          showToast(`Dropped ${f.name}`);
        });
      });
    });

    // Clipboard Paste (Cmd/Ctrl+V) for PNG images or copied layer
    global.addEventListener("paste", (e) => {
      if (state.view === "manager") {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        if (state.mgrSelectedUids.size > 0) {
          document.getElementById("btnMgrBulkDup")?.click();
        } else {
          duplicateToken(state.activeTokenIdx);
        }
      }
      return;
    }

    if (state.view !== "editor") return;
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith("image/"));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (!file) return;
        e.preventDefault();
        readImageFile(file, (src, w, h) => {
          addImageLayerFromSrc(src, "Pasted Image", w, h, { tintEnabled: false });
          showToast("Pasted image onto token");
        });
        return;
      }
      if (layerClipboard) {
        e.preventDefault();
        const t = getActiveToken();
        const copy = deepClone(layerClipboard);
        copy.id = nextLayerId++;
        copy.x = clamp(Math.round((copy.x || t.width / 2) + 12), 0, t.width);
        copy.y = clamp(Math.round((copy.y || t.height / 2) + 12), 0, t.height);
        t.layers.push(copy);
        t.selectedKind = "layer";
        t.selectedId = copy.id;
        pushHistory();
        syncAllUI(true);
        showToast("Pasted layer");
      }
    });

    // Canvas pointer & keyboard
    const canvas = document.getElementById("tokenCanvas");
    canvas.addEventListener("pointerdown", onCanvasPointerDown);
    canvas.addEventListener("pointermove", onCanvasPointerMove);
    canvas.addEventListener("pointerup", onCanvasPointerUp);
    canvas.addEventListener("pointercancel", onCanvasPointerUp);
    canvas.addEventListener("dblclick", () => {
      const t = getActiveToken();
      if (!t || t.selectedId === null) return;
      if (t.selectedKind === "attr") {
        const valEl = document.getElementById("insAttrVal");
        if (valEl) { valEl.focus(); valEl.select(); }
        return;
      }
      const l = (t.layers || []).find((x) => x.id === t.selectedId);
      if (l && l.type === "text") focusTextEditor(true);
    });
    global.addEventListener("keydown", onKeyDown);
  }

  // --- Boot ---

  function init() {
    state.customTemplates = loadCustomTemplates();
    if (!loadWorkspace()) {
      state.projects = buildStarterWorkspaceProjects(createPresetToken);
      state.activeProjectId = state.projects[0]?.id || "";
      state.activeTokenIdx = 0;
      syncActiveProjectRefs();
    }
    bindEvents();
    renderBuiltinSilhouettes();
    updateWikiOfflineBanner("");
    renderWikimediaSearchResults();
    pushHistory();
    applyCanvasZoom(false);
    syncAllUI(true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
