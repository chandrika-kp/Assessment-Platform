const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const finite = Number.isFinite;
const shown = value => finite(value) ? String(Math.round(value*100)/100) : 'Unavailable';
const color = value => /^#[a-f0-9]{6}$/i.test(value ?? '') ? value : '#416f9c';
const clamp = (value,min,max) => Math.max(min,Math.min(max,finite(value)?value:min));
const text = (x,y,value,anchor='start',fill='#344054') => `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color(fill)}">${esc(value)}</text>`;
const line = (x1,y1,x2,y2,stroke='#d1d9e1') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color(stroke)}"/>`;
function tickValues(min,max,axis) {
  const observed=[...new Set((axis?.ticks??[]).map(tick=>tick.value).filter(finite))].sort((a,b)=>a-b);
  const differences=observed.slice(1).map((value,index)=>value-observed[index]);
  const observedStep=differences.length && differences.every(step=>Math.abs(step-differences[0])<1e-6) ? differences[0] : null;
  const step=axis?.tickInterval || observedStep;
  if(finite(step)&&step>0&&(max-min)/step<=30){
    const values=[];for(let value=Math.ceil(min/step)*step;value<=max+1e-8;value+=step)values.push(Number(value.toFixed(8)));
    return values;
  }
  return Array.from({length:6},(_,i)=>min+(max-min)*i/5);
}
const date = value => value != null && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : 'Not recorded';
export const supportedConfigurationCharts = new Set(['vertical_bar','horizontal_bar','stacked_bar','line','multi_line',
  'horizontal_stacked_bar','distribution','multi_panel_horizontal_bar','quadrant_scatter','categorical_status_cards',
  'horizontal_marker_profile','diverging_horizontal_bar']);

export function configurationChartHtml(chart) {
  const heading = chart.title || chart.type.replaceAll('_',' ');
  const start = `<figure class="chart-panel" data-configuration-chart="${esc(chart.id)}" data-chart-type="${esc(chart.type)}" style="max-width:${clamp(chart.widthPt,190,760)}pt"><figcaption>${esc(heading)}</figcaption>`;
  if (chart.status !== 'resolved_draft' || !supportedConfigurationCharts.has(chart.type)) {
    return `${start}<div class="chart-empty"><span class="empty-symbol" aria-hidden="true">—</span><strong>Chart unavailable</strong><p>The data needed to display this chart is not yet configured.</p><details><summary>View details</summary><p>${esc(chart.reason || 'This plot type is not supported.')}</p></details></div></figure>`;
  }
  const series = chart.resolvedSeries;
  const width = clamp(chart.widthPt,350,760), height = clamp(chart.heightPt,190,430);
  const left=62,right=width-24,top=24,bottom=height-50,pw=right-left,ph=bottom-top;
  const {minimum:min,maximum:max}=chart.domain;
  const x=value=>left+(value-min)/(max-min)*pw;
  const y=value=>bottom-(value-min)/(max-min)*ph;
  const horizontal=['horizontal_bar','horizontal_stacked_bar','multi_panel_horizontal_bar','horizontal_marker_profile','diverging_horizontal_bar','distribution'].includes(chart.type);
  let marks='';
  const ticks=tickValues(min,max,horizontal?chart.xAxis:chart.yAxis);
  if (!['quadrant_scatter','categorical_status_cards'].includes(chart.type)) {
    marks += horizontal ? ticks.map(value=>line(x(value),top,x(value),bottom)+text(x(value),bottom+18,shown(value),'middle')).join('')
      : ticks.map(value=>line(left,y(value),right,y(value))+text(left-8,y(value)+4,shown(value),'end')).join('');
    marks += line(left,top,left,bottom,chart.axisColour)+line(left,bottom,right,bottom,chart.axisColour);
    for (const band of chart.resolvedBands ?? []) {
      const from=Math.max(min,band.from),to=Math.min(max,band.to); if(from>=to) continue;
      marks+=horizontal ? `<rect x="${x(from)}" y="${top}" width="${x(to)-x(from)}" height="${ph}" fill="${color(band.colour)}" opacity="0.18"/>`
        : `<rect x="${left}" y="${y(to)}" width="${pw}" height="${y(from)-y(to)}" fill="${color(band.colour)}" opacity="0.18"/>`;
    }
  }
  if (chart.type==='line'||chart.type==='multi_line') {
    const timestamps=series.flatMap(item=>item.binding.points.map(point=>Date.parse(point.date))).filter(finite);
    const earliest=Math.min(...timestamps),latest=Math.max(...timestamps);
    if(!timestamps.length) return `${start}<p class="unavailable">No dated scores are available.</p></figure>`;
    const timeX=stamp=>earliest===latest ? left+pw/2 : left+(stamp-earliest)/(latest-earliest)*pw;
    for(const item of series){
      let path='',connected=false;
      for(const point of item.binding.points){
        const stamp=Date.parse(point.date),value=point.value;
        if(!finite(stamp)||!finite(value)||value<min||value>max){connected=false;continue;}
        const px=timeX(stamp),py=y(value);
        path+=`${connected?'L':'M'}${px},${py} `;connected=true;
        marks+=`<circle cx="${px}" cy="${py}" r="4" fill="${color(item.colour)}"><title>${esc(item.label||item.binding.label)}: ${shown(value)} · ${esc(date(point.date))}</title></circle>`;
      }
      marks+=`<path d="${path}" stroke="${color(item.colour)}" fill="none" stroke-width="2"/>`;
    }
    marks+=text(left,bottom+20,date(earliest))+text(right,bottom+20,earliest===latest?'Single completed visit':date(latest),'end');
  } else if (['vertical_bar','horizontal_bar','multi_panel_horizontal_bar','horizontal_marker_profile','diverging_horizontal_bar'].includes(chart.type)) {
    series.forEach((item,index)=>{
      const value=item.binding.value,baseline=Math.max(min,Math.min(max,0));
      if(horizontal){
        const cy=top+ph*(index+.5)/series.length,thickness=Math.min(28,ph/series.length*.65);
        if(chart.type==='horizontal_marker_profile') marks+=`<circle cx="${x(value)}" cy="${cy}" r="5" fill="${color(item.colour)}"/>`;
        else marks+=`<rect x="${Math.min(x(baseline),x(value))}" y="${cy-thickness/2}" width="${Math.abs(x(value)-x(baseline))}" height="${thickness}" fill="${color(item.colour)}"/>`;
        marks+=text(left-8,cy+4,index+1,'end')+text(Math.min(right-4,x(value)+8),cy-9,shown(value));
        if(chart.type==='diverging_horizontal_bar') marks+=line(x(baseline),top,x(baseline),bottom,'#44566b');
      }else{
        const pos=finite(item.categoryPosition)?clamp(item.categoryPosition,0.05,.95):(index+.5)/series.length;
        const cx=left+pw*pos,thickness=clamp(item.barThicknessPt,12,Math.max(12,pw/series.length*.65));
        marks+=`<rect x="${cx-thickness/2}" y="${Math.min(y(value),y(baseline))}" width="${thickness}" height="${Math.abs(y(value)-y(baseline))}" fill="${color(item.colour)}"/>`;
        marks+=text(cx,y(value)-7,shown(value),'middle')+text(cx,bottom+18,index+1,'middle');
      }
    });
  } else if(chart.type==='stacked_bar'||chart.type==='horizontal_stacked_bar') {
    const groups=[...Map.groupBy(series,item=>item.stackGroup).values()];
    groups.forEach((items,index)=>{let total=0;for(const item of items){
      const next=total+item.binding.value;
      if(horizontal){const cy=top+ph*(index+.5)/groups.length,t=Math.min(28,ph/groups.length*.65);
        marks+=`<rect x="${x(total)}" y="${cy-t/2}" width="${x(next)-x(total)}" height="${t}" fill="${color(item.colour)}"/>`;
      }else{const cx=left+pw*(finite(item.categoryPosition)?clamp(item.categoryPosition,.05,.95):(index+.5)/groups.length),t=Math.min(50,pw/groups.length*.65);
        marks+=`<rect x="${cx-t/2}" y="${y(next)}" width="${t}" height="${y(total)-y(next)}" fill="${color(item.colour)}"/>`;
      }total=next;
    }});
  } else if(chart.type==='distribution') {
    const curves=chart.resolvedReferenceDistributions??[];
    const peak=Math.max(...curves.flatMap(curve=>curve.points.map(point=>point[1])));
    if(!finite(peak)||peak<=0) return `${start}<p class="unavailable">Reference distribution values are unavailable.</p></figure>`;
    for(const curve of curves){
      const points=curve.points.filter(point=>point.length===2&&point.every(finite)&&point[0]>=min&&point[0]<=max&&point[1]>=0);
      marks+=`<polyline points="${points.map(([value,density])=>`${x(value)},${bottom-density/peak*ph}`).join(' ')}" fill="none" stroke="${color(curve.colour)}" stroke-width="2"/>`;
    }
    for(const item of series) marks+=line(x(item.binding.value),top,x(item.binding.value),bottom,item.colour);
  } else if(chart.type==='quadrant_scatter') {
    const a=series.find(item=>item.binding.id===chart.xMetricId).binding,b=series.find(item=>item.binding.id===chart.yMetricId).binding;
    const sx=v=>left+(v-a.minimum)/(a.maximum-a.minimum)*pw,sy=v=>bottom-(v-b.minimum)/(b.maximum-b.minimum)*ph;
    marks+=line(left,bottom,right,bottom,'#44566b')+line(left,top,left,bottom,'#44566b');
    if(finite(chart.xAxis?.splitAt))marks+=line(sx(chart.xAxis.splitAt),top,sx(chart.xAxis.splitAt),bottom);
    if(finite(chart.yAxis?.splitAt))marks+=line(left,sy(chart.yAxis.splitAt),right,sy(chart.yAxis.splitAt));
    marks+=`<circle cx="${sx(a.value)}" cy="${sy(b.value)}" r="6" fill="${color(series[0].colour)}"/>`;
    marks+=text(left,bottom+20,shown(a.minimum))+text(right,bottom+20,shown(a.maximum),'end');
  } else if(chart.type==='categorical_status_cards') {
    const selected=series[0].binding.value;
    return `${start}<div class="status-cards">${chart.categories.map(category=>`<div class="status-card ${category.value===selected?'selected':''}">${esc(category.label)}${category.value===selected?' — selected':''}</div>`).join('')}</div></figure>`;
  }
  if(chart.xAxis?.title)marks+=text(left+pw/2,height-5,chart.xAxis.title,'middle',chart.axisColour);
  if(chart.yAxis?.title)marks+=`<text transform="translate(12 ${top+ph/2}) rotate(-90)" text-anchor="middle" fill="${color(chart.axisColour)}">${esc(chart.yAxis.title)}</text>`;
  const legend=series.map((item,index)=>`<span><i style="background:${color(item.colour)}"></i>${index+1}. ${esc(item.label||item.binding.label)}: ${shown(item.binding.value)}</span>`).join('');
  const missing=chart.unresolvedSeries?.length?`<p class="unavailable">Not plotted: ${esc([...new Set(chart.unresolvedSeries.map(item=>item.label||item.id))].join(', '))}. The required score mapping is unavailable.</p>`:'';
  return `${start}<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(heading)}"><title>${esc(heading)}</title>${marks}</svg><div class="legend">${legend}</div>${missing}</figure>`;
}

const responseTable = rows => `<table class="responses" aria-label="Assessment responses"><thead><tr><th>Item</th><th>Question</th><th>Selected response</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(row.order??row.id)}</td><td>${esc(row.text)}</td><td>${esc(row.value)}</td></tr>`).join('')}</tbody></table>`;
const scoresTable = rows => `<table aria-label="Recorded assessment scores"><thead><tr><th>Measure</th><th>Score</th><th>Range</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(row.label||row.id)}</td><td>${shown(row.value)}</td><td>${shown(row.minimum)}–${shown(row.maximum)}</td></tr>`).join('')}</tbody></table>`;
function tableHtml(table,report) {
  if(table.type==='patient_metadata')return `<table><tbody><tr><th>Patient</th><td>${esc(report.patient)}</td></tr><tr><th>Completed</th><td>${esc(date(report.completedAt))}</td></tr></tbody></table>`;
  if(table.responseRows.length)return responseTable(table.responseRows);
  if(table.scoreRows.length)return scoresTable(table.scoreRows);
  return `<p class="unavailable">${esc(table.type.replaceAll('_',' '))}: table values are not available in this configuration.</p>`;
}

export function configurationReportHtml(report,{printControls=true}={}) {
  const model=report.configurationLayout;
  if(!model)throw new Error('A configuration report model is required.');
  const seenResponses=new Set();
  const sheets=model.pages.map((page,index)=>{
    const elements=[...page.charts.map(value=>({type:'chart',value})),...page.tables.map(value=>({type:'table',value})),
      ...page.sections.filter(section=>!page.charts.some(chart=>chart.title===section.title)).map(value=>({type:'section',value}))]
      .sort((a,b)=>a.value.bboxPt[1]-b.value.bboxPt[1]||a.value.bboxPt[0]-b.value.bboxPt[0]);
    const rendered=[];
    for(let i=0;i<elements.length;i++){
      const {type,value}=elements[i];
      if(type==='chart' && elements[i+1]?.type==='chart'){
        const next=elements[i+1].value;
        if(Math.abs(value.bboxPt[1]-next.bboxPt[1])<20 && value.bboxPt[2]<=next.bboxPt[0]){
          rendered.push(`<div class="chart-row"><div>${configurationChartHtml(value)}</div><div>${configurationChartHtml(next)}</div></div>`);
          i++;continue;
        }
      }
      const elementHtml=()=>{
      if(type==='section')return `<h2 style="font-size:${clamp(value.style?.fontSizePt,9,20)}pt;color:${color(value.style?.colour)}">${esc(value.title)}</h2>`;
      if(type==='table'){value.responseRows.forEach(row=>seenResponses.add(row.id));return tableHtml(value,report);}
      return configurationChartHtml(value);
      };
      rendered.push(elementHtml());
    }
    const content=rendered.join('');
    return `<section id="report-page-${index+1}" class="report-page" data-source-page="${esc(page.pageId)}" style="--source-width:${clamp(page.widthPt,300,1600)}pt;--source-height:${clamp(page.heightPt,300,1800)}pt">
      <div class="page-heading"><span class="eyebrow">Assessment detail</span><span class="page-index">${String(index+1).padStart(2,'0')}</span></div>
      ${content||'<p class="muted">No structured content is available for this report section.</p>'}<footer><span>OpenMind · ${esc(model.title)}</span><span>Section ${index+1}</span></footer></section>`;
  });
  const remainder=report.responses.filter(response=>!seenResponses.has(response.id));
  const metrics=report.metrics ?? [];
  const cards=metrics.map(metric=>`<article class="metric-card"><h3>${esc(metric.label||metric.id)}</h3><p class="metric-value">${shown(metric.value)}</p><p class="metric-range">${finite(metric.minimum)&&finite(metric.maximum)?`Range ${shown(metric.minimum)}–${shown(metric.maximum)}`:'Range not recorded'}</p></article>`).join('');
  const overview=`<section class="report-page overview" id="overview" aria-labelledby="report-title">
    <header class="report-header"><div class="brand"><span class="brand-mark" aria-hidden="true">O</span>OpenMind<span class="brand-divider"></span><span class="eyebrow">Assessment report</span></div><span class="draft-badge">Draft</span></header>
    <h1 id="report-title">${esc(model.title)}</h1><p class="report-subtitle">Individual assessment results</p>
    <dl class="patient-grid"><div><dt>Patient</dt><dd>${esc(report.patient||'Not recorded')}</dd></div><div><dt>Completed · UTC</dt><dd>${esc(date(report.completedAt))}</dd></div><div><dt>Responses recorded</dt><dd>${report.responses.length}</dd></div></dl>
    <div class="section-heading"><h2>Score overview</h2><span>Recorded results</span></div>
    <div class="metric-grid">${cards||'<p class="muted">No scores have been recorded for this assessment.</p>'}</div>
    <aside class="draft"><strong>Draft report</strong><p>Scoring and layout validation remain incomplete. Some charts or tables may be unavailable. This report is not a diagnosis.</p></aside>
  </section>`;
  const summary=`<section class="report-page supplemental" id="recorded-results"><div class="page-heading"><span class="eyebrow">Assessment record</span></div><h2>Recorded results</h2>${scoresTable(metrics)}
    ${remainder.length?`<h2>Item responses</h2>${responseTable(remainder)}`:''}
    <aside class="report-notes"><h2>About this report</h2><p>Results reflect the recorded responses. Charts use the assessment’s stored report configuration. Unavailable chart values and interpretations are not estimated.</p>
    ${model.documentSelectionRequiresReview?'<p>This assessment has more than one source layout. The selected layout still requires review.</p>':''}
    <details class="version"><summary>Report version details</summary><p>Configuration: ${esc(report.configuration.versionId)}<br>Definition: ${esc(report.definitionVersionId)}</p></details></aside>
    <footer><span>OpenMind · Assessment report</span><span>End of report</span></footer></section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(model.title)} | OpenMind</title><style>
  ${reportStyles}
  </style></head><body>${printControls?`<a class="skip-link" href="#overview">Skip to report</a><nav class="toolbar" aria-label="Report actions"><a class="back-link" href="/?view=reports&amp;patient=${encodeURIComponent(report.patientId||report.patient)}">← Back to reports</a><span class="toolbar-label">Assessment report</span><a class="download-link" href="/api/definition-sessions/${encodeURIComponent(report.id)}/report.pdf">Download PDF <span aria-hidden="true">↓</span></a></nav>`:''}<div class="report-workspace">${printControls?`<nav class="report-nav" aria-label="Report contents"><p class="eyebrow">In this report</p><a href="#overview">Score overview</a>${model.pages.map((_,i)=>`<a href="#report-page-${i+1}">Assessment detail <span>${String(i+1).padStart(2,'0')}</span></a>`).join('')}<a href="#recorded-results">Assessment record</a><p class="nav-note">Confidential<br>Patient assessment information</p></nav>`:''}<main class="report-document">${overview}${sheets.join('')}${summary}</main></div></body></html>`;
}

const reportStyles = `
:root{color-scheme:light;--ink:#182b3b;--muted:#526578;--accent:#166e73;--border:#dbe4e9;--paper:#fff}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:90px}body{margin:0;background:#f0f4f6;color:var(--ink);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}a{color:var(--accent)}a:focus-visible,summary:focus-visible{outline:3px solid #167b83;outline-offset:4px}h1,h2,h3,p{margin-top:0}h1{font-size:30px;line-height:1.22;letter-spacing:-.8px;margin:28px 0 8px;overflow-wrap:anywhere}h2{font-size:17px;line-height:1.4;margin:26px 0 14px;font-weight:650;break-after:avoid}h3{font-size:13px;font-weight:550;line-height:1.5}p{margin-bottom:12px}.muted{color:var(--muted)}.eyebrow{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;font-weight:700;color:var(--muted)}
.toolbar{height:72px;background:#fff;border-bottom:1px solid var(--border);padding:0 36px;display:flex;align-items:center;gap:24px;position:sticky;top:0;z-index:5}.toolbar a{text-decoration:none;font-size:13px;font-weight:600}.toolbar-label{color:var(--muted);font-size:12px;border-left:1px solid var(--border);padding-left:24px}.toolbar .download-link{margin-left:auto;background:var(--ink);color:#fff;border-radius:7px;padding:10px 18px;display:flex;gap:20px}.toolbar a:hover{opacity:.8}.skip-link{position:fixed;top:-80px;left:16px;padding:10px;background:white;z-index:10}.skip-link:focus{top:8px}
.report-workspace{max-width:1160px;margin:32px auto 64px;padding:0 24px;display:flex;gap:32px;align-items:flex-start}.report-nav{width:190px;flex-shrink:0;position:sticky;top:104px;max-height:calc(100vh - 128px);overflow:auto}.report-nav a{display:flex;justify-content:space-between;padding:10px 12px;border-radius:6px;text-decoration:none;font-size:12px;color:var(--muted);margin:3px 0}.report-nav a:first-of-type{background:#e0ecee;color:#155e63;font-weight:650}.report-nav a:hover{background:#e5ecef}.report-nav a span{font-size:10px}.nav-note{border-top:1px solid var(--border);margin-top:24px;padding:18px 12px;color:var(--muted);font-size:11px}.report-document{width:100%;min-width:0;max-width:840px}.report-page{background:var(--paper);border:1px solid var(--border);border-radius:12px;padding:32px 36px;margin:0 0 24px;box-shadow:0 3px 12px #21374905;overflow-wrap:anywhere;scroll-margin-top:90px}.overview{border-top:4px solid var(--accent)}.report-header{display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{display:flex;gap:8px;align-items:center;font-size:17px;font-weight:650}.brand-mark{display:grid;place-items:center;background:var(--accent);color:white;width:27px;height:27px;border-radius:8px;font-size:18px}.brand-divider{height:18px;width:1px;background:var(--border);margin:0 8px}.draft-badge{border:1px solid #e1d0a8;color:#79571b;border-radius:20px;font-size:10px;font-weight:650;padding:3px 10px}.report-subtitle{color:var(--muted);font-size:13px}.patient-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:20px;margin:24px 0 28px;padding:20px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}dt{color:var(--muted);font-size:11px;margin-bottom:5px}dd{font-size:13px;font-weight:600;margin:0;overflow-wrap:anywhere}.section-heading{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.section-heading h2{margin-top:0}.section-heading>span{color:var(--muted);font-size:11px}.metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px}.metric-card{padding:18px;border:1px solid #d8e6e7;background:#f5faf9;border-radius:8px;break-inside:avoid}.metric-card h3{margin-bottom:10px;color:#39575c}.metric-value{font-size:30px;line-height:1.2;letter-spacing:-1px;font-weight:650;color:#145b60;margin-bottom:6px}.metric-range{font-size:11px;color:var(--muted);margin:0}.draft{display:flex;gap:12px;align-items:baseline;background:#fbf8ef;border:1px solid #ede3cd;border-radius:7px;padding:12px 14px;margin-top:24px;font-size:11px;color:#6b5730}.draft strong{white-space:nowrap}.draft p{margin:0}.page-heading{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:14px;margin-bottom:20px}.page-index{font-size:11px;color:var(--muted)}
figure{margin:18px 0;break-inside:avoid;width:100%;min-width:0}.chart-panel{padding:18px 16px;border:1px solid var(--border);border-radius:8px;background:white}figcaption{font-size:14px;font-weight:650;text-align:left;margin:0 0 16px;line-height:1.4}svg{display:block;width:100%;height:auto;max-height:440px;font:11px Arial,sans-serif;overflow:visible}.legend{display:flex;gap:8px 16px;flex-wrap:wrap;font-size:11px;margin-top:14px;color:var(--muted)}.legend span{display:inline-flex;align-items:baseline}.legend i{flex-shrink:0;display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}.chart-row{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}.chart-row>div{min-width:0}.chart-empty{text-align:center;background:#f7f9fa;border-radius:6px;padding:22px 18px;color:var(--muted);font-size:12px}.empty-symbol{display:block;font-size:24px;color:#8296a3;margin-bottom:6px}.chart-empty strong{display:block;color:#435a6b;font-size:13px}.chart-empty p{margin:6px 0}.chart-empty details{margin-top:12px;font-size:11px}.chart-empty summary{cursor:pointer;list-style-position:inside}.unavailable{font-size:11px;color:#6b5730;background:#fbf8ef;border-radius:6px;padding:12px}.status-cards{display:flex;gap:10px;flex-wrap:wrap}.status-card{padding:15px;border:1px solid var(--border);border-radius:6px}.selected{background:#e6f1ef;border:2px solid var(--accent)}
table{width:100%;border-collapse:collapse;margin:14px 0 24px;font-size:12px;table-layout:fixed}th,td{padding:11px 12px;text-align:left;vertical-align:top;overflow-wrap:anywhere;border-bottom:1px solid var(--border)}th{background:#f0f5f7;color:#455e6c;font-size:11px;font-weight:650}tbody tr:nth-child(even){background:#fafcfd}tr{break-inside:avoid}thead{display:table-header-group}.responses th:nth-child(1){width:9%}.responses th:nth-child(2){width:59%}.responses th:nth-child(3){width:32%}.responses td:first-child{color:var(--muted);font-variant-numeric:tabular-nums}.report-notes{margin-top:28px;padding-top:4px;border-top:1px solid var(--border);font-size:12px;color:var(--muted)}.version{font-size:10px;overflow-wrap:anywhere;margin-top:16px}.version summary{cursor:pointer}.version p{margin-top:10px}footer{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--border);padding-top:14px;margin-top:28px;color:var(--muted);font-size:10px}
@page{size:A4;margin:12mm 0}@media print{html{scroll-padding:0}body{background:white;font-size:10pt}.toolbar,.report-nav,.skip-link{display:none!important}.report-workspace{display:block;max-width:none;margin:0;padding:0}.report-document{margin:0;width:210mm;max-width:none}.report-page{border:0;border-radius:0;box-shadow:none;margin:0;min-height:0;padding:4mm 14mm;break-after:page}.report-page:last-child{break-after:auto}.overview{border-top:3px solid var(--accent);break-after:page;padding-top:7mm;padding-bottom:8mm}.report-header{break-inside:avoid}h1{font-size:22pt}.patient-grid{break-inside:avoid}.metric-card{padding:12px}.metric-value{font-size:24pt}.draft{break-inside:avoid}.chart-panel{padding:12px;break-inside:avoid}table{font-size:9pt}th,td{padding:7px 8px}figure{margin:12px 0}.chart-empty{padding:14px}.report-notes{break-inside:avoid}footer{break-inside:avoid}.version{display:block}}
@media(max-width:1000px){.report-nav{display:none}.report-workspace{max-width:880px;margin-top:24px}}@media(max-width:600px){.toolbar{padding:0 16px;height:62px;gap:12px}.toolbar-label{display:none}.toolbar .download-link{padding:8px 12px}.report-workspace{padding:0 12px;margin-top:16px}.report-page{padding:22px 18px;border-radius:9px;margin-bottom:16px}h1{font-size:24px}.brand .eyebrow,.brand-divider{display:none}.patient-grid{grid-template-columns:1fr 1fr;gap:16px}.patient-grid>div:first-child{grid-column:1/-1}.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.metric-card{padding:14px}.metric-value{font-size:26px}.chart-row{grid-template-columns:1fr}.chart-panel{padding:14px 10px}.draft{display:block}.draft strong{display:block;margin-bottom:4px}th,td{padding:8px 5px;font-size:11px}.responses th:nth-child(2){width:53%}.responses th:nth-child(3){width:38%}.section-heading>span{display:none}footer{font-size:9px}.report-header{gap:8px}.legend{font-size:10px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`;
