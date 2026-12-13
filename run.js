const fs = require('fs');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const LeafCore = require('../src/leafcore.js');

function load(p) {
  const buf = fs.readFileSync(p);
  if (p.endsWith('.png')) { const im = PNG.sync.read(buf); return { width: im.width, height: im.height, data: im.data }; }
  const im = jpeg.decode(buf, { useTArray: true }); return im;
}

const files = process.argv.slice(2);
for (const f of files) {
  const img = load(f);
  const t0 = Date.now();
  const r = LeafCore.analyze(img, {});
  const ms = Date.now() - t0;
  console.log(f.split('/').pop(), `${img.width}x${img.height}`, `${ms}ms`,
    'px/cm', r.pxPerCm && r.pxPerCm.toFixed(2), 'aspect', r.envelope && r.envelope.aspect.toFixed(3),
    'thr', r.threshold, 'pieces', r.pieces.map(p => p.areaCm2.toFixed(3)).join('+'), 'total', r.totalCm2 && r.totalCm2.toFixed(3), r.flags);
  // overlay
  const out = new PNG({ width: img.width, height: img.height });
  for (let i = 0; i < img.width * img.height; i++) {
    let R = img.data[i * 4], G = img.data[i * 4 + 1], B = img.data[i * 4 + 2];
    if (r.labels[i]) { R = 255; G = 0; B = 200; }
    out.data.set([R, G, B, 255], i * 4);
  }
  fs.writeFileSync(f.replace(/\.(png|jpg)$/, '') + '_overlay.png', PNG.sync.write(out));
}
