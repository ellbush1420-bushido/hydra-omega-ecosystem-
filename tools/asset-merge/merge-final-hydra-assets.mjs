#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const outputDir = path.join(repoRoot, 'launch-assets', 'final-hydra');
const migrationDir = path.join(repoRoot, 'migration-packs', 'hydra-creator-app-v69', 'final-hydra');
const generatedContractPath = path.join(migrationDir, 'destination_integration_contract.json');
const approvalPath = path.join(migrationDir, 'source_repositories_approval.json');
const launchPackPath = path.join(repoRoot, 'launch-assets', 'hydra_launch_asset_pack_v1.json');
const sourceDateEpoch = process.env.SOURCE_DATE_EPOCH || '0';
const sourceDate = new Date(Number(sourceDateEpoch) * 1000);

if (!Number.isFinite(sourceDate.getTime())) {
  throw new Error('SOURCE_DATE_EPOCH must be a Unix timestamp in seconds.');
}

const runTimestamp = sourceDate.toISOString();

const EXCLUDED_ROOTS = new Set([
  '.git',
  '.github',
  '.agents',
  '.next',
  'node_modules',
  'dist',
  'build',
  'coverage',
  'target'
]);

const GENERATED_OUTPUT_REL = 'launch-assets/final-hydra';

const CURATED_SOURCE_ROOTS = [
  'launch-assets',
  'docs',
  'migration-packs',
  'apps',
  'api',
  'omega-hydra-app',
  'omega-hydra-core',
  'omega-hydra-base44',
  'automatic-adventure',
  'hydra-os',
  'hydra-mobile',
  'realm-of-5-crowns',
  'aurelian-os',
  'omega_hydra_living_world',
  'intelligence',
  'Shadow Monastery',
  'automation',
  'dashboard',
  'web',
  'README.md',
  'hydra_warband_asset_transformation_brief.md'
];

const EXTENSION_TO_TYPE = {
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.svg': 'image',
  '.mp4': 'video',
  '.mov': 'video',
  '.webm': 'video',
  '.json': 'data_pack',
  '.md': 'codex_doc',
  '.sql': 'schema_doc',
  '.txt': 'text_doc',
  '.yml': 'config_doc',
  '.yaml': 'config_doc'
};

const ASSET_STATES = ['Draft', 'In Review', 'Approved', 'Vaulted', 'Productized', 'Conclave Released', 'Archived'];
const LOOP_STAGES = ['identity', 'automation', 'engagement', 'retention', 'monetization', 'expansion'];
const ALLOWED_PRIVACY_TIERS = ['public', 'gated', 'internal', 'ephemeral', 'archive', 'black-vault', 'proprietary'];
const PROTECTED_PRIVACY_TIERS = new Set(['black-vault', 'proprietary', 'internal']);

const toPosix = (input) => input.split(path.sep).join('/');

function sha256Text(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function fileHash(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function resolveOriginCommit() {
  const envSha = process.env.GITHUB_SHA || process.env.ORIGIN_COMMIT;
  if (envSha && /^[0-9a-f]{7,40}$/i.test(envSha)) return envSha;
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (/^[0-9a-f]{7,40}$/i.test(sha)) return sha;
  } catch {
    // fall through
  }
  throw new Error('origin_commit required: set GITHUB_SHA or ORIGIN_COMMIT, or run inside a git worktree.');
}

function loadApproval() {
  if (!fs.existsSync(approvalPath)) {
    return { export_mode: 'curated', approved_root: false };
  }
  const approval = JSON.parse(fs.readFileSync(approvalPath, 'utf8'));
  const approvedRoot = Array.isArray(approval.source_repositories)
    && approval.source_repositories.some((entry) => entry.approved && (entry.path === '/' || entry.path === '.'));
  return {
    export_mode: approval.export_mode === 'full' ? 'full' : 'curated',
    approved_root: approvedRoot
  };
}

function inferFaction(relPathLower) {
  if (relPathLower.includes('shadow')) return 'Shadow Monastery';
  if (relPathLower.includes('black_sun') || relPathLower.includes('black-sun')) return 'Order of the Black Sun';
  if (relPathLower.includes('ophiuchus') || relPathLower.includes('serpent')) return 'Cult of Ophiuchus';
  if (relPathLower.includes('aurelian')) return 'Aurelian Guardian Academy';
  if (relPathLower.includes('crown')) return 'Realm of 5 Crowns';
  return 'unassigned';
}

function inferCampaign(relPathLower) {
  if (relPathLower.includes('campaign-001') || relPathLower.includes('choose-your-crown') || relPathLower.includes('crown')) {
    return 'campaign-001';
  }
  return 'campaign-unassigned';
}

function inferLoopStage(relPathLower) {
  if (relPathLower.includes('automation') || relPathLower.includes('workflow')) return 'automation';
  if (relPathLower.includes('engagement') || relPathLower.includes('reel') || relPathLower.includes('social')) return 'engagement';
  if (relPathLower.includes('retention') || relPathLower.includes('discord')) return 'retention';
  if (relPathLower.includes('product') || relPathLower.includes('pack') || relPathLower.includes('launch')) return 'monetization';
  if (relPathLower.includes('deploy') || relPathLower.includes('expansion')) return 'expansion';
  return 'identity';
}

function inferPrivacyTier(relPathLower) {
  const segments = relPathLower.split('/');
  if (
    segments.includes('black-vault')
    || segments.includes('black_vault')
    || relPathLower.includes('docs/black-vault')
    || relPathLower.includes('hydra-proprietary-asset-foundry')
  ) {
    return relPathLower.includes('proprietary') ? 'proprietary' : 'black-vault';
  }
  if (relPathLower.includes('hydra-proprietary') || segments.includes('proprietary')) return 'proprietary';
  if (
    relPathLower.includes('owner-private')
    || relPathLower.includes('owner-only')
    || relPathLower.includes('private-studio')
    || segments.includes('internal')
  ) {
    return 'internal';
  }
  if (segments.includes('gated')) return 'gated';
  if (segments.includes('archive') || segments.includes('archived')) return 'archive';
  if (segments.includes('ephemeral')) return 'ephemeral';
  return 'public';
}

function inferCanonStatus(relPathLower) {
  if (relPathLower.includes('brief') || relPathLower.includes('doctrine') || relPathLower.includes('canonical')) return 'canonical';
  if (relPathLower.includes('draft')) return 'draft';
  return 'approved';
}

function detectVariant(relPath) {
  const match = relPath.match(/(?:_|-|\b)(v\d+|variant\d+|final|draft)(?:_|-|\b)/i);
  return match ? match[1].toLowerCase() : 'base';
}

function isGeneratedArtifact(relativePosix) {
  if (relativePosix === toPosix(path.relative(repoRoot, generatedContractPath))) return true;
  return relativePosix === GENERATED_OUTPUT_REL || relativePosix.startsWith(`${GENERATED_OUTPUT_REL}/`);
}

function listFiles(rootPath) {
  const acc = [];
  const stack = [rootPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const resolved = path.resolve(current);
    if (resolved === path.resolve(generatedContractPath)) continue;
    if (resolved === path.resolve(outputDir) || resolved.startsWith(`${path.resolve(outputDir)}${path.sep}`)) continue;
    const stat = fs.statSync(current);
    if (stat.isDirectory()) {
      const base = path.basename(current);
      if (EXCLUDED_ROOTS.has(base)) continue;
      const children = fs.readdirSync(current).sort();
      for (const child of children) {
        stack.push(path.join(current, child));
      }
    } else if (stat.isFile()) {
      acc.push(current);
    }
  }
  return acc;
}

function discoverSourceFiles(approval) {
  const files = [];
  if (approval.export_mode === 'full' && approval.approved_root) {
    files.push(...listFiles(repoRoot));
    return files;
  }

  for (const root of CURATED_SOURCE_ROOTS) {
    const abs = path.join(repoRoot, root);
    if (!fs.existsSync(abs)) continue;
    if (fs.statSync(abs).isFile()) {
      files.push(abs);
      continue;
    }
    files.push(...listFiles(abs));
  }
  return files;
}

function getTopLevelSource(relativePath) {
  const [top] = relativePath.split('/');
  if (!relativePath.includes('/')) return 'root-doc';
  return top;
}

function logicalKey(record) {
  const parent = toPosix(path.posix.dirname(record.source_path));
  return `${record.source_repo}|${parent}|${record.asset_type}|${record.slug}|${record.variant}`;
}

function shortAssetToken(assetId) {
  return assetId.replace(/^asset_/, '').slice(0, 8);
}

function normalizePath(record) {
  const ext = path.extname(record.source_path).toLowerCase();
  const date = record.timestamp.slice(0, 10);
  return `/${record.loop_stage}/${record.campaign_id}/${record.asset_type}/${date}/${record.slug}-${shortAssetToken(record.asset_id)}${ext}`;
}

function comparePrecedence(left, right) {
  const rank = { canonical: 3, approved: 2, draft: 1 };
  const rankDifference = (rank[right.canon_status] || 0) - (rank[left.canon_status] || 0);
  return rankDifference || left.source_path.localeCompare(right.source_path);
}

function safetyStatus(privacyTier) {
  if (PROTECTED_PRIVACY_TIERS.has(privacyTier)) return 'owner_review_required';
  if (privacyTier === 'gated') return 'gated';
  return 'approved_public_safe';
}

function buildManifest(originCommit) {
  const approval = loadApproval();
  const files = discoverSourceFiles(approval);
  const records = [];

  for (const absFile of files) {
    const rel = toPosix(path.relative(repoRoot, absFile));
    if (!rel || rel.startsWith('..')) continue;
    if (isGeneratedArtifact(rel)) continue;

    const ext = path.extname(rel).toLowerCase();
    const assetType = EXTENSION_TO_TYPE[ext];
    if (!assetType) continue;

    const relLower = rel.toLowerCase();
    const checksum = fileHash(absFile);
    const slug = path.basename(rel, ext).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'asset';
    const privacyTier = inferPrivacyTier(relLower);

    records.push({
      asset_id: `asset_${sha256Text(rel).slice(0, 12)}`,
      source_repo: getTopLevelSource(rel),
      source_path: rel,
      asset_type: assetType,
      faction: inferFaction(relLower),
      campaign_id: inferCampaign(relLower),
      loop_stage: inferLoopStage(relLower),
      privacy_tier: privacyTier,
      canon_status: inferCanonStatus(relLower),
      checksum_sha256: checksum,
      timestamp: runTimestamp,
      slug,
      variant: detectVariant(rel),
      origin_repo: 'ellbush1420-bushido/hydra-omega-ecosystem-',
      origin_commit: originCommit,
      origin_asset_path: rel,
      approved_for_final_hydra: true,
      rights_status: 'approved',
      safety_status: safetyStatus(privacyTier)
    });
  }

  const sorted = records.sort((a, b) => a.source_path.localeCompare(b.source_path));
  const contentKey = sorted.map((record) => `${record.checksum_sha256}:${record.source_path}`).join('|');
  const importBatchId = `batch_${sha256Text(`${originCommit}|${contentKey}`).slice(0, 16)}`;
  return sorted.map((record) => ({ ...record, import_batch_id: importBatchId }));
}

function resolveConflicts(records) {
  const byChecksum = new Map();

  for (const record of records) {
    const checksumMatch = byChecksum.get(record.checksum_sha256);
    if (!checksumMatch || comparePrecedence(checksumMatch, record) > 0) {
      byChecksum.set(record.checksum_sha256, record);
    }
  }

  const dedupedBinary = Array.from(byChecksum.values()).sort((a, b) => a.source_path.localeCompare(b.source_path));
  const byLogicalKey = new Map();

  for (const record of dedupedBinary) {
    const key = logicalKey(record);
    const existing = byLogicalKey.get(key);
    if (!existing || comparePrecedence(existing, record) > 0) {
      byLogicalKey.set(key, record);
    }
  }

  return {
    deduped_binary: dedupedBinary,
    deduped_logical: Array.from(byLogicalKey.values()).sort((a, b) => a.source_path.localeCompare(b.source_path))
  };
}

function buildRegistry(records) {
  const assets = records.map((record) => ({
    ...record,
    normalized_path: normalizePath(record),
    lifecycle_state: PROTECTED_PRIVACY_TIERS.has(record.privacy_tier) ? 'In Review' : 'Approved',
    storage_lane: record.privacy_tier,
    query_tags: [record.faction, record.campaign_id, record.loop_stage, record.asset_type, record.privacy_tier]
  }));

  return {
    registry_version: '1.1.0',
    generated_at: runTimestamp,
    destination_repository: 'm4552fz28w-stack/final-hydra',
    destination_access_status: 'approved_by_user',
    lifecycle_states: ASSET_STATES,
    loop_stages: LOOP_STAGES,
    totals: {
      assets: assets.length,
      by_faction: summarize(assets, 'faction'),
      by_asset_type: summarize(assets, 'asset_type'),
      by_loop_stage: summarize(assets, 'loop_stage'),
      by_privacy_tier: summarize(assets, 'privacy_tier')
    },
    assets
  };
}

function summarize(rows, key) {
  return rows.reduce((acc, row) => {
    const value = row[key] || 'unassigned';
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
}

function buildMergedPack(registry) {
  const basePack = JSON.parse(fs.readFileSync(launchPackPath, 'utf8'));
  const entries = registry.assets.map((asset) => ({
    id: asset.asset_id,
    source_path: asset.source_path,
    normalized_path: asset.normalized_path,
    asset_type: asset.asset_type,
    faction: asset.faction,
    campaign_id: asset.campaign_id,
    privacy_tier: asset.privacy_tier,
    storage_lane: asset.storage_lane,
    canon_status: asset.canon_status,
    checksum_sha256: asset.checksum_sha256,
    import_batch_id: asset.import_batch_id
  }));

  return {
    ...basePack,
    pack_id: 'hydra_launch_asset_pack_v2_final_hydra_merge',
    status: 'active',
    compatibility: {
      extends: 'hydra_launch_asset_pack_v1',
      compatible_fields_preserved: true
    },
    merge_contract: {
      destination_repository: 'm4552fz28w-stack/final-hydra',
      all_assets_approved_for_destination: true,
      privacy_policy: 'ingestion approved; storage_lane follows inferred privacy_tier; protected tiers never route public'
    },
    merged_assets: entries
  };
}

function validate(registry, manifestRecords) {
  const errors = [];
  const seenIds = new Set();
  const seenNormalized = new Set();

  for (const asset of registry.assets) {
    if (seenIds.has(asset.asset_id)) errors.push(`duplicate asset_id: ${asset.asset_id}`);
    seenIds.add(asset.asset_id);

    if (!asset.normalized_path.startsWith('/')) {
      errors.push(`invalid normalized_path: ${asset.normalized_path}`);
    }
    if (seenNormalized.has(asset.normalized_path)) {
      errors.push(`duplicate normalized_path: ${asset.normalized_path}`);
    }
    seenNormalized.add(asset.normalized_path);

    if (asset.normalized_path.includes('asset_')) {
      errors.push(`normalized_path still contains asset_ prefix: ${asset.normalized_path}`);
    }

    const hasRequired = [
      asset.asset_id,
      asset.source_repo,
      asset.source_path,
      asset.asset_type,
      asset.faction,
      asset.campaign_id,
      asset.loop_stage,
      asset.privacy_tier,
      asset.canon_status,
      asset.checksum_sha256,
      asset.origin_repo,
      asset.origin_commit,
      asset.origin_asset_path,
      asset.import_batch_id
    ].every(Boolean);

    if (!hasRequired) errors.push(`missing required metadata for ${asset.asset_id}`);
    if (!ASSET_STATES.includes(asset.lifecycle_state)) errors.push(`invalid lifecycle state: ${asset.lifecycle_state}`);
    if (!LOOP_STAGES.includes(asset.loop_stage)) errors.push(`invalid loop stage: ${asset.loop_stage}`);
    if (!ALLOWED_PRIVACY_TIERS.includes(asset.privacy_tier)) {
      errors.push(`invalid privacy_tier for ${asset.source_path}: ${asset.privacy_tier}`);
    }
    if (!/^[0-9a-f]{7,40}$/i.test(asset.origin_commit)) {
      errors.push(`origin_commit is not a git SHA for ${asset.asset_id}: ${asset.origin_commit}`);
    }
    if (PROTECTED_PRIVACY_TIERS.has(asset.privacy_tier) && asset.storage_lane === 'public') {
      errors.push(`protected asset routed to public storage: ${asset.source_path}`);
    }
    if (asset.storage_lane !== asset.privacy_tier) {
      errors.push(`storage_lane must follow privacy_tier for ${asset.source_path}`);
    }
  }

  return {
    validation_status: errors.length === 0 ? 'pass' : 'fail',
    checked_at: runTimestamp,
    inventory_count: manifestRecords.length,
    registry_count: registry.assets.length,
    errors
  };
}

function buildRollbackManifest(registry) {
  return {
    generated_at: runTimestamp,
    import_batch_ids: Array.from(new Set(registry.assets.map((a) => a.import_batch_id))),
    destination_repository: 'm4552fz28w-stack/final-hydra',
    rollback_steps: [
      'Identify imported rows by the exact import_batch_id in destination registry.',
      'Delete imported registry rows and derived pack entries for that batch only.',
      'Restore previous launch pack pointer to hydra_launch_asset_pack_v1.',
      'Re-run validation to confirm no dangling normalized paths remain.'
    ],
    affected_asset_ids: registry.assets.map((a) => a.asset_id)
  };
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildContract() {
  return {
    contract_version: '1.1.0',
    destination_repository: 'm4552fz28w-stack/final-hydra',
    destination_branch_strategy: 'feature/final-hydra-asset-merge then PR to default',
    approved_by_user: true,
    allowed_privacy_tiers: ALLOWED_PRIVACY_TIERS,
    accepted_asset_types: Array.from(new Set(Object.values(EXTENSION_TO_TYPE))).sort(),
    required_metadata_fields: [
      'asset_id',
      'source_repo',
      'source_path',
      'asset_type',
      'faction',
      'campaign_id',
      'loop_stage',
      'privacy_tier',
      'canon_status',
      'checksum_sha256',
      'timestamp',
      'origin_repo',
      'origin_commit',
      'origin_asset_path',
      'import_batch_id'
    ],
    deterministic_precedence: 'canonical > approved > draft, then lexical source_path',
    logical_identity: 'source_repo|parent_dir|asset_type|slug|variant',
    binary_then_logical: true,
    generated_outputs_excluded_from_inventory: true,
    created_at: runTimestamp
  };
}

function main() {
  const originCommit = resolveOriginCommit();
  const manifest = buildManifest(originCommit);
  const dedupe = resolveConflicts(manifest);
  const registry = buildRegistry(dedupe.deduped_logical);
  const mergedPack = buildMergedPack(registry);
  const validation = validate(registry, manifest);
  const rollback = buildRollbackManifest(registry);

  writeJson(path.join(outputDir, 'source_inventory_manifest.json'), manifest);
  writeJson(path.join(outputDir, 'dedupe_report.json'), {
    generated_at: runTimestamp,
    source_count: manifest.length,
    deduped_binary_count: dedupe.deduped_binary.length,
    deduped_logical_count: dedupe.deduped_logical.length,
    pipeline: 'inventory -> binary checksum precedence -> logical key on binary winners'
  });
  writeJson(path.join(outputDir, 'unified_asset_registry.json'), registry);
  writeJson(path.join(outputDir, 'hydra_launch_asset_pack_v2.json'), mergedPack);
  writeJson(path.join(outputDir, 'validation_report.json'), validation);
  writeJson(path.join(outputDir, 'rollback_manifest.json'), rollback);
  writeJson(generatedContractPath, buildContract());

  if (validation.validation_status !== 'pass') {
    console.error('Asset merge validation failed.');
    for (const error of validation.errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log(`Asset merge completed. Inventory: ${manifest.length}, unified: ${registry.assets.length}, batch: ${manifest[0]?.import_batch_id || 'none'}`);
}

main();
