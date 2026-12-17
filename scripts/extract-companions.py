"""Extract the supplied 2D animation engine; do not run the platform converter."""
from pathlib import Path

root = Path(__file__).resolve().parent.parent
source = (root / '學習夥伴素材庫.html').read_text(encoding='utf-8')
start = source.index('const Companions = (() => {')
end = source.index('window.Companions = Companions;', start)
engine = source[start:end]
engine = engine.replace('window.Companions && Companions.reduce != null', 'Companions.reduce != null')
(root / 'src' / 'companions.js').write_text(
    '// Extracted from 學習夥伴素材庫.html. Regenerate with scripts/extract-companions.py.\n'
    + engine + '\nexport default Companions;\n', encoding='utf-8')
