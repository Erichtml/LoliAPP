# Shared clipboard storage

The clipboard uses `/userdisk/loli/datas/tools_clipboard_history.db`, a JSON
array of strings, newest first. Only this table bypasses Datas' delayed cache;
other tables keep their existing behavior.

Use the synchronous `Datas.clipboard(operation, text?)` method:

- `read`: read the current file.
- `add`, text: deduplicate and prepend the text.
- `remove`, text: remove the matching text while preserving other additions.
- `clear`: commit an empty history.

Each operation returns the current array. Mutations acquire the stable
`.cloudbrowser-keyboard.lock` lock, reread the file, then write through a
temporary file and atomic rename. The lock and file format also match
CloudBrowser's isolated keyboard module. All cooperating writers must hold
this same lock across read/modify/commit; readers should reopen the file.

History is limited to 50 entries, 16 KiB UTF-8 per entry and 1 MiB per file.
Read and parse failures throw without replacing existing data. Generic
`Datas.read('tools_clipboard_history')` also reads fresh data, while generic
`write` rejects stale whole-array writes. Generic `remove` deletes under the
same lock. Clipboard UI updates follow successful commits only.

Build and ship the updated native bridge and UI together. Older native
bridges do not provide `clipboard`; older UI writers still use delayed
whole-array updates and cannot participate safely. After installing the new
Loli build, relaunch the application normally so its old native cache is gone.
No process-killing workaround is required.

Regression checks:

```sh
node --test tools/test_shared_clipboard.js
g++ -std=c++11 -Wall -Wextra -Werror tools/test_shared_clipboard.cpp -o /tmp/loli-clipboard-test
/tmp/loli-clipboard-test
```

The JS tests exercise the actual copy methods and page lifecycle with a mock
atomic store. The Linux native test verifies fresh reads, atomic replacement,
multi-process locking, oversize-write preservation and symlink rejection.
They do not replace a full bridge/AMR build or device acceptance.
