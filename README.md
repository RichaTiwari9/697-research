# Leaf area

A web app that measures leaf area from a photo. Lay the leaves flat on white paper next to the orange coin envelope, take a photo, and the app gives the total leaf area in cm².

**Live app:** https://leaf-area-app.netlify.app

It runs in any browser on a laptop or phone. Nothing needs installing, and photos are processed on the device, so they are never uploaded.

## How it measures

The app automates the lab's manual leaf-area workflow:

1. **Scale.** It finds the orange envelope, fits a rotated rectangle around it, and uses the long edge (8.9 cm) to get pixels per cm. If the envelope's short-to-long ratio is far from 0.64, the photo is flagged.
2. **Crop.** It finds the white paper and only searches inside it. The envelope is masked out so its handwriting is never counted.
3. **Threshold.** It converts the photo to 8-bit grayscale ((R+G+B)/3) and picks a threshold automatically with the IsoData method. A slider can shift the threshold. A *greenness* mode (Excess Green, 2G − R − B, with Otsu's threshold) is available for photos with strong shadows.
4. **Measure.** It finds the connected leaf pieces, drops anything smaller than 0.01 cm², and adds the rest into one total per photo. A torn leaf is still one sample.

Each result has a pink outline overlay and automatic warning flags. These cover a missing envelope, an odd envelope shape, a leaf touching the paper edge, too many pieces, or more than half the paper counted as leaf. For any photo you can adjust the threshold, draw a crop, set the scale by hand, then approve it and export a CSV.

## Using the app

- **Take photo** opens the camera on a phone or the webcam on a laptop. **Add photos** (or drag and drop) measures many photos at once.
- Click a photo in the list to review it. The **+ / − / Fit whole photo** buttons (or Ctrl + scroll) zoom the view.
- Enter the sample, species and plot, press **Approve**, then **Download CSV** or **Copy CSV**.
- **Settings** sets the envelope length, the expected envelope shape, the smallest piece size and the working resolution.

CSV columns: `file, sample, species, plot, n_pieces, total_area_cm2, piece_areas_cm2, px_per_cm, scale_source, threshold, auto_threshold, mode, envelope_short_long, manual_crop, status, flags, original_w, original_h, working_w, working_h`.

## Results so far

Tested on a few photos from the lab's demo, the app's totals closely matched the hand measurements. Each photo takes a second or two to measure. On synthetic images with a known leaf area (envelope rotated 0° to 35°, with and without a shadow), the error was under 1%.

## Repository layout

| Path | What it is |
| --- | --- |
| `index.html` | The complete app as one file. This is what is deployed. |
| `src/leafcore.js` | The measuring code: plain JavaScript with no libraries and no browser APIs, so it also runs in Node. |
| `src/app.template.html` | The page: layout, review tools, camera, zoom and CSV export. |
| `src/sample.jpg` | The sample photo shown when the app opens. |
| `build.py` | Rebuilds `index.html` from `src/`. |
| `tests/` | Node scripts that run `leafcore.js` on photos (`run.js`) and on synthetic images of known area (`synth.js`). |

## Building and testing

```bash
python3 build.py                 # rebuild index.html after editing src/
cd tests && npm install
node synth.js                    # accuracy on synthetic leaves of known area
node run.js photo1.jpg photo2.png   # measure photos; writes *_overlay.png next to each
```

To deploy, upload `index.html` to any static host (Netlify, GitHub Pages and so on). The webcam needs the page served over https.

## Next steps

- Validate on a larger set of full-resolution photos from different years and sites.
- Read the site and date automatically from the Drive folder names (`<year>/<Month Day> <Site>`).
- Analyse leaf area by species, site and year.
