# Docs Night Watch

Omega runs a deterministic Node.js README checker and sends only its findings to local Ollama (`llama3.2:3b` on `127.0.0.1:11434`) for a short summary. The findings, not the model's wording, determine the handover. No cloud model, API key or subscription is required.

## Windows PowerShell setup

From the workspace containing `docs-night-watch`, use Node.js 22.18+ (tested on 24.13) and a running local Ollama with `llama3.2:3b` already installed. Keep this shell in the project directory for the commands below.

```powershell
Set-Location .\docs-night-watch
node --version
ollama list
```

Only on a fresh checkout without the installed dependencies:

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
```

No `.env` file is required. The standalone checker also works without dependencies or Ollama:

```powershell
node .\src\link-checker.mjs .\samples
```

It recursively checks relative inline links in README.md files, not external URLs or anchors. Exit 1 means findings on a successful scan; the sample deliberately has one missing target (`./missing.md`) and one valid target. Workflow modes record broken links as findings, not execution failures.

## Short dry run

This performs two real sample scans and two local summaries, waiting two seconds between workflows. It writes only under `runs/` and does not edit scanned documents. Each new run needs a fresh ID.

```powershell
$id = 'dry-' + [guid]::NewGuid().ToString('N')
node .\src\watch.mjs --dry-run --root .\samples --run-id $id
Get-Content ".\runs\$id\scans.jsonl" | ForEach-Object { $_ | ConvertFrom-Json } | Format-Table time,event,scan
Get-Content -Encoding UTF8 ".\runs\$id\handover.md"
```

## Six-hour run — manual start only

The following command starts the full run. **Skip this section for dry runs.** `.` scans this project, including the intentional broken sample. Replace `.` with a quoted local folder to watch a different documentation tree. Keep the machine awake and Ollama running.

```powershell
$id = 'watch-' + [guid]::NewGuid().ToString('N')
node .\src\watch.mjs --six-hour --root . --run-id $id
```

There are 24 slots, starting immediately and then every 15 minutes. Scans run sequentially. Scan 24 starts at 5h45m. The process waits until at least 6h00m before logging `finished`; an in-flight workflow may finish later. Each `scans.jsonl` event includes `elapsedMs` measured from the original schedule start (including downtime on resume). The console and handover also show elapsed time. Expired slots are logged as missed, not replayed. A failed six-hour slot is logged and the next slot still runs. Dry mode stops on failure.

## Stop, resume and inspect

Press Ctrl+C to interrupt. Resume only after the previous process exits. Use the same `$id` or set it to the run ID printed at startup in a new shell. Resume restores the original mode, root and schedule, including a six-hour schedule if that was the original mode.

```powershell
node .\src\watch.mjs --resume $id
Get-Content -Encoding UTF8 ".\runs\$id\handover.md"
```

`runs/<id>/schedule.json` tracks progress. `scans.jsonl` stores timestamped scan events and verified results. `handover.md` is rebuilt from these events after each slot and at completion; it shows up to ten findings from the latest successful scan. Each `scan-N/` holds Omega's `checkpoint.json`, `events.jsonl`, `findings.json` and `summary.txt`. An unfinished tool call can repeat before its checkpoint is saved. Do not run two processes against the same ID. Run data contains local paths and is ignored by Git.

For a separate single-workflow breakpoint demonstration (not a periodic run):

```powershell
$demo = 'demo-' + [guid]::NewGuid().ToString('N')
node .\src\index.mjs --root .\samples --run-id $demo --stop-after-check
node .\src\index.mjs --resume $demo
```

## Tests and SonarQube readiness

```powershell
node --test .\tests\*.test.mjs
```

The quality gate is **unverified**. A successful dry run is not a SonarQube analysis. Before claiming a pass:

1. Confirm a reachable SonarQube server, project key, assigned gate and new-code baseline. Provide scanner credentials securely outside the repository.
2. Make a compatible scanner available on PATH; `sonar-scanner` was not detected. Configure the server URL, project key, `src` as sources and `tests` as tests. Exclude generated runs and dependencies.
3. Add scheduler tests for timing, missed slots, failed scans and restart behavior. Generate JavaScript LCOV coverage and point `sonar.javascript.lcov.reportPaths` at the actual report. Plain `node --test` does not produce LCOV.
4. Run analysis, address findings and review security hotspots as required by the assigned gate. Verify the server's final quality gate status for the analyzed revision.

The six-hour run log and the SonarQube Cloud quality gate are verified separately.
