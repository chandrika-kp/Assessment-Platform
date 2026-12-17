import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import pg from 'pg';
import { prepareDraftConfiguration, digest, configurationSchema } from '../src/report-configuration.js';
import { openReportVisualSpecStore } from '../src/report-visual-spec-store.js';

const args = process.argv.slice(2);
const option = key => args.includes(key) ? args[args.indexOf(key) + 1] : null;
const directory = option('--source');
const expectedDatabase = option('--expected-database');
if (!directory || !expectedDatabase) throw new Error('Required: --source <team-package-folder> --expected-database <name> [--apply]');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required; no local database fallback is allowed.');
const root = resolve(directory);
const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
if (manifest.assessment_count !== 186 || manifest.assessments?.length !== 186) throw new Error('Expected the 186-assessment team package.');
const files = (await readdir(join(root, 'assessments'))).filter(file => file.endsWith('.json'));
if (files.length !== 186) throw new Error('Expected exactly 186 individual configuration files.');
const configs = [];
for (const entry of manifest.assessments) {
  const filename = `${entry.assessment_id}.json`;
  if (!/^[a-z0-9][a-z0-9-]+\.json$/.test(filename) || entry.config_file !== `assessments/${filename}` || !files.includes(filename)) {
    throw new Error('Invalid package manifest file reference.');
  }
  const bytes = await readFile(join(root, 'assessments', filename));
  if (digest(bytes) !== entry.sha256_file_bytes) throw new Error(`Checksum mismatch: ${filename}`);
  const config = JSON.parse(bytes);
  if (config.assessmentId !== entry.assessment_id) throw new Error('Manifest assessment identity mismatch.');
  configs.push(config);
}
if (new Set(configs.map(config => config.assessmentId)).size !== 186) throw new Error('Duplicate assessments.');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 15000 });
try {
  const { rows: [destination] } = await pool.query('SELECT current_database() AS name');
  if (destination.name !== expectedDatabase) throw new Error('Connected database is not the requested destination.');
  const { rows } = await pool.query(`SELECT a.id, v.runtime FROM pod_assessment_prototype.assessment_library a
    JOIN pod_assessment_prototype.assessment_versions v ON v.id=a.active_version_id`);
  const definitions = new Map(rows.map(row => [row.id, row.runtime]));
  const records = configs.map(config => prepareDraftConfiguration(config, definitions.get(config.assessmentId)));
  const summary = { database: destination.name, configurations: records.length,
    identityCompatible: records.filter(record => record.validation.definitionCompatibility.identityCompatible).length,
    activated: 0, mode: args.includes('--apply') ? 'apply_inactive_drafts' : 'dry_run' };
  if (args.includes('--apply')) {
    const store = openReportVisualSpecStore({ pool });
    // Reuse existing tables. This import never changes active pointers, questions,
    // scores, patients or sessions, and all 186 rows commit in one transaction.
    const importHash = digest(records.map(record => record.id).sort().join('\n'));
    summary.result = await store.importSpecs({ records, activate: false, importHash,
      manifest: { schemaVersion: configurationSchema, importHash, count: records.length,
        purpose: 'inactive_authoring_drafts', activePointersChanged: false } });
  }
  console.log(JSON.stringify(summary, null, 2));
} finally { await pool.end(); }
