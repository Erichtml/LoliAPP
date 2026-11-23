#!/usr/bin/env python3
"""Run every JS regression using the project's native-module test loader."""
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
node = os.environ.get('NODE_BIN', '/usr/bin/node')
tests = sorted((root / 'tools').glob('test-*.mjs'))
failed = []
for test in tests:
    try:
        result = subprocess.run(
            [node, '--experimental-loader', './tools/ui-esm-loader.mjs', str(test)],
            cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, timeout=90,
        )
        if result.returncode:
            failed.append(test.name)
            print(test.name, result.stdout[-6000:])
    except subprocess.TimeoutExpired:
        failed.append(test.name)
        print(test.name, 'timed out')
print(f'JS suites: {len(tests)}, failed: {failed}')
raise SystemExit(bool(failed))
