import test from 'node:test';
import assert from 'node:assert/strict';
import {configurationReportModel} from '../src/configuration-report-model.js';
import {configurationReportHtml,configurationChartHtml,supportedConfigurationCharts} from '../src/configuration-report-html.js';
import {applyReportConfiguration} from '../src/report-configuration.js';

function fixture(){
  const rule={id:'total_raw',label:'Total',method:'sum',item_ids:['Q1'],value_field:'printed_value',minimum:0,maximum:10,multiplier:1};
  const definition={id:'instrument',version:'1',versionId:'v1',questions:[{id:'Q1'}],rules:[rule]};
  const config={schemaVersion:'assessment-report-config/2.0.0',assessmentId:'instrument',title:'Instrument',
    metricBindings:[{id:'metric_total',ruleId:'total_raw',label:'Total',minimum:0,maximum:10,calculation:rule,runtimeEnabled:false}],
    charts:[{id:'c1',pageId:'p1',type:'vertical_bar',title:'Total Score',observedDataType:'raw_score',bboxPt:[30,200,500,440],widthPt:470,heightPt:240,
      series:[{id:'s1',label:'Total',ruleIdCandidate:'total_raw',metricId:null,runtimeEnabled:false,colour:'#123456'}]}],
    pages:[{pageId:'p1',documentSha256:'doc',pageNumber:1,widthPt:595,heightPt:842}],
    tables:[{id:'t1',pageId:'p1',type:'response_table',bboxPt:[30,450,500,550],rowBindings:[{questionId:'Q1'}]}],
    sections:[],exceptions:[],theme:{}};
  const report={id:'session',title:'Instrument',definitionVersionId:'v1',patient:'Patient',completedAt:'2026-11-24T00:00:00Z',
    metrics:[{id:'total_raw',label:'Total',value:7,minimum:0,maximum:10,points:[{date:'2026-11-24',value:7}]}],
    responses:[{id:'Q1',order:1,text:'Question',value:'Selected response'}],limitations:[]};
  const record={id:'config_test',assessmentId:'instrument',assessmentVersionId:'v1',config,validation:{definitionCompatibility:{identityCompatible:true}}};
  return {config,definition,report,record};
}

test('normal report reads source configuration and never consults the embedded pilot profile',()=>{
  const {config,definition,report,record}=fixture();
  Object.defineProperty(config,'existingDedicatedProfile',{get(){throw new Error('Legacy profile must not be used');}});
  const output=applyReportConfiguration(record,report,definition);
  assert.equal(output.configuration.renderStatus,'configuration_driven');
  assert.equal(output.visualSpec,null);
  assert.equal(output.configuration.resolvedChartCount,1);
  const html=configurationReportHtml(output);
  assert.match(html,/data-configuration-chart="c1"/);
  assert.match(html,/data-source-page="p1"/);
  assert.match(html,/Selected response/);
  assert.match(html,/#123456/);
  assert.doesNotMatch(html,/embedded_pilot|<img|novopsych|data:image/);
});

test('raw score candidates never become percentiles, and mismatched formulas do not plot',()=>{
  const a=fixture();a.config.charts[0].observedDataType='percentile';
  let model=configurationReportModel(a.config,a.report,a.definition);
  assert.equal(model.resolvedChartCount,0);assert.match(model.charts[0].reason,/normative conversion/);
  const b=fixture();b.config.metricBindings[0].calculation={...b.definition.rules[0],multiplier:2};
  model=configurationReportModel(b.config,b.report,b.definition);assert.equal(model.resolvedChartCount,0);
  const c=fixture();c.report.metrics[0].value=null;
  model=configurationReportModel(c.config,c.report,c.definition);assert.equal(model.resolvedChartCount,0);
  assert.doesNotMatch(configurationChartHtml(model.charts[0]),/<svg/);
});

test('explicit draft series binds an unlabeled raw line without enabling clinical configuration flags',()=>{
  const {config,report,definition}=fixture();config.charts[0].type='line';config.charts[0].series[0].label=null;
  config.charts[0].series[0].draftBinding={metricId:'metric_total',unit:'raw_score',status:'arithmetic_identity_verified'};
  report.metrics[0].points=[{date:'2026-11-20',value:3},{date:'2026-11-21',value:null},{date:'2026-11-24',value:7}];
  const chart=configurationReportModel(config,report,definition).charts[0];
  assert.equal(chart.resolvedSeries[0].bindingSource,'explicit_draft_configuration');
  const html=configurationChartHtml(chart);
  const path=/<path d="([^"]*)"/.exec(html)[1];
  assert.equal((path.match(/M/g)||[]).length,2);assert.doesNotMatch(path,/L/);
  assert.equal(config.metricBindings[0].runtimeEnabled,false);
});

test('alternatives stay separate; patient strings and configuration titles are escaped',()=>{
  const {config,definition,report,record}=fixture();
  config.pages.push({...config.pages[0],pageId:'alternate',documentSha256:'other'});
  config.charts.push({...config.charts[0],id:'other',pageId:'alternate',title:'Alternative-only plot'});
  config.title='<script>alert(1)</script>';report.patient='<img src=x onerror=alert(1)>';
  const output=applyReportConfiguration(record,report,definition);const html=configurationReportHtml(output);
  assert.equal(output.configurationLayout.pages.length,1);
  assert.doesNotMatch(html,/<script>|<img|Alternative-only plot/);
  assert.match(html,/&lt;script&gt;/);
});

test('all twelve configured plot families render through the same chart implementation',()=>{
  const {config,report,definition}=fixture();
  const base=configurationReportModel(config,report,definition).charts[0];
  assert.equal(supportedConfigurationCharts.size,12);
  for(const type of supportedConfigurationCharts){
    const chart=structuredClone(base);chart.type=type;chart.resolvedSeries[0].stackGroup='g1';
    chart.resolvedReferenceDistributions=[{colour:'#334455',points:[[0,0],[5,1],[10,0]]}];
    chart.categories=[{value:7,label:'Recorded result'},{value:8,label:'Other result'}];
    chart.xMetricId='metric_total';chart.yMetricId='metric_second';
    if(type==='quadrant_scatter')chart.resolvedSeries.push({...chart.resolvedSeries[0],binding:{...chart.resolvedSeries[0].binding,id:'metric_second'}});
    const html=configurationChartHtml(chart);
    assert.doesNotMatch(html,/NaN|Infinity|undefined/);
    assert.match(html,new RegExp(`data-chart-type="${type}"`));
    assert.match(html,type==='categorical_status_cards'?/status-cards/:/<svg/);
  }
});

test('unresolved stacked totals do not conceal separately configured factor columns',()=>{
  const {config,report,definition}=fixture();
  config.charts[0].type='stacked_bar';config.charts[0].allowPartialSeries=true;
  config.charts[0].series[0].stackGroup='factor';
  config.charts[0].series.push({id:'unknown',label:'Unknown total component'});
  const chart=configurationReportModel(config,report,definition).charts[0];
  assert.equal(chart.status,'resolved_draft');assert.equal(chart.unresolvedSeries.length,1);
  const html=configurationChartHtml(chart);assert.match(html,/<svg/);assert.match(html,/Not plotted: Unknown total component/);
});
