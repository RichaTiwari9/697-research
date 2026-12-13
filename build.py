"""Builds the single-file app (index.html) from src/.
Run from the repository root:  python3 build.py
It inserts src/leafcore.js and the sample photo (src/sample.jpg) into src/app.template.html."""
import base64, pathlib
root = pathlib.Path(__file__).parent
t = (root / 'src/app.template.html').read_text()
core = (root / 'src/leafcore.js').read_text()
sample = base64.b64encode((root / 'src/sample.jpg').read_bytes()).decode()
(root / 'index.html').write_text(t.replace('/*LEAFCORE*/', core).replace('/*SAMPLE*/', sample))
print('wrote index.html')
