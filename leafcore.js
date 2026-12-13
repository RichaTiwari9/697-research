/* LeafCore: measures leaf area in a photo of leaves on white paper with an
 * orange coin envelope as the size reference. Pure JS, no DOM, so the same
 * code runs in the browser app and in Node tests.
 *
 * Method (mirrors the lab's manual routine from the demo):
 *   1. find the orange envelope, fit a rotated rectangle, long edge = known cm -> scale
 *   2. find the white paper and keep only what lies on it (the automatic "crop")
 *   3. 8-bit grayscale (R+G+B)/3 + automatic IsoData threshold
 *   4. connected pieces >= min size (default 0.01 cm^2); leaf area = sum of pieces
 */
(function (root) {
  'use strict';

  const DEFAULTS = {
    refLengthCm: 8.9,        // long edge of the envelope
    refAspect: 0.64,         // short/long of a #1 coin envelope (5.7 x 8.9 cm); used only for a warning
    minAreaCm2: 0.01,        // same size cut-off as the manual method
    thresholdOffset: 0,      // + includes more (lighter) pixels as leaf, - fewer
    mode: 'gray',            // 'gray' = matches the manual method; 'color' = greenness, for photos with shadows
    roi: null,               // optional manual crop {x,y,w,h} in image pixels
    pxPerCm: null,           // optional manual scale
    edgeMarginFrac: 0.012,   // shrink the paper region a little to avoid its dark edge
  };

  // ---------- small helpers ----------
  function rgb2hsv(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
      if (h < 0) h += 360;
    }
    return [h, max === 0 ? 0 : d / max, max / 255];
  }

  // Connected components (two-pass, union-find). conn: 4 or 8. Returns {labels, count, sizes}
  function label(mask, w, h, conn) {
    const labels = new Int32Array(w * h);
    const parent = [0];
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const union = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) parent[b] = a; else parent[a] = b; } };
    let next = 1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        const nb = [];
        if (x > 0 && labels[i - 1]) nb.push(labels[i - 1]);
        if (y > 0) {
          if (labels[i - w]) nb.push(labels[i - w]);
          if (conn === 8) {
            if (x > 0 && labels[i - w - 1]) nb.push(labels[i - w - 1]);
            if (x < w - 1 && labels[i - w + 1]) nb.push(labels[i - w + 1]);
          }
        }
        if (nb.length === 0) { labels[i] = next; parent.push(next); next++; }
        else {
          let m = nb[0];
          for (const n of nb) if (n < m) m = n;
          labels[i] = m;
          for (const n of nb) union(m, n);
        }
      }
    }
    const remap = new Int32Array(next);
    let count = 0;
    for (let l = 1; l < next; l++) { const r = find(l); if (!remap[r]) remap[r] = ++count; remap[l] = remap[r]; }
    const sizes = new Int32Array(count + 1);
    for (let i = 0; i < labels.length; i++) if (labels[i]) { labels[i] = remap[labels[i]]; sizes[labels[i]]++; }
    return { labels, count, sizes };
  }

  function largest(mask, w, h, conn) {
    const { labels, count, sizes } = label(mask, w, h, conn);
    if (!count) return null;
    let best = 1;
    for (let l = 2; l <= count; l++) if (sizes[l] > sizes[best]) best = l;
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = labels[i] === best ? 1 : 0;
    return { mask: out, size: sizes[best] };
  }

  // convex hull of a mask using the leftmost and rightmost pixel of each row
  function hullOf(mask, w, h) {
    const pts = [];
    for (let y = 0; y < h; y++) {
      let l = -1, r = -1;
      for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (l < 0) l = x; r = x; }
      if (l >= 0) { pts.push([l, y], [r + 1, y], [l, y + 1], [r + 1, y + 1]); }
    }
    if (pts.length < 3) return pts;
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }

  // minimum-area rotated rectangle of a convex polygon (rotating calipers over edges)
  function minAreaRect(hull) {
    let best = null;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const p of hull) {
        const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux;
        if (u < minU) minU = u; if (u > maxU) maxU = u; if (v < minV) minV = v; if (v > maxV) maxV = v;
      }
      const area = (maxU - minU) * (maxV - minV);
      if (!best || area < best.area) {
        const corner = (u, v) => [u * ux - v * uy, u * uy + v * ux];
        best = { area, w: maxU - minU, h: maxV - minV,
          corners: [corner(minU, minV), corner(maxU, minV), corner(maxU, maxV), corner(minU, maxV)] };
      }
    }
    return best;
  }

  function fillPolygon(poly, w, h) {
    const out = new Uint8Array(w * h);
    if (poly.length < 3) return out;
    for (let y = 0; y < h; y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, Math.ceil(xs[k] - 0.5)), x1 = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = x0; x <= x1; x++) out[y * w + x] = 1;
      }
    }
    return out;
  }

  // shrink or grow a polygon about its centroid by d pixels (approximate, fine for convex shapes)
  function offsetPolygon(poly, d) {
    let cx = 0, cy = 0;
    for (const p of poly) { cx += p[0]; cy += p[1]; }
    cx /= poly.length; cy /= poly.length;
    return poly.map(([x, y]) => { const r = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / r * d, y + (y - cy) / r * d]; });
  }

  // automatic threshold: IsoData (iterative intermeans)
  function isoData(hist) {
    let lo = 0, hi = 255;
    while (lo < 255 && !hist[lo]) lo++;
    while (hi > 0 && !hist[hi]) hi--;
    if (lo >= hi) return lo;
    let t = Math.round((lo + hi) / 2), prev = -1, guard = 0;
    while (t !== prev && guard++ < 256) {
      prev = t;
      let s1 = 0, n1 = 0, s2 = 0, n2 = 0;
      for (let i = lo; i <= hi; i++) { if (i <= t) { s1 += i * hist[i]; n1 += hist[i]; } else { s2 += i * hist[i]; n2 += hist[i]; } }
      if (!n1 || !n2) break;
      t = Math.round((s1 / n1 + s2 / n2) / 2);
    }
    return t;
  }

  function otsu(hist) {
    let total = 0, sum = 0;
    for (let i = 0; i < 256; i++) { total += hist[i]; sum += i * hist[i]; }
    let sumB = 0, wB = 0, best = 0, t = 0;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; t = i; }
    }
    return t;
  }

  // ---------- main ----------
  function analyze(img, userOpts) {
    const o = Object.assign({}, DEFAULTS, userOpts || {});
    const { width: w, height: h, data } = img;
    const N = w * h, flags = [];
    const H = new Float32Array(N), S = new Float32Array(N), V = new Float32Array(N);
    const gray = new Uint8Array(N), green = new Uint8Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const r = data[j], g = data[j + 1], b = data[j + 2];
      const [hh, ss, vv] = rgb2hsv(r, g, b);
      H[i] = hh; S[i] = ss; V[i] = vv;
      gray[i] = Math.round((r + g + b) / 3);
      // excess green, rescaled to 0..255 and inverted so leaves are dark like in gray mode
      const exg = 2 * g - r - b; // -510..510
      green[i] = 255 - Math.max(0, Math.min(255, Math.round(exg * 1.5 + 64)));
    }

    // 1. envelope -> scale
    const orange = new Uint8Array(N);
    for (let i = 0; i < N; i++) orange[i] = (H[i] >= 12 && H[i] <= 48 && S[i] > 0.35 && V[i] > 0.35) ? 1 : 0;
    const env = largest(orange, w, h, 4);
    let envelope = null, pxPerCm = o.pxPerCm;
    if (env && env.size > N * 0.003) {
      const hull = hullOf(env.mask, w, h);
      const rect = minAreaRect(hull);
      const L = Math.max(rect.w, rect.h), Sh = Math.min(rect.w, rect.h);
      envelope = { hull, corners: rect.corners, longPx: L, shortPx: Sh, aspect: Sh / L };
      if (!pxPerCm) pxPerCm = L / o.refLengthCm;
      if (o.refAspect && Math.abs(envelope.aspect - o.refAspect) > 0.08)
        flags.push(`Envelope shape looks off (short/long ${envelope.aspect.toFixed(2)}, expected about ${o.refAspect}); check the scale`);
    } else if (!pxPerCm) {
      flags.push('No orange envelope found; set the scale by hand');
    }

    // 2. region of interest: manual crop, or the white paper
    let roi, roiPoly;
    if (o.roi) {
      const r = o.roi;
      roiPoly = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      roi = fillPolygon(roiPoly, w, h);
    } else {
      const paper = new Uint8Array(N);
      for (let i = 0; i < N; i++) paper[i] = (V[i] > 0.5 && S[i] < 0.3 && !orange[i]) ? 1 : 0;
      const p = largest(paper, w, h, 4);
      if (p && p.size > N * 0.1) {
        roiPoly = offsetPolygon(hullOf(p.mask, w, h), -o.edgeMarginFrac * Math.min(w, h));
        roi = fillPolygon(roiPoly, w, h);
      } else {
        flags.push('Could not find the white paper; using the whole photo (crop by hand if needed)');
        roiPoly = [[0, 0], [w, 0], [w, h], [0, h]];
        roi = new Uint8Array(N).fill(1);
      }
    }
    if (envelope) {
      const envMask = fillPolygon(offsetPolygon(envelope.corners, 0.01 * Math.min(w, h) + 3), w, h);
      for (let i = 0; i < N; i++) if (envMask[i]) roi[i] = 0;
    }

    // 3. threshold inside the region
    const src = o.mode === 'color' ? green : gray;
    const hist = new Array(256).fill(0);
    for (let i = 0; i < N; i++) if (roi[i]) hist[src[i]]++;
    const auto = o.mode === 'color' ? otsu(hist) : isoData(hist);
    const t = Math.max(0, Math.min(255, auto + o.thresholdOffset));
    const leaf = new Uint8Array(N);
    for (let i = 0; i < N; i++) leaf[i] = roi[i] && src[i] <= t ? 1 : 0;

    // 4. pieces
    const { labels, count, sizes } = label(leaf, w, h, 8);
    const minPx = pxPerCm ? o.minAreaCm2 * pxPerCm * pxPerCm : 1;
    const keep = new Int32Array(count + 1);
    const pieces = [];
    for (let l = 1; l <= count; l++) if (sizes[l] >= minPx) { pieces.push({ id: pieces.length + 1, px: sizes[l] }); keep[l] = pieces.length; }
    const out = new Int32Array(N);
    let touches = false;
    for (let i = 0; i < N; i++) {
      const k = keep[labels[i]];
      if (!k) continue;
      out[i] = k;
      const x = i % w, y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !roi[i - 1] || !roi[i + 1] || !roi[i - w] || !roi[i + w]) touches = true;
    }
    for (const p of pieces) p.areaCm2 = pxPerCm ? p.px / (pxPerCm * pxPerCm) : null;
    pieces.sort((a, b) => b.px - a.px);
    const totalCm2 = pxPerCm ? pieces.reduce((s, p) => s + p.areaCm2, 0) : null;

    if (!pieces.length) flags.push('No leaf found');
    if (pieces.length > 6) flags.push(`${pieces.length} pieces found; check for specks or shadows`);
    if (touches) flags.push('A leaf piece touches the edge of the paper region; check the crop');
    const leafFrac = pieces.reduce((s, p) => s + p.px, 0) / Math.max(1, hist.reduce((a, b) => a + b, 0));
    if (leafFrac > 0.5) flags.push('More than half the paper counted as leaf; the threshold is probably wrong');

    return { width: w, height: h, pxPerCm, threshold: t, autoThreshold: auto, mode: o.mode,
      pieces, nPieces: pieces.length, totalCm2, envelope, roiPoly, labels: out, flags };
  }

  const api = { analyze, DEFAULTS, _internal: { isoData, otsu, minAreaRect, hullOf, label } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LeafCore = api;
})(typeof self !== 'undefined' ? self : this);
