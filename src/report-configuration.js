import { createHash } from 'node:crypto';
import { configurationReportModel } from './configuration-report-model.js';

export const configurationSchema = 'assessment-report-config/2.0.0';
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function prepareDraftConfiguration(config, definition) {
  if (config.schemaVersion !== configurationSchema || config.status !== 'source_specific_draft' ||
      !/^[a-z0-9][a-z0-9-]+$/.test(config.assessmentId ?? '') || definition?.id !== config.assessmentId) {
    throw new Error('Configuration identity does not match a stored assessment.');
  }
  if (!definition.versionId || !config.definitionVersion || !config.title ||
      !Array.isArray(config.questionnaire?.items) || !Array.isArray(config.scoring?.rules) ||
      !Array.isArray(config.metricBindings) || !Array.isArray(config.sources) ||
      !Array.isArray(config.sections) || !Array.isArray(config.charts) ||
      !Array.isArray(config.tables) || !Array.isArray(config.pages) || !Array.isArray(config.exceptions)) {
    throw new Error('Incomplete assessment report configuration.');
  }
  if (config.validation?.readyForApplicationImport !== false || config.validation?.rendererEquivalent !== false ||
      config.validation?.clinicalApproved !== false) throw new Error('Only unapproved authoring drafts are supported.');
  if (/https?:\/\/|\/home\/|\/tmp\/|data:image\//i.test(JSON.stringify(config))) {
    throw new Error('Configuration contains an external URL, local path or embedded image.');
  }
  const pages = new Set(config.pages.map(page => page.pageId));
  if (pages.size !== config.pages.length) throw new Error('Duplicate report page IDs.');
  for (const page of config.pages) {
    if (![page.widthPt, page.heightPt].every(n => Number.isFinite(n) && n > 0 && n < 10000)) {
      throw new Error('Invalid report page dimensions.');
    }
  }
  for (const elements of [config.charts, config.tables, config.sections]) {
    if (new Set(elements.map(item => item.id)).size !== elements.length) throw new Error('Duplicate report element IDs.');
    for (const item of elements) {
      if (!pages.has(item.pageId) || !Array.isArray(item.bboxPt) || item.bboxPt.length !== 4 ||
          !item.bboxPt.every(Number.isFinite)) throw new Error('Invalid report element geometry.');
    }
  }
  const ruleIds = new Set(definition.rules.map(rule => rule.id));
  const questionIds = new Set(definition.questions.map(question => question.id));
  const missingRules = config.scoring.rules.filter(rule => !ruleIds.has(rule.id)).map(rule => rule.id);
  const missingQuestions = config.questionnaire.items.filter(item => !questionIds.has(item.id)).map(item => item.id);
  const compatible = definition.version === config.definitionVersion && !missingRules.length && !missingQuestions.length &&
    definition.questions.length === config.questionnaire.items.length;
  // The content identity includes its definition binding, so a new definition
  // cannot silently reuse a draft bound to a different assessment version.
  const contentHash = digest(JSON.stringify({ config, assessmentVersionId: definition.versionId }));
  return { id: `config_${contentHash}`, assessmentId: config.assessmentId,
    assessmentVersionId: definition.versionId, schemaVersion: configurationSchema, contentHash,
    status: 'source_specific_draft', clinicalApproved: false, sourceSpec: config,
    runtimeSpec: { schemaVersion: configurationSchema, assessmentId: config.assessmentId,
      assessmentVersionId: definition.versionId, readyForApplicationImport: false, variants: [] },
    validation: { ...config.validation, definitionCompatibility: { identityCompatible: compatible,
      versionMatches: definition.version === config.definitionVersion, missingRules, missingQuestions,
      formulasVerified: false }, integrationStatus: 'inactive_draft_for_layout_review' } };
}

export function applyReportConfiguration(record, report, definition) {
  if (!record || record.assessmentId !== definition.id || record.assessmentVersionId !== definition.versionId ||
      report.definitionVersionId !== definition.versionId ||
      record.validation.definitionCompatibility?.identityCompatible !== true) {
    throw new Error('No compatible report configuration exists for this saved assessment version.');
  }
  const metadata = { versionId: record.id, schemaVersion: configurationSchema, storage: 'postgresql',
    status: 'draft', rendererEquivalent: false, clinicalApproved: false,
    chartTypes: [...new Set(record.config.charts.map(chart => chart.type))],
    chartCount: record.config.charts.length, tableCount: record.config.tables.length };
  const layout = configurationReportModel(record.config, report, definition);
  return { ...report, visualSpec: null, analysis: null, phq9: null,
    configurationLayout: layout,
    configuration: { ...metadata, renderStatus: 'configuration_driven',
      resolvedChartCount: layout.resolvedChartCount, unavailableChartCount: layout.unavailableChartCount,
      selectedDocument: layout.selectedDocument, documentSelectionRequiresReview: layout.documentSelectionRequiresReview,
      unresolved: record.config.exceptions.map(item => typeof item === 'string' ? item : item.code) } };
}
