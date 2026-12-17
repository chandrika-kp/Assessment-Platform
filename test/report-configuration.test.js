import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDraftConfiguration, applyReportConfiguration } from '../src/report-configuration.js';
import { definitionReportHtml } from '../src/definition-report.js';
import { validateDeploymentEnvironment } from '../src/deployment.js';
import { openReportVisualSpecStore } from '../src/report-visual-spec-store.js';

const definition = { id: 'test-assessment', versionId: 'version1', version: '1',
  questions: [{ id: 'Q1' }], rules: [{ id: 'total' }] };
function config() {
  return { schemaVersion: 'assessment-report-config/2.0.0', assessmentId: definition.id,
    title: 'Test assessment', status: 'source_specific_draft', definitionVersion: '1',
    questionnaire: { items: [{ id: 'Q1' }] }, scoring: { rules: [{ id: 'total' }] },
    metricBindings: [], sources: [], sections: [], exceptions: [],
    charts: [{ id: 'chart1', type: 'line', title: 'Total history', pageId: 'p1', bboxPt: [50,200,500,400],
      xAxis: { ticks: [] }, yAxis: { ticks: [] }, series: [{ metricIdCandidate: 'total', runtimeEnabled: false }],
      runtimeEnabled: false }], tables: [],
    pages: [{ pageId: 'p1', documentSha256: 'doc1', pageNumber: 1, widthPt: 595, heightPt: 842 }],
    validation: { readyForApplicationImport: false, rendererEquivalent: false, clinicalApproved: false } };
}

test('draft import is immutable, idempotent and cannot replace active report pointers', async () => {
  const store = openReportVisualSpecStore({ path: ':memory:' });
  try {
    await store.initialize();
    const draft = prepareDraftConfiguration(config(),definition);
    const active = { ...draft, id: 'active_pilot', contentHash: 'oldhash', schemaVersion: 'report-visual-spec/1.0.0',
      runtimeSpec: { variants: [], marker: 'existing active report' } };
    await store.importSpecs({ importHash: 'old', manifest: {}, records: [active] });
    const before = await store.activeSpecs();
    await assert.rejects(store.importSpecs({ importHash: 'bad', manifest: {}, records: [draft] }), /inactive drafts/);
    assert.equal((await store.importSpecs({ importHash: 'new', manifest: {}, records: [draft], activate: false })).added,1);
    assert.equal((await store.importSpecs({ importHash: 'new', manifest: {}, records: [draft], activate: false })).added,0);
    assert.deepEqual(await store.activeSpecs(),before);
    const saved = await store.getDraftConfiguration(draft.id);
    assert.deepEqual(saved.config,config());
    assert.equal((await store.latestDraftConfiguration(definition.id,definition.versionId)).id,draft.id);
    assert.equal(await store.latestDraftConfiguration(definition.id,'unrelated-version'),null);
    assert.equal(await store.getDraftConfiguration(active.id),null);
  } finally { await store.close(); }
});

test('a failed draft import rolls back every record in its transaction', async () => {
  const store = openReportVisualSpecStore({ path: ':memory:' });
  try {
    await store.initialize();
    const record = prepareDraftConfiguration(config(),definition);
    await assert.rejects(store.importSpecs({ importHash: 'failure', manifest: {}, activate: false,
      records: [record,{ ...record, id:'invalid', status:null }] }));
    assert.equal((await store.stats()).report_visual_spec_versions,0);
  } finally { await store.close(); }
});

test('external dependencies and invalid geometry are rejected; mismatches remain inactive', () => {
  const external = config(); external.sources=[{url:'https://example.com/report.pdf'}];
  assert.throws(()=>prepareDraftConfiguration(external,definition),/external URL/);
  const malformed = config(); malformed.charts[0].pageId='missing';
  assert.throws(()=>prepareDraftConfiguration(malformed,definition),/geometry/);
  const mismatch = prepareDraftConfiguration(config(),{...definition,version:'2'});
  assert.equal(mismatch.validation.definitionCompatibility.identityCompatible,false);
  assert.equal(mismatch.runtimeSpec.readyForApplicationImport,false);
  assert.notEqual(mismatch.id,prepareDraftConfiguration(config(),{...definition,versionId:'version2'}).id);
});


test('configuration trial cannot run against another database or production', () => {
  const env={DATABASE_URL:'postgresql://localhost/assessment_config_prototype?sslmode=verify-full',REPORT_CONFIGURATION_TRIAL:'true'};
  assert.doesNotThrow(()=>validateDeploymentEnvironment(env));
  assert.throws(()=>validateDeploymentEnvironment({...env,DATABASE_URL:'postgresql://localhost/dev?sslmode=verify-full'}),/restricted/);
  assert.throws(()=>validateDeploymentEnvironment({...env,NODE_ENV:'production'}),/restricted/);
});
