# Final Hydra Asset Merge Tooling

This toolchain implements the approved merge plan for `m4552fz28w-stack/final-hydra`.

## Run

From the repository root:

```sh
node tools/asset-merge/merge-final-hydra-assets.mjs
```

Determinism controls:

- `SOURCE_DATE_EPOCH` — Unix timestamp in seconds used only for `timestamp` / `generated_at` metadata. Defaults to `0` (`1970-01-01T00:00:00.000Z`) so repeated runs against the same tree are byte-stable.
- `GITHUB_SHA` or `ORIGIN_COMMIT` — source revision. If unset, the tool reads `git rev-parse HEAD`. It will not write the placeholder `local-worktree`.

## Outputs

All generated outputs are written relative to the repository root:

- `launch-assets/final-hydra/source_inventory_manifest.json`
- `launch-assets/final-hydra/dedupe_report.json`
- `launch-assets/final-hydra/unified_asset_registry.json`
- `launch-assets/final-hydra/hydra_launch_asset_pack_v2.json`
- `launch-assets/final-hydra/validation_report.json`
- `launch-assets/final-hydra/rollback_manifest.json`
- `migration-packs/hydra-creator-app-v69/final-hydra/destination_integration_contract.json`

Do not treat those files as source. The merger excludes `launch-assets/final-hydra/` and the generated destination contract from inventory so a second run cannot re-ingest its own artifacts.

## Merge rules implemented

- Canonical metadata with real lineage (`origin_commit` is a git SHA).
- Normalized naming:
  `/{loop_stage}/{campaign_id}/{asset_type}/{yyyy-mm-dd}/{slug}-{uuid}.{ext}`
  The `{uuid}` slot is the `asset_` prefix stripped, first 8 hex chars of the stable path hash.
- Privacy tier is inferred from the source path. `black-vault`, `proprietary`, and `internal` never land in the public storage lane.
- Full export (`export_mode: full` and `/` approved) walks the repository root with explicit exclusions (`.git`, `node_modules`, generated output dir, and other build roots).
- Deduplication pipeline: inventory → binary checksum with `canonical > approved > draft` then lexical `source_path` → logical key on the binary winners.
- Logical identity is `source_repo|parent_dir|asset_type|slug|variant` so generic names (`README.md`, `package.json`) in different projects stay distinct.
- `import_batch_id` is `batch_` plus a 16-hex digest of `origin_commit` + sorted `checksum:path` pairs. Rollback deletes one batch, not every import that happened on the same calendar day.
- Validation fails if a protected tier is routed public, if `origin_commit` is not a SHA, or if normalized paths collide / still contain `asset_`.
