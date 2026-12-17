const finite = Number.isFinite;
const normalize = text => String(text ?? '').toLowerCase().replace(/[_–—-]/g, ' ')
  .replace(/\b(raw|mean|average|scores?|metric)\b/g, '').replace(/[^a-z0-9]/g, '');
const canonical = value => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key,sort(value[key])]));
  return value;
}
function arithmetic(rule) {
  const descriptive = new Set(['id','label','enabled','status','source','coverage','severity_bands']);
  return Object.fromEntries(Object.entries(rule ?? {}).filter(([key]) => !descriptive.has(key)));
}
const unavailable = (chart, reason) => ({ ...chart, status: 'unavailable', reason, resolvedSeries: [] });

export function configurationReportModel(config, report, definition) {
  const saved = new Map(report.metrics.map(metric => [metric.id,metric]));
  const rules = new Map(definition.rules.map(rule => [rule.id,rule]));
  const bindings = new Map(config.metricBindings.map(binding => {
    const rule = rules.get(binding.ruleId), metric = saved.get(binding.ruleId);
    const compatible = rule && canonical(arithmetic(binding.calculation)) === canonical(arithmetic(rule));
    const direct = ['sum','mean','count'].includes(rule?.method);
    return [binding.id, { ...binding, compatible: Boolean(compatible), direct,
      method: rule?.method, value: compatible && finite(metric?.value) ? metric.value : null,
      points: compatible ? metric?.points ?? [] : [],
      reason: !compatible ? 'The configuration and saved scoring rule differ.' : metric?.reason }];
  }));
  function resolveSeries(chart, series) {
    const draftBinding = series.draftBinding?.status === 'arithmetic_identity_verified' ? series.draftBinding : null;
    const explicit = draftBinding || (series.runtimeEnabled === true && typeof series.metricId === 'string');
    if (explicit) {
      const binding = bindings.get(draftBinding?.metricId || series.metricId);
      if (!binding?.compatible || (!draftBinding && binding.runtimeEnabled !== true)) return null;
      if (draftBinding && (!binding.direct || !['raw_score','mean','average_score'].includes(draftBinding.unit) ||
          draftBinding.unit !== chart.observedDataType)) return null;
      // A raw score must never be used for a percentile, T-score or other unit.
      if (binding.unit !== chart.observedDataType &&
          !(['raw_score','mean','average_score'].includes(chart.observedDataType) && binding.direct &&
            (chart.observedDataType === 'raw_score' ? binding.method !== 'mean' : binding.method === 'mean'))) return null;
      return { ...series, binding, bindingSource: draftBinding ? 'explicit_draft_configuration' : 'explicit_configuration' };
    }
    // The trial can display already-saved draft arithmetic when the source
    // label, unit, exact rule formula and rule range all agree. This does not
    // enable clinical scoring or adopt candidate percentile conversions.
    if (!['raw_score','mean','average_score'].includes(chart.observedDataType)) return null;
    const label = normalize(series.label || chart.title);
    if (!label) return null;
    const candidates = [...bindings.values()].filter(binding => {
      if (!binding.compatible || !binding.direct || !finite(binding.minimum) || !finite(binding.maximum) || binding.minimum >= binding.maximum) return false;
      if (chart.observedDataType === 'raw_score' ? binding.method === 'mean' : binding.method !== 'mean') return false;
      const names = [normalize(binding.label),normalize(binding.ruleId)].filter(Boolean);
      return names.some(name => label === name || (!series.label && label.endsWith(name)));
    });
    if (candidates.length !== 1) return null;
    const binding = candidates[0];
    if (series.ruleIdCandidate && series.ruleIdCandidate !== binding.ruleId) return null;
    return { ...series, binding, bindingSource: 'draft_arithmetic_label_unit_formula_match' };
  }
  const charts = config.charts.map(chart => {
    const mapped = (chart.series ?? []).map(item => resolveSeries(chart,item));
    const unresolvedSeries = (chart.series ?? []).filter((_,index) => !mapped[index]).map(item => ({id:item.id,label:item.label}));
    const series = mapped.filter(Boolean);
    if (!series.length || (unresolvedSeries.length && chart.allowPartialSeries !== true)) return unavailable(chart,
      /percentile|standard|t_score/.test(chart.observedDataType ?? '')
        ? 'The required normative conversion is not defined in this configuration.'
        : 'The score-to-plot mapping is not established in this configuration.');
    if (series.some(item => !finite(item.binding.value))) return unavailable(chart,'A required saved score is unavailable.');
    if (['stacked_bar','horizontal_stacked_bar'].includes(chart.type) &&
        (series.some(item => !item.stackGroup) || new Set(series.map(item => `${item.stackGroup}:${item.binding.id}`)).size !== series.length)) {
      return unavailable(chart,'The component scores and stack groups are not established.');
    }
    if (chart.type === 'distribution' && !(chart.referenceDistributions ?? []).some(curve =>
      curve.runtimeEnabled === true && Array.isArray(curve.points) && curve.points.length > 1)) {
      return unavailable(chart,'The reference distribution coordinates are not available.');
    }
    if (chart.type === 'quadrant_scatter' && (!chart.xMetricId || !chart.yMetricId ||
        !series.some(item => item.binding.id === chart.xMetricId) || !series.some(item => item.binding.id === chart.yMetricId))) {
      return unavailable(chart,'Both axis score bindings are required.');
    }
    if (chart.type === 'categorical_status_cards' && (!chart.categories?.length ||
        !chart.categories.some(category => category.value === series[0].binding.value))) {
      return unavailable(chart,'The categorical result mapping is not established.');
    }
    let minimum = Math.min(...series.map(item => item.binding.minimum));
    let maximum = Math.max(...series.map(item => item.binding.maximum));
    if (['stacked_bar','horizontal_stacked_bar'].includes(chart.type)) {
      const groups = Map.groupBy(series,item => item.stackGroup);
      if (series.some(item => item.binding.minimum < 0)) return unavailable(chart,'Signed stacked components require an explicit stacking rule.');
      minimum = 0;
      maximum = Math.max(...[...groups.values()].map(items => items.reduce((sum,item) => sum+item.binding.maximum,0)));
    }
    if (![minimum,maximum].every(finite) || minimum >= maximum) return unavailable(chart,'A numeric plotting domain is unavailable.');
    if (series.some(item => item.binding.value < item.binding.minimum || item.binding.value > item.binding.maximum)) return unavailable(chart,'A saved score is outside its configured range.');
    return { ...chart, status: 'resolved_draft', resolvedSeries: series, unresolvedSeries,
      domain: {minimum,maximum,source:'configured_scoring_rule_range'},
      // Observed source bands and colour samples do not establish thresholds.
      resolvedBands: (chart.backgroundBands ?? []).filter(band => band.runtimeEnabled === true &&
        finite(band.from) && finite(band.to) && band.from < band.to),
      resolvedReferenceDistributions: (chart.referenceDistributions ?? []).filter(curve => curve.runtimeEnabled === true) };
  });
  const documents = [...new Set(config.pages.map(page => page.documentSha256))];
  // Select only an explicitly selected document or the first archived document;
  // never concatenate alternative source reports into a patient's report.
  const selectedDocument = documents.includes(config.page?.selectedDocumentSha256)
    ? config.page.selectedDocumentSha256 : documents[0];
  const pages = config.pages.filter(page => page.documentSha256 === selectedDocument).map(page => ({ ...page,
    sections: config.sections.filter(section => section.pageId === page.pageId),
    charts: charts.filter(chart => chart.pageId === page.pageId),
    tables: config.tables.filter(table => table.pageId === page.pageId).map(table => {
      const responseRows = (table.rowBindings ?? []).filter(row => row.questionId)
        .map(row => report.responses.find(response => response.id === row.questionId)).filter(Boolean);
      // Only a direct, labelled rule row can display a saved raw/mean value.
      const scoreRows = (table.rowBindings ?? []).filter(row => row.ruleIdCandidate && !row.questionId).flatMap(row => {
        const binding = [...bindings.values()].find(binding => binding.ruleId === row.ruleIdCandidate);
        return binding?.compatible && binding.direct && normalize(binding.label) === normalize(row.label)
          ? [{label: row.label, value: binding.value, minimum: binding.minimum, maximum: binding.maximum}] : [];
      });
      return { ...table, responseRows, scoreRows };
    }) }));
  return { schemaVersion: config.schemaVersion, title: config.title, theme: config.theme,
    pages, charts, bindings: [...bindings.values()], selectedDocument,
    alternateDocumentCount: Math.max(0,documents.length-1),
    documentSelectionRequiresReview: documents.length > 1 && !config.page?.selectedDocumentSha256,
    chartCount: charts.length, resolvedChartCount: charts.filter(chart => chart.status === 'resolved_draft').length,
    unavailableChartCount: charts.filter(chart => chart.status === 'unavailable').length,
    tableCount: config.tables.length, allResponses: report.responses };
}
