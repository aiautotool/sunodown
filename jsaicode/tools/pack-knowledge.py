"""Package inspectable JSON knowledge as a classic script for file://."""
from pathlib import Path
import hashlib
import json

root = Path(__file__).resolve().parents[1]
knowledge = root / "knowledge"
entries = []
aliases = {}
chat = {}
primary = None
files = []
inputs = sorted((root / "training").glob("[0-9]*.json"))
inputs += sorted(knowledge.glob("*/*.json"))
for source in inputs:
    raw = source.read_bytes()
    data = json.loads(raw)
    group = data.get("entries", data.get("examples", []))
    if "testDesign" in data and "agents" in data:
        primary = data
        group = []
    aliases.update(data.get("aliases", {}))
    chat.update(data.get("chat", {}))
    for i, item in enumerate(group, 1):
        entries.append({
            "id": f"{source.stem}-{i}",
            "source": str(source.relative_to(root)),
            "reviewStatus": "reference",
            "version": 1,
            **item,
        })
    files.append({
        "file": str(source.relative_to(root)),
        "entries": len(group),
        "sha256": hashlib.sha256(raw).hexdigest(),
    })

(knowledge / "manifest.json").write_text(
    json.dumps({"schemaVersion": 1, "version": 1, "shards": files}, indent=2) + "\n"
)
(knowledge / "default.js").write_text(
    "globalThis.QA5_DEFAULT = " +
    json.dumps({"entries": entries, "fieldAliases": aliases, "chat": chat, "primaryPack": primary}, ensure_ascii=False, separators=(",", ":")) + ";\n"
)
