#!/usr/bin/env python3
"""Compares the counted work with the committed results.

check            compare with .performance/results.json, exit 1 on any difference
update           rewrite the committed results after an intended change
evidence DIR     write one Performance Evidence document per result row

The counts come from scripts/collect-work-evidence.sh, so every count was checked against its
oracle first. None of them is a time.
"""

import difflib
import hashlib
import json
import platform
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / ".performance" / "results.json"
# The answer a workload has to produce. Everything else it counts is the price of that answer.
USEFUL = {"candidate-pairs", "follow-lookups", "body-updates"}
BROAD_PHASE_SOURCE = [ROOT / "src/workloads.rs", ROOT / "src/lib.rs"]
NAVIGATION_SOURCE = [ROOT / "zombie-arena-3d-wasm/src/work_complexity.rs"]


def run(*command: str) -> str:
    return subprocess.run(command, cwd=ROOT, check=True, text=True, stdout=subprocess.PIPE).stdout


def sha256(content: bytes) -> str:
    return f"sha256:{hashlib.sha256(content).hexdigest()}"


def write_evidence(operations: list, directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    toolchain = run("rustc", "--version").strip()
    source = {
        "repository": "https://github.com/moritzbrantner/collision-lab",
        "revision": run("git", "rev-parse", "HEAD").strip(),
        "dirty": bool(run("git", "status", "--porcelain").strip()),
    }
    environment = {
        "fingerprint": sha256(f"{platform.system()} {platform.machine()} {toolchain}".encode()),
        "collector": {"name": "collision-lab-performance", "version": "1.0.0"},
    }
    for operation in operations:
        navigation = operation["id"].startswith("shared-flow-field")
        content = b"".join(
            path.read_bytes() for path in (NAVIGATION_SOURCE if navigation else BROAD_PHASE_SOURCE)
        )
        for sample in operation["samples"]:
            ((_, size),) = sample["dimensions"].items()
            scenario = f"{operation['id']}/{size}"
            work = {"useful_work": [], "induced_work": []}
            for name, value in sample["metrics"].items():
                work["useful_work" if name in USEFUL else "induced_work"].append(
                    {
                        "name": f"collision.{name.replace('-', '_')}",
                        "value": value,
                        "unit": "count",
                        "measurement_type": "counter",
                    }
                )
            document = {
                "schema_version": "1.0.0",
                "scenario": {
                    "id": f"collision-lab/{scenario}",
                    "workload": {
                        "id": scenario,
                        "hash": sha256(scenario.encode() + content),
                        "seed": 5904189 if navigation else 42,
                    },
                },
                "source": source,
                "environment": environment,
                "measurements": {name: counters for name, counters in work.items() if counters},
            }
            path = directory / f"{scenario.replace('/', '-')}.json"
            path.write_text(json.dumps(document, indent=2) + "\n")


def main() -> int:
    arguments = sys.argv[1:]
    if arguments not in (["check"], ["update"]) and not (len(arguments) == 2 and arguments[0] == "evidence"):
        print(__doc__, file=sys.stderr)
        return 2
    operations = json.loads(run("bash", "scripts/collect-work-evidence.sh"))["operations"]
    output = json.dumps(operations, indent=2) + "\n"
    if arguments[0] == "update":
        RESULTS.write_text(output)
    elif arguments[0] == "evidence":
        write_evidence(operations, Path(arguments[1]))
    elif output != RESULTS.read_text():
        sys.stdout.writelines(
            difflib.unified_diff(
                RESULTS.read_text().splitlines(True), output.splitlines(True), "committed", "this change"
            )
        )
        print("Work changed. If intended, run `scripts/performance.py update` and explain it in the pull request.")
        return 1
    return 0


sys.exit(main())
