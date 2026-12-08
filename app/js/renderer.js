/**
 * Crisp Sharp-Edged Canvas 2D Renderer for Token Studio
 * - Always renders clean sharp 90-degree edges (no rounded corners)
 * - Supports Solid Color, Transparent, and Custom Background Image (cover / contain)
 * - Supports Text (with optional crisp rectangular label background) and Image / Silhouette / Wikimedia layers
 * - Direct Move, Rotate (top handle), and Scale (4 corner handles) gizmos
 */
(function (global) {
  "use strict";

  const BG_SWATCHES = [
    { name: "UK Blue", color: "#D2F4F3" },
    { name: "OpFor Red", color: "#F7D1DC" },
    { name: "Army Olive", color: "#DCE6D5" },
    { name: "Sand", color: "#F3E8D2" },
    { name: "White", color: "#FFFFFF" },
    { name: "Slate Dark", color: "#1E293B" },
  ];

  function getViewScale(token) {
    const maxDim = Math.max(token.width || 256, token.height || 256);
    if (maxDim <= 160) return 3;
    if (maxDim <= 320) return 2;
    if (maxDim <= 600) return 1.25;
    return 1;
  }

  function getLayerBounds(ctx, layer) {
    if (layer.type === "text") {
      ctx.save();
      ctx.font = `${layer.fontWeight || "700"} ${layer.fontSize || 22}px ${layer.fontFamily || "Arial, Helvetica, sans-serif"}`;
      const lines = String(layer.text || " ").split("\n");
      let maxW = 18;
      for (const line of lines) {
        maxW = Math.max(maxW, ctx.measureText(line || " ").width);
      }
      ctx.restore();
      const lineH = (layer.fontSize || 22) * 1.22;
      const padX = layer.boxBgEnabled ? 14 : 10;
      const padY = layer.boxBgEnabled ? 10 : 6;
      return { w: maxW + padX, h: Math.max(lineH, lines.length * lineH) + padY };
    }
    if (layer.type === "image") {
      const scale = (layer.scale || 100) / 100;
      const natW = layer.natW || 120;
      const natH = layer.natH || 80;
      return { w: Math.max(2, natW * scale), h: Math.max(2, natH * scale) };
    }
    if (layer.type === "rect" || layer.type === "circle") {
      return {
        w: Math.max(8, layer.w || 60),
        h: Math.max(8, layer.h || 60),
      };
    }
    return { w: 40, h: 40 };
  }

  function getAttrVisualBox(ctx, attr, tokenW, tokenH) {
    ctx.save();
    const pxSize = Math.max(10, Math.round((attr.fontSize || 20) * 0.75));
    ctx.font = `700 ${pxSize}px Arial, Helvetica, sans-serif`;
    const fallback = attr.key === "text" ? "(text)" : `/${attr.key}`;
    const label = attr.value !== "" && attr.value !== undefined ? String(attr.value) : fallback;
    const textW = ctx.measureText(label).width;
    ctx.restore();

    const w = Math.max(26, textW + 12);
    const h = pxSize + 10;
    const px = (attr.nx ?? 0.5) * (tokenW || 256);
    const py = (attr.ny ?? 0.5) * (tokenH || 256);

    const lx = attr.hAlign === 2 ? textW / 2 : attr.hAlign === 4 ? -textW / 2 : 0;
    const ly = attr.vAlign === 8 ? pxSize / 2 : attr.vAlign === 16 ? -pxSize / 2 : 0;
    const rad = ((attr.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    return {
      x: px + lx * cos - ly * sin,
      y: py + lx * sin + ly * cos,
      w,
      h,
      rot: attr.rotation || 0,
      label,
      pxSize,
    };
  }

  function getHandlePositions(cx, cy, w, h, rotDeg, displayScale, tokenW, tokenH) {
    const hw = w / 2;
    const hh = h / 2;
    const ds = Math.max(0.25, displayScale || 1);
    const stem = 20 / ds;
    const rad = ((rotDeg || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toWorld = (lx, ly) => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });
    const topRot = toWorld(0, -hh - stem);
    const tw = tokenW || 9999;
    const th = tokenH || 9999;
    const pad = 10 / ds;
    const flipRotStem = topRot.x < pad || topRot.x > tw - pad || topRot.y < pad || topRot.y > th - pad;
    return {
      tl: toWorld(-hw, -hh),
      tr: toWorld(hw, -hh),
      br: toWorld(hw, hh),
      bl: toWorld(-hw, hh),
      rot: flipRotStem ? toWorld(0, hh + stem) : topRot,
      flipRotStem,
    };
  }

  function hitTestBox(px, py, cx, cy, w, h, rotDeg) {
    const rad = -((rotDeg || 0) * Math.PI) / 180;
    const dx = px - cx;
    const dy = py - cy;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    return Math.abs(lx) <= w / 2 + 5 && Math.abs(ly) <= h / 2 + 5;
  }

  const tintCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;

  function drawImageWithOptionalTint(ctx, img, w, h, tintEnabled, tintColor) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (!tintEnabled || !tintCanvas) {
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      return;
    }
    let txScale = 2;
    if (typeof ctx.getTransform === "function") {
      const m = ctx.getTransform();
      txScale = Math.max(2, Math.ceil(Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d))));
    }
    const rawW = Math.max(1, Math.round(w * txScale));
    const rawH = Math.max(1, Math.round(h * txScale));
    const k = Math.min(1, 2048 / Math.max(rawW, rawH));
    const cw = Math.max(1, Math.round(rawW * k));
    const ch = Math.max(1, Math.round(rawH * k));
    if (tintCanvas.width !== cw) tintCanvas.width = cw;
    if (tintCanvas.height !== ch) tintCanvas.height = ch;
    const tctx = tintCanvas.getContext("2d");
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = "high";
    tctx.clearRect(0, 0, cw, ch);
    tctx.globalCompositeOperation = "source-over";
    tctx.drawImage(img, 0, 0, cw, ch);
    tctx.globalCompositeOperation = "source-in";
    tctx.fillStyle = tintColor || "#111111";
    tctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(tintCanvas, -w / 2, -h / 2, w, h);
  }

  function drawBackgroundImage(ctx, img, W, H, fit) {
    const iw = img.naturalWidth || W;
    const ih = img.naturalHeight || H;
    const scale = fit === "contain" ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  function drawTokenScene(token, ctx, imgCache) {
    const W = token.width || 256;
    const H = token.height || 256;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // 1. Background (Solid color, Transparent, and/or Background Image)
    if (!token.bgTransparent) {
      ctx.fillStyle = token.bgColor || "#D2F4F3";
      ctx.fillRect(0, 0, W, H);
    }

    if (token.bgImage) {
      const bgImg = imgCache.get(token.bgImage);
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.clip();
        drawBackgroundImage(ctx, bgImg, W, H, token.bgImageFit || "cover");
        ctx.restore();
      }
    }

    // 2. Layers (clipped to crisp square bounds)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    for (const layer of token.layers || []) {
      if (!layer.visible) continue;
      ctx.save();
      ctx.globalAlpha = (layer.opacity ?? 100) / 100;
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);

      if (layer.type === "image") {
        const img = imgCache.get(layer.src);
        const bounds = getLayerBounds(ctx, layer);
        if (layer.flipX) ctx.scale(-1, 1);
        if (img && img.complete && img.naturalWidth > 0) {
          drawImageWithOptionalTint(ctx, img, bounds.w, bounds.h, !!layer.tintEnabled, layer.tintColor);
        }
      } else if (layer.type === "text") {
        const bounds = getLayerBounds(ctx, layer);
        if (layer.boxBgEnabled) {
          ctx.fillStyle = layer.boxBgColor || "#FFFFFF";
          ctx.fillRect(-bounds.w / 2, -bounds.h / 2, bounds.w, bounds.h);
          ctx.strokeStyle = layer.color || "#111111";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-bounds.w / 2, -bounds.h / 2, bounds.w, bounds.h);
        }

        ctx.font = `${layer.fontWeight || "700"} ${layer.fontSize || 22}px ${layer.fontFamily || "Arial, Helvetica, sans-serif"}`;
        ctx.textAlign = layer.align || "center";
        ctx.textBaseline = "middle";
        const lines = String(layer.text || "").split("\n");
        const lineH = (layer.fontSize || 22) * 1.22;
        const startY = -((lines.length - 1) * lineH) / 2;
        let xOff = 0;
        if (layer.align === "left") xOff = -bounds.w / 2 + 6;
        else if (layer.align === "right") xOff = bounds.w / 2 - 6;

        ctx.fillStyle = layer.color || "#111111";
        lines.forEach((line, i) => ctx.fillText(line, xOff, startY + i * lineH));
      } else if (layer.type === "rect") {
        const w = Math.max(4, layer.w || 60);
        const h = Math.max(4, layer.h || 60);
        if (layer.fillEnabled !== false) {
          ctx.fillStyle = layer.fillColor || "#ffffff";
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        if (layer.strokeEnabled && (layer.strokeWidth || 0) > 0) {
          ctx.strokeStyle = layer.strokeColor || "#ffffff";
          ctx.lineWidth = layer.strokeWidth;
          ctx.strokeRect(-w / 2, -h / 2, w, h);
        }
      } else if (layer.type === "circle") {
        const rx = Math.max(2, (layer.w || 60) / 2);
        const ry = Math.max(2, (layer.h || 60) / 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        if (layer.fillEnabled !== false) {
          ctx.fillStyle = layer.fillColor || "#ffffff";
          ctx.fill();
        }
        if (layer.strokeEnabled && (layer.strokeWidth || 0) > 0) {
          ctx.strokeStyle = layer.strokeColor || "#ffffff";
          ctx.lineWidth = layer.strokeWidth;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    ctx.restore();

    // 3. Sharp Outer Border
    if (token.showBorder && (token.borderWidth || 0) > 0) {
      const bw = token.borderWidth;
      ctx.strokeStyle = token.borderColor || "#111111";
      ctx.lineWidth = bw;
      ctx.strokeRect(bw / 2, bw / 2, W - bw, H - bw);
    }

    ctx.restore();
  }

  function renderEditorCanvas(canvas, token, imgCache, snapGridSize, showLiveAttrs, displayScale, centerGuides) {
    const ctx = canvas.getContext("2d");
    const baseVs = getViewScale(token);
    const ds = Math.max(0.25, displayScale || baseVs);
    const dpr = Math.min(3, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const maxScale = 2048 / Math.max(64, token.width || 256, token.height || 256);
    const vs = Math.max(1, Math.min(maxScale, Math.max(baseVs, ds * dpr)));
    const cw = Math.round(token.width * vs);
    const ch = Math.round(token.height * vs);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(vs, vs);
    drawTokenScene(token, ctx, imgCache);

    // Live _display attribute previews (never baked into PNG exports)
    if (showLiveAttrs !== false && Array.isArray(token.attributes)) {
      for (const attr of token.attributes) {
        if (!attr.display) continue;
        const vbox = getAttrVisualBox(ctx, attr, token.width, token.height);
        const px = (attr.nx ?? 0.5) * token.width;
        const py = (attr.ny ?? 0.5) * token.height;
        const isSelectedAttr = token.selectedKind === "attr" && token.selectedId === attr.id;

        if (!isSelectedAttr) {
          ctx.save();
          ctx.translate(vbox.x, vbox.y);
          ctx.rotate((vbox.rot * Math.PI) / 180);
          ctx.strokeStyle = "rgba(16, 185, 129, 0.38)";
          ctx.lineWidth = 1 / ds;
          ctx.setLineDash([3 / ds, 3 / ds]);
          ctx.strokeRect(-vbox.w / 2, -vbox.h / 2, vbox.w, vbox.h);
          ctx.restore();
        }

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate((vbox.rot * Math.PI) / 180);
        ctx.fillStyle = attr.color || "#000000";
        ctx.globalAlpha = 0.88;
        ctx.font = `700 ${vbox.pxSize}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = attr.hAlign === 2 ? "left" : attr.hAlign === 4 ? "right" : "center";
        ctx.textBaseline = attr.vAlign === 8 ? "top" : attr.vAlign === 16 ? "bottom" : "middle";
        ctx.fillText(vbox.label, 0, 0);
        ctx.restore();
      }
    }

    // Subtle visual snap grid shown only while Shift-dragging
    if (snapGridSize && snapGridSize > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.lineWidth = 1 / ds;
      for (let gx = snapGridSize; gx < token.width; gx += snapGridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, token.height);
        ctx.stroke();
      }
      for (let gy = snapGridSize; gy < token.height; gy += snapGridSize) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(token.width, gy);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.beginPath();
      ctx.moveTo(token.width / 2, 0);
      ctx.lineTo(token.width / 2, token.height);
      ctx.moveTo(0, token.height / 2);
      ctx.lineTo(token.width, token.height / 2);
      ctx.stroke();
      ctx.restore();
    } else if (centerGuides && (centerGuides.x || centerGuides.y)) {
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
      ctx.lineWidth = 1 / ds;
      ctx.setLineDash([4 / ds, 3 / ds]);
      if (centerGuides.x) {
        ctx.beginPath();
        ctx.moveTo(token.width / 2, 0);
        ctx.lineTo(token.width / 2, token.height);
        ctx.stroke();
      }
      if (centerGuides.y) {
        ctx.beginPath();
        ctx.moveTo(0, token.height / 2);
        ctx.lineTo(token.width, token.height / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    let selBox = null;
    let isLiveAttr = false;
    if (token.selectedKind === "attr" && token.selectedId !== null && showLiveAttrs !== false) {
      const a = (token.attributes || []).find((x) => x.id === token.selectedId);
      if (a && a.display) {
        const vb = getAttrVisualBox(ctx, a, token.width, token.height);
        selBox = { x: vb.x, y: vb.y, w: vb.w, h: vb.h, rot: vb.rot };
        isLiveAttr = true;
      }
    } else if (token.selectedKind !== "attr" && token.selectedId !== null && token.selectedId !== undefined) {
      const sel = (token.layers || []).find((l) => l.id === token.selectedId);
      if (sel && sel.visible) {
        const b = getLayerBounds(ctx, sel);
        selBox = { x: sel.x, y: sel.y, w: b.w, h: b.h, rot: sel.rotation || 0 };
      }
    }

    if (selBox) {
      const hw = selBox.w / 2;
      const hh = selBox.h / 2;
      const strokeCol = isLiveAttr ? "#10b981" : "#0284c7";
      const fillCol = isLiveAttr ? "#34d399" : "#38bdf8";
      const handles = getHandlePositions(selBox.x, selBox.y, selBox.w, selBox.h, selBox.rot, ds, token.width, token.height);
      const stem = 20 / ds;
      const stemDir = handles.flipRotStem ? 1 : -1;
      const edgeY = stemDir * hh;
      const rotY = stemDir * (hh + stem);

      ctx.save();
      ctx.translate(selBox.x, selBox.y);
      ctx.rotate((selBox.rot * Math.PI) / 180);

      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.5 / ds;
      ctx.setLineDash([4 / ds, 3 / ds]);
      ctx.strokeRect(-hw, -hh, selBox.w, selBox.h);
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(0, edgeY);
      ctx.lineTo(0, rotY);
      ctx.stroke();

      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.arc(0, rotY, 4.8 / ds, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.1 / ds;
      ctx.stroke();

      const s = 4.2 / ds;
      for (const [cx, cy] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1.2 / ds;
        ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
        ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function renderTokenToPngBlob(token, imgCache) {
    return new Promise((resolve) => {
      const off = document.createElement("canvas");
      off.width = token.width;
      off.height = token.height;
      const octx = off.getContext("2d");
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      drawTokenScene(token, octx, imgCache);
      if (!off.toBlob) {
        resolve(null);
        return;
      }
      off.toBlob((blob) => resolve(blob || null), "image/png");
    });
  }

  function renderTokenSheetToPngBlob(tokens, imgCache, options) {
    return new Promise((resolve) => {
      if (!Array.isArray(tokens) || tokens.length === 0) {
        resolve(null);
        return;
      }
      const opts = options || {};
      const pad = opts.padding ?? 16;
      const cols = Math.min(tokens.length, opts.cols || Math.ceil(Math.sqrt(tokens.length)));
      const rows = Math.ceil(tokens.length / cols);
      const cellW = Math.max(...tokens.map((t) => t.width || 256));
      const cellH = Math.max(...tokens.map((t) => t.height || 256));
      const off = document.createElement("canvas");
      off.width = cols * cellW + (cols + 1) * pad;
      off.height = rows * cellH + (rows + 1) * pad;
      const octx = off.getContext("2d");
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      tokens.forEach((t, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const tw = t.width || 256;
        const th = t.height || 256;
        const ox = pad + c * (cellW + pad) + Math.round((cellW - tw) / 2);
        const oy = pad + r * (cellH + pad) + Math.round((cellH - th) / 2);
        octx.save();
        octx.translate(ox, oy);
        drawTokenScene(t, octx, imgCache);
        octx.restore();
      });
      if (!off.toBlob) {
        resolve(null);
        return;
      }
      off.toBlob((blob) => resolve(blob || null), "image/png");
    });
  }

  function renderTokenThumbnailDataUrl(token, imgCache, maxSize) {
    const limit = maxSize || 296;
    const scale = Math.min(limit / (token.width || 256), limit / (token.height || 256));
    const off = document.createElement("canvas");
    off.width = Math.max(16, Math.round(token.width * scale));
    off.height = Math.max(16, Math.round(token.height * scale));
    const ctx = off.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(scale, scale);
    drawTokenScene(token, ctx, imgCache);
    return off.toDataURL("image/png");
  }

  global.TokenStudio = global.TokenStudio || {};
  global.TokenStudio.Renderer = {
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
  };
})(window);
