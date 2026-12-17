// One-time source authoring corrections. The renderer has no assessment-name switches.
// Existing source documents remain immutable; this inserts new inactive revisions.
import pg from 'pg';
import {prepareDraftConfiguration,digest} from '../src/report-configuration.js';
import {openReportVisualSpecStore} from '../src/report-visual-spec-store.js';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000,max:1});
const corrections=[
 {id:'depression-anxiety-stress-scales-short-form-dass-21--acf13d5bf87b',title:'DASS-21 Score',unit:'raw_score',
  series:[['series_1','metric_total_raw','Total score']],
  evidence:'The source configuration states that the first trajectory plots the DASS-21 total score. The stored rule is total_raw (0–63).'},
 {id:'regensburg-insomnia-scale-ris--3e3ecac36f30',title:'Average Scores',unit:'mean',partial:true,
  series:[['series_5','metric_pdf_1','Poor Sleep Depth'],['series_6','metric_pdf_2','Poor Sleep Quantity'],['series_7','metric_pdf_3','Fearful Focus on Insomnia'],['series_8','metric_pdf_4','Hypnotics & Poor Daytime Functioning']],
  evidence:'Report source page 2 has four factor mean columns on a 0–4 axis. The total column contains stacked components whose contribution formula remains unresolved; it is not reconstructed from sample bar heights.'}
];
try{
 const {rows:[database]}=await pool.query('SELECT current_database() AS name');
 if(database.name!=='assessment_config_prototype')throw new Error('This authoring correction is restricted to assessment_config_prototype.');
 const store=openReportVisualSpecStore({pool});const records=[];
 for(const correction of corrections){
  const {rows:[row]}=await pool.query(`SELECT v.runtime FROM pod_assessment_prototype.assessment_library a JOIN pod_assessment_prototype.assessment_versions v ON v.id=a.active_version_id WHERE a.id=$1`,[correction.id]);
  if(!row)throw new Error('Assessment missing.');
  const prior=await store.latestDraftConfiguration(correction.id,row.runtime.versionId);if(!prior)throw new Error('Draft missing.');
  const config=structuredClone(prior.config),chart=config.charts.find(chart=>chart.title===correction.title);
  if(!chart)throw new Error('Expected source chart missing.');
  chart.observedDataType=correction.unit;
  if(correction.partial)chart.allowPartialSeries=true;
  for(const [seriesId,metricId,label] of correction.series){
   const series=chart.series.find(series=>series.id===seriesId),binding=config.metricBindings.find(binding=>binding.id===metricId);
   if(!series||!binding)throw new Error('Expected series or metric missing.');
   series.label=label;
   series.draftBinding={metricId,unit:correction.unit,status:'arithmetic_identity_verified',evidence:correction.evidence};
   series.bindingStatus='arithmetic_binding_verified_for_draft_rendering';
   if(correction.partial)series.stackGroup=metricId;
  }
  chart.bindingReview={scope:'saved_arithmetic_only',evidence:correction.evidence,sourceDocumentSha256:config.pages.find(page=>page.pageId===chart.pageId).documentSha256};
  records.push(prepareDraftConfiguration(config,row.runtime));
 }
 const importHash=digest(records.map(record=>record.id).sort().join('\n'));
 const result=process.argv.includes('--apply')?await store.importSpecs({records,activate:false,importHash,
  manifest:{purpose:'explicit_draft_arithmetic_bindings',assessmentIds:corrections.map(item=>item.id),activePointersChanged:false}}):{dryRun:true};
 console.log(JSON.stringify({database:database.name,...result,versions:records.map(record=>({id:record.id,assessmentId:record.assessmentId}))},null,2));
}finally{await pool.end();}
