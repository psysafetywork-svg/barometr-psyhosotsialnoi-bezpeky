import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const localHtml=fs.readFileSync(new URL('../local/index.html',import.meta.url),'utf8');
const publicHtml=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');

function executableScripts(html){
  return [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .filter(match=>!/type="application\/octet-stream"/.test(match[0]))
    .map(match=>match[1]);
}

function loadLocalPortal(){
  const listeners=new Map(),storage=new Map(),app={innerHTML:''};
  const document={
    querySelector(selector){return selector==='#app'?app:null},
    querySelectorAll(){return []},
    getElementById(){return null},
    addEventListener(type,handler){const previous=listeners.get(type);listeners.set(type,previous?(...args)=>{previous(...args);return handler(...args)}:handler)},
    createElement(){return {click(){},remove(){},setAttribute(){},style:{}}},
    body:{appendChild(){}},
  };
  const context=vm.createContext({
    console,document,
    window:{scrollTo(){},print(){}},
    localStorage:{
      getItem(key){return storage.has(key)?storage.get(key):null},
      setItem(key,value){storage.set(key,String(value))},
      removeItem(key){storage.delete(key)},
    },
    alert(){},confirm(){return true},
    Blob,URL,TextEncoder,TextDecoder,Response,DecompressionStream,
    setTimeout,clearTimeout,Date,Math,JSON,Intl,Uint8Array,ArrayBuffer,DataView,
  });
  const source=executableScripts(localHtml).at(-1)+`
    globalThis.__portal={
      SURVEY_ITEMS,ROLE_QUESTION,P_LIST,P,M,COMBO64,FINE_ITEMS,ACTION_LIB,THEMATIC_LIB,P38_TEXT,SITUATIONAL_HYPOTHESIS,
      parseCSV,parseResponseValue,RESPONSE_SCALE,isProblemSurveyItem,compareSurveyPercent,validateTableRows,aggregateSource,calculatePResults,
      fmtPct,weatherStatus,boundaryFlag,mapStatusBadge,weatherMapHtml,managementSignal,comboTemplate,hasWeakSituationalPractice,selectedActions,attentionAspects,actualResultModel,buildReportHtml,planXlsxBytes,profileV45ActionGroups,
      normalizeResearch,safeResearchClone,validateBackupResearch,currentPlan,planRows,canDashboard,load,save,STORE,
      barometerRuntimeInput,barometerSemanticInterpretation,barometerStateForCodes,barometerSemanticModuleMarkup,barometerSemanticActionCards,barometerV2AspectsMarkup,
      validateEnvironmentValues,validatePeriodDates,
      setState(value){S=value},getState(){return S},render,studyProgress,
    };
  `;
  vm.runInContext(source,context,{filename:'local/index.html'});
  return {api:context.__portal,listeners,app,storage,document};
}

const portal=loadLocalPortal();



function research({periods,plan=[]}={}){
  const defaultPeriod={
    id:'period-1',label:'Період 1',start:'2026-01-01',end:'2026-01-31',envs:[],
    checkup:{answers:{},notes:{},done:false,asOfDate:'2026-01-31',schemaVersion:'checkup-2026-09-20-final'},
  };
  const list=periods||[defaultPeriod];
  return {company:'Тестова компанія',owner:'Власник',current:list[0].id,periods:list,plan};
}

function setSurveyIssueScenario(code,{checkupOverrides={}}={}){
  const source=portal.api.SURVEY_ITEMS.find(item=>item.code===code)?.source;
  const rows=Array.from({length:40},(_,index)=>{
    const isManager=index<20;
    const answers=Object.fromEntries(portal.api.SURVEY_ITEMS.map(item=>[item.code,item.source==='E'||isManager?5:null]));
    if(source==='E'||isManager)answers[code]=1;
    return {isManager,answers};
  });
  const eResult=portal.api.aggregateSource(rows,'E',40);
  const lResult=portal.api.aggregateSource(rows.filter(row=>row.isManager),'L',20);
  const checkupAnswers={...Object.fromEntries(portal.api.P_LIST.map(item=>[item.code,'full'])),...checkupOverrides};
  const environment={id:'env-issue',name:'Синтетичне середовище',emp:40,man:20,invE:40,invL:20,survey:{ok:true,e:40,l:20,results:{e:eResult,l:lResult}}};
  const r=research();
  r.periods[0].envs=[environment];
  r.periods[0].checkup={answers:checkupAnswers,notes:{},done:true,asOfDate:'2026-01-31',schemaVersion:'checkup-2026-09-20-final'};
  r.periods[0].checkup.results=portal.api.calculatePResults(r.periods[0].checkup);
  portal.api.setState({screen:'dash',r,env:environment.id,module:1,modal:null,demo:false,returnResearch:null});
  return {r,environment};
}

function surveyRows(source,count,{answer=5,overrides={}}={}){
  const answers=Object.fromEntries(portal.api.SURVEY_ITEMS
    .filter(item=>item.source===source)
    .map(item=>[item.code,overrides[item.code]??answer]));
  return Array.from({length:count},(_,index)=>({answers:Object.fromEntries(Object.entries(answers)
    .map(([code,value])=>[code,Array.isArray(value)?value[index]??answer:value]))}));
}

function moduleRows(source,count,moduleId,answerAt){
  const codes=portal.api.SURVEY_ITEMS.filter(item=>item.source===source&&item.module===moduleId).map(item=>item.code);
  return Array.from({length:count},(_,respondent)=>({
    answers:Object.fromEntries(codes.map((code,index)=>[code,answerAt(respondent,index)]))
  }));
}

function setRuntimeScenario({eCount=20,lCount=10,eAnswer=5,lAnswer=5,eOverrides={},lOverrides={},pOverrides={}}={}){
  const eResult=portal.api.aggregateSource(surveyRows('E',eCount,{answer:eAnswer,overrides:eOverrides}),'E');
  const lResult=portal.api.aggregateSource(surveyRows('L',lCount,{answer:lAnswer,overrides:lOverrides}),'L');
  const checkupAnswers={...Object.fromEntries(portal.api.P_LIST.map(item=>[item.code,'full'])),...pOverrides};
  const environment={id:'env-runtime',name:'Синтетичне середовище',emp:eCount,man:lCount,invE:eCount,invL:lCount,
    survey:{ok:true,e:eCount,l:lCount,results:{e:eResult,l:lResult}}};
  const r=research();
  r.periods[0].envs=[environment];
  r.periods[0].checkup={answers:checkupAnswers,notes:{},done:true,asOfDate:'2026-01-31',schemaVersion:'checkup-2026-09-20-final'};
  r.periods[0].checkup.results=portal.api.calculatePResults(r.periods[0].checkup);
  portal.api.setState({screen:'dash',r,env:environment.id,module:1,modal:null,demo:false,returnResearch:null});
  return {eResult,lResult,environment};
}

test('all executable scripts parse',()=>{
  for(const [name,html] of [['local/index.html',localHtml],['index.html',publicHtml]]){
    executableScripts(html).forEach((source,index)=>assert.doesNotThrow(()=>new Function(source),`${name}, script ${index+1}`));
  }
});

test('synthetic import accepts 2,400 E responses and 1,200 L responses',()=>{
  const {SURVEY_ITEMS,ROLE_QUESTION}=portal.api;
  const headers=[ROLE_QUESTION,...SURVEY_ITEMS.map(item=>`${item.code} ${item.text}`)];
  const rows=Array.from({length:2400},(_,index)=>{
    const manager=index<1200;
    return [manager?'Так':'Ні',...SURVEY_ITEMS.map(item=>item.source==='E'||manager?'5':'')];
  });
  const csv=[headers,...rows].map(row=>row.join('\t')).join('\n');
  const validated=portal.api.validateTableRows(portal.api.parseCSV(csv),'synthetic-2400.csv');
  assert.equal(validated.errors.length,0);
  assert.equal(validated.total,2400);
  assert.equal(validated.managers,1200);
  assert.ok(validated.warnings.some(message=>message.includes('однакову відповідь у всіх 35 твердженнях E')));
  const employee=portal.api.aggregateSource(validated.rows,'E',2400);
  const manager=portal.api.aggregateSource(validated.rows.filter(row=>row.isManager),'L',1200);
  assert.equal(employee.totalResponses,2400);
  assert.equal(manager.totalResponses,1200);
  assert.ok(Object.values(employee.modules).every(module=>module.status==='Ясно'));
  assert.ok(Object.values(manager.modules).every(module=>module.status==='Ясно'));
});

test('a complete 2,400-response route produces seven results, a report, and an XLSX plan',()=>{
  const answers=Object.fromEntries(portal.api.SURVEY_ITEMS.map(item=>[item.code,5]));
  const rows=Array.from({length:2400},(_,index)=>({isManager:index<1200,answers}));
  const eResult=portal.api.aggregateSource(rows,'E',2400);
  const lResult=portal.api.aggregateSource(rows.filter(row=>row.isManager),'L',1200);
  const checkupAnswers=Object.fromEntries(portal.api.P_LIST.map(item=>[item.code,'full']));
  const environment={id:'env-2400',name:'Синтетичне середовище',emp:2400,man:1200,invE:2400,invL:1200,survey:{ok:true,e:2400,l:1200,results:{e:eResult,l:lResult}}};
  const r=research({plan:[{id:'action-1',periodId:'period-1',envId:'env-2400',module:'Модуль',aspect:'Аспект',action:'Дія',description:'Опис дії',priority:'Середній',status:'Не розпочато'}]});
  r.periods[0].envs=[environment];
  r.periods[0].checkup={answers:checkupAnswers,notes:{},done:true,asOfDate:'2026-01-31',schemaVersion:'checkup-2026-09-20-final'};
  r.periods[0].checkup.results=portal.api.calculatePResults(r.periods[0].checkup);
  portal.api.setState({screen:'dash',r,env:'env-2400',module:1,modal:null,demo:false,returnResearch:null});

  const results=portal.api.actualResultModel();
  assert.equal(results.length,7);
  assert.ok(results.every(item=>item.e==='Ясно'&&item.l==='Ясно'&&item.p==='Ясно'));
  const report=portal.api.buildReportHtml(environment);
  assert.match(report,/Детальні результати за модулями/);
  assert.doesNotMatch(report,/Що уточнити/);
  assert.match(report,/за доступними твердженнями модуля сприятливі/);
  assert.match(report,/<th[^>]*>Організаційний чекап<small>6 практик у модулі<\/small><\/th>/);
  assert.doesNotMatch(report,/<th>Організаційні практики<\/th>/);
  const xlsx=portal.api.planXlsxBytes(portal.api.planRows());
  assert.equal(xlsx[0],0x50);
  assert.equal(xlsx[1],0x4b);
  assert.ok(xlsx.length>1000);
});

test('respondent-based E profiles give every valid person equal weight',()=>{
  const rows=moduleRows('E',20,1,(respondent,index)=>respondent<15?5:index<3?1:'NA');
  const result=portal.api.aggregateSource(rows,'E'),module=result.modules[1];
  assert.equal(module.favorable,75);
  assert.equal(module.neutral,0);
  assert.equal(module.unfavorable,25);
  assert.equal(module.status,'Хмарно');
  assert.equal(module.masked,false);
  assert.equal(result.items.E04.favorable,100);
  assert.equal(result.items.E01.favorable,75);
});

test('E needs three applicable answers per person and L needs two',()=>{
  for(const [source,count,validItems,insufficientItems] of [['E',20,3,2],['L',10,2,1]]){
    const enough=portal.api.aggregateSource(moduleRows(source,count,1,(_,index)=>index<validItems?5:'NA'),source);
    assert.equal(enough.modules[1].status,'Ясно');
    const tooFew=portal.api.aggregateSource(moduleRows(source,count,1,(_,index)=>index<insufficientItems?5:'NA'),source);
    assert.equal(tooFew.modules[1].status,'Туман');
    assert.match(tooFew.modules[1].qualityReasons.join(' '),/недостатньо застосовних даних для надійної інтерпретації модуля/);
  }
});

test('module profile minimum is half the E or L respondents, subject to the floor',()=>{
  for(const [source,total,minimum] of [['E',30,15],['E',20,10],['L',15,8],['L',10,5]]){
    const make=valid=>portal.api.aggregateSource(moduleRows(source,total,1,(respondent)=>respondent<valid?5:'NA'),source);
    assert.equal(make(minimum).modules[1].status,'Ясно');
    const below=make(minimum-1);
    assert.equal(below.eligible,true);
    assert.equal(below.modules[1].status,'Туман');
    assert.equal(below.modules[1].favorable,null);
  }
});

test('module status can use respondent profiles even when no item meets its separate minimum',()=>{
  const rows=moduleRows('E',30,1,(respondent,index)=>
    respondent<15&&[respondent%5,(respondent+1)%5,(respondent+2)%5].includes(index)?5:'NA');
  const result=portal.api.aggregateSource(rows,'E');
  assert.equal(result.modules[1].status,'Ясно');
  assert.equal(result.modules[1].usableItems,0);
  assert.equal(result.items.E01.adequate,false);
  assert.equal(result.items.E01.applicable,9);
  assert.equal(result.problems.length,0);
});

test('scenario A: 24 favorable, 3 neutral and 3 unfavorable full E profiles are Ясно',()=>{
  const rows=moduleRows('E',30,1,(respondent)=>respondent<24?5:respondent<27?3:1);
  const result=portal.api.aggregateSource(rows,'E'),module=result.modules[1];
  assert.equal(module.favorable,80);
  assert.equal(module.neutral,10);
  assert.equal(module.unfavorable,10);
  assert.equal(module.status,'Ясно');
  assert.equal(module.masked,false);
});

test('scenario B: a sufficiently answered problem item masks nominal Ясно',()=>{
  const rows=moduleRows('E',30,1,(respondent,index)=>index<4?5:respondent<15?1:'NA');
  const result=portal.api.aggregateSource(rows,'E'),module=result.modules[1],item=result.items.E05;
  assert.equal(module.favorable,90);
  assert.equal(module.neutral,0);
  assert.equal(module.unfavorable,10);
  assert.equal(item.applicable,15);
  assert.equal(item.adequate,true);
  assert.equal(item.favorable,0);
  assert.equal(item.unfavorable,100);
  assert.equal(module.status,'Хмарно');
  assert.equal(module.masked,true);
  assert.match(portal.api.mapStatusBadge(module.status,'E',1,{e:result}),/☁ Хмарно \(Результат окремого твердження знизив статус\)/);
});

test('scenario C: two half-applicable problem items give 80/0/20 and Хмарно',()=>{
  const rows=moduleRows('E',30,1,(respondent,index)=>index<3?5:respondent<15?1:'NA');
  const result=portal.api.aggregateSource(rows,'E'),module=result.modules[1];
  assert.equal(module.favorable,80);
  assert.equal(module.neutral,0);
  assert.equal(module.unfavorable,20);
  assert.equal(module.status,'Хмарно');
  assert.equal(module.masked,false);
  assert.deepEqual(Array.from(result.problems,item=>item.code).sort(),['E04','E05']);
});

test('report uses final semantic action wording when E and P support an action',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E16:1},pOverrides:{P19:'partial'}});
  const report=portal.api.buildReportHtml(environment);
  assert.match(report,/На що звернути увагу/);
  assert.match(report,/Рекомендовані організаційні дії/);
  assert.match(report,/визначити критерії оплати й преміювання/);
  assert.match(report,/критерії оцінювання, оплати й заохочень/);
  assert.match(report,/чи однаково застосовують критерії оцінювання роботи у схожих ситуаціях/);
});

test('P40 follow-up renders immediately after selecting not implemented',()=>{
  const r=research();
  portal.api.setState({screen:'checkup',r,env:null,module:7,modal:null,demo:false,returnResearch:null});
  portal.api.render();
  portal.listeners.get('change')({target:{type:'radio',name:'P40',value:'no',dataset:{}}});
  assert.match(portal.app.innerHTML,/Уточнення для P40/);
  assert.match(portal.app.innerHTML,/Так, ризик виявлено/);
});

test('P40 follow-up records applicability for each environment and survives normalization and backup',()=>{
  const r=research();
  r.periods[0].envs=[{id:'office',name:'Офіс',survey:{}},{id:'service',name:'Сервіс',survey:{}}];
  r.periods[0].checkup.answers.P40='no';
  portal.api.setState({screen:'checkup',r,env:null,module:7,modal:null,demo:false,returnResearch:null});
  portal.listeners.get('change')({target:{type:'radio',name:'p40Risk',value:'confirmed',dataset:{}}});
  assert.match(portal.app.innerHTML,/Актуальність ризику для кожного робочого середовища/);
  assert.match(portal.app.innerHTML,/data-p40-env="office"/);
  assert.match(portal.app.innerHTML,/data-p40-env="service"/);
  const change=portal.listeners.get('change');
  change({target:{type:'radio',name:'p40Environment-office',value:'confirmed',dataset:{p40Env:'office'}}});
  change({target:{type:'radio',name:'p40Environment-service',value:'not_confirmed',dataset:{p40Env:'service'}}});
  const cp=r.periods[0].checkup;
  assert.equal(cp.p40Risk,'confirmed');
  assert.equal(cp.p40ApplicabilityByEnvironment.office,'confirmed');
  assert.equal(cp.p40ApplicabilityByEnvironment.service,'not_confirmed');
  const restored=JSON.parse(JSON.stringify(r));
  assert.equal(portal.api.validateBackupResearch(restored),true);
  portal.api.normalizeResearch(restored);
  assert.equal(restored.periods[0].checkup.p40ApplicabilityByEnvironment.service,'not_confirmed');
  const legacy=research();
  legacy.periods[0].envs=r.periods[0].envs;
  legacy.periods[0].checkup={answers:{P40:'no'},p40Risk:'confirmed',done:true};
  portal.api.normalizeResearch(legacy);
  assert.equal(Object.keys(legacy.periods[0].checkup.p40ApplicabilityByEnvironment).length,0);
  change({target:{type:'radio',name:'p40Risk',value:'not_confirmed',dataset:{}}});
  assert.equal(Object.keys(cp.p40ApplicabilityByEnvironment).length,0);
});

test('survey weather thresholds, badges and problem-item safeguard follow final E/L rules',()=>{
  const scenarios=[
    [85,13,'Ясно'],
    [82,16,'Хмарно'],
    [75,15,'Хмарно'],
    [74,14,'Хмарно'],
    [68,8,'Хмарно'],
    [60,30,'Буря'],
    [60,20,'Хмарно'],
    [55,20,'Хмарно'],
    [54,20,'Хмарно'],
    [52,18,'Хмарно'],
    [50,10,'Хмарно'],
    [45,30,'Буря'],
  ];
  for(const [favorable,unfavorable,status] of scenarios)assert.equal(portal.api.weatherStatus(favorable,unfavorable),status);
  for(const [favorable,neutral,unfavorable,status] of [
    [85,2,13,'Ясно'],[82,2,16,'Хмарно'],[75,10,15,'Хмарно'],
    [74,12,14,'Хмарно'],[68,24,8,'Хмарно'],[60,10,30,'Буря'],
    [60,20,20,'Хмарно'],[55,25,20,'Хмарно'],[54,26,20,'Хмарно'],
    [50,40,10,'Хмарно'],[45,25,30,'Буря']
  ]){assert.equal(favorable+neutral+unfavorable,100);assert.equal(portal.api.weatherStatus(favorable,unfavorable),status)}
  assert.equal(portal.api.weatherStatus(0,0),'Хмарно');
  assert.equal(portal.api.weatherStatus(55,20),'Хмарно');
  assert.equal(portal.api.weatherStatus(55,30),'Буря');
  assert.equal(portal.api.fmtPct(54.545),'54,5%');
  assert.equal(portal.api.weatherStatus(75,14.999),'Ясно');
  assert.equal(portal.api.weatherStatus(75,15),'Хмарно');

  assert.equal(portal.api.boundaryFlag('Буря',60,30,false),'Буря біля межі з Хмарно');
  assert.equal(portal.api.boundaryFlag('Хмарно',54,20,false),null);
  assert.equal(portal.api.boundaryFlag('Хмарно',60,26,false),'Хмарно біля межі з Бурею');
  assert.equal(portal.api.boundaryFlag('Хмарно',74,14,false),'Хмарно біля межі з Ясно');

  const sr={e:{modules:{
    1:{favorable:85,neutral:2,unfavorable:13,masked:false,borderline:null},
    2:{favorable:82,neutral:2,unfavorable:16,masked:false,borderline:null},
    3:{favorable:68,neutral:24,unfavorable:8,masked:false,borderline:null},
    4:{favorable:60,neutral:10,unfavorable:30,masked:false,borderline:'Буря біля межі з Хмарно'},
    5:{favorable:90,neutral:5,unfavorable:5,masked:true,borderline:null},
    6:{favorable:null,neutral:null,unfavorable:null,masked:false,borderline:null},
  }}};
  const clearBadge=portal.api.mapStatusBadge('Ясно','E',1,sr);
  const cloudyUnfBadge=portal.api.mapStatusBadge('Хмарно','E',2,sr);
  const cloudyNeutralBadge=portal.api.mapStatusBadge('Хмарно','E',3,sr);
  const stormBadge=portal.api.mapStatusBadge('Буря','E',4,sr);
  const maskedBadge=portal.api.mapStatusBadge('Хмарно','E',5,sr);
  const fogBadge=portal.api.mapStatusBadge('Туман','E',6,sr);
  assert.match(clearBadge,/Ясно \(85% сприятл\.\)/);
  assert.match(cloudyUnfBadge,/Хмарно \(16% неспр\. відп\.\)/);
  assert.match(cloudyNeutralBadge,/Хмарно \(24% нейтр\.\)/);
  assert.match(stormBadge,/Буря \(30% неспр\. відп\.\)/);
  assert.doesNotMatch(stormBadge,/\(\d+(?:[,.]\d+)?% сприятл\.\)/);
  assert.match(maskedBadge,/Хмарно \(Результат окремого твердження знизив статус\)/);
  assert.match(fogBadge,/Туман \(недостатньо даних\)/);

  const answers=()=>Object.fromEntries(portal.api.SURVEY_ITEMS.filter(item=>item.source==='E').map(item=>[item.code,5]));
  const rows=Array.from({length:20},()=>({isManager:false,answers:answers()}));
  for(let index=0;index<10;index++)rows[index].answers.E01=3;
  const result=portal.api.aggregateSource(rows,'E');
  assert.equal(result.items.E01.favorable,50);
  assert.equal(result.items.E01.unfavorable,0);
  assert.equal(result.items.E01.status,'Хмарно');
  assert.ok(result.problems.some(item=>item.code==='E01'));
  assert.equal(result.modules[1].status,'Хмарно');
  assert.equal(result.modules[1].masked,true);

  setRuntimeScenario();
  const map=portal.api.weatherMapHtml([{m:1,e:'Ясно',l:'Буря',p:'Ясно'}],{survey:{results:{
    e:{totalResponses:20,modules:{1:{favorable:85,neutral:2,unfavorable:13,masked:false,borderline:null}}},
    l:{totalResponses:11,detailAllowed:true,modules:{1:{favorable:60.1,neutral:9.9,unfavorable:30,masked:false,borderline:'Буря біля межі з Хмарно'}}}
  }}});
  assert.match(map,/pf-status-2">Буря<\/b>.*?Сприятливі – 60,1%, Нейтральні – 9,9%, Несприятливі – 30%/);
  assert.match(map,/<span>85<\/span><span>2<\/span><span>13<\/span>/);
  assert.match(map,/<span>60,1<\/span><span>9,9<\/span><span>30<\/span>/);
  assert.doesNotMatch(map,/біля межі|неокругленими значеннями/);
  assert.match(map,/«Буря» – від 30% несприятливих/);
  assert.doesNotMatch(map,/«Буря»: менше 55% сприятливих/);
  assert.match(map,/<th[^>]*>Організаційний чекап<small>6 практик у модулі<\/small><\/th>/);
  assert.doesNotMatch(map,/<th>Організаційні практики<\/th>/);
  assert.match(map,/<details class="notice results-guide">\s*<summary>Як читати результати<\/summary>/);
  assert.match(map,/Смуга показує середні за модулем частки/);
  assert.match(map,/статус змінюється на «Хмарно»/);
});

test('participation labels follow the public calculator before display rounding for both survey groups',()=>{
  const {environment}=setRuntimeScenario();
  environment.invitedTotal=5000;
  environment.invitedManagers=2500;
  environment.survey.results.l.totalResponses=1750;
  const groups=[
    ['e','Участь в опитуванні працівників',5000],
    ['l','Участь керівників із прямими підлеглими',2500],
  ];
  for(const [source,label,invited] of groups){
    for(const [responded,level] of [
      [invited/2-1,'низький'],[invited/2,'помірний'],
      [invited*0.7-1,'помірний'],[invited*0.7,'помірний'],[invited*0.7+1,'високий'],
    ]){
      environment.survey.results[source].totalResponses=responded;
      const map=portal.api.weatherMapHtml([],environment);
      const rate=responded/invited*100;
      const percentage=rate.toLocaleString('uk-UA',{maximumFractionDigits:2})+'%';
      assert.ok(map.includes(`${label}: ${responded} із ${invited} запрошених (${percentage}, ${level} рівень участі).`));
      const group=source==='e'?'працівників':'керівників';
      assert.equal(map.includes(`<summary>Що робити за низької участі ${group}</summary>`),level==='низький');
    }
  }
  environment.survey.results.e.totalResponses=1600;
  environment.survey.results.l.totalResponses=1200;
  const combined=portal.api.weatherMapHtml([],environment);
  assert.equal((combined.match(/class="profile-source-note profile-low-participation-note"/g)||[]).length,1);
  assert.match(combined,/<summary>Що робити за низької участі працівників і керівників<\/summary>/);
  assert.match(combined,/Проведіть окремі групи для працівників і для керівників/);
  environment.survey.results.l.totalResponses=0;
  assert.match(portal.api.weatherMapHtml([],environment),/Від запрошених керівників цього робочого середовища отримано 0 валідних анкет/);
});

test('the 55% item boundary stays separate from storm weather',()=>{
  const rows=(favorable,neutral,unfavorable)=>Array.from({length:20},(_,index)=>({
    answers:Object.fromEntries(portal.api.SURVEY_ITEMS.filter(item=>item.source==='E').map(item=>[
      item.code,item.code==='E01'?(index<favorable?5:index<favorable+neutral?3:1):5,
    ])),
  }));
  const at=portal.api.aggregateSource(rows(11,4,5),'E');
  assert.ok(Math.abs(at.items.E01.favorable-55)<1e-8);
  assert.equal(at.items.E01.unfavorable,25);
  assert.ok(!at.problems.some(item=>item.code==='E01'));
  const below=portal.api.aggregateSource(rows(10,5,5),'E');
  assert.equal(below.items.E01.favorable,50);
  assert.ok(below.problems.some(item=>item.code==='E01'));
  const adverse=portal.api.aggregateSource(rows(11,3,6),'E');
  assert.equal(adverse.items.E01.unfavorable,30);
  assert.ok(adverse.problems.some(item=>item.code==='E01'));
});

test('checkup status rules remain reproducible, including conditional P40',()=>{
  const allFull=Object.fromEntries(portal.api.P_LIST.map(item=>[item.code,'full']));
  assert.ok(Object.values(portal.api.calculatePResults({answers:allFull}).modules).every(module=>module.status==='Ясно'));

  for(const code of ['P04','P13','P15','P16','P21','P28','P31','P36','P38','P42']){
    const module=portal.api.P_LIST.find(item=>item.code===code).module;
    assert.equal(portal.api.calculatePResults({answers:{...allFull,[code]:'no'}}).modules[module].status,'Буря',code);
  }

  const oneOrdinary={...allFull,P01:'no'};
  assert.equal(portal.api.calculatePResults({answers:oneOrdinary}).modules[1].status,'Хмарно');
  assert.equal(portal.api.calculatePResults({answers:{...oneOrdinary,P02:'no'}}).modules[1].status,'Буря');

  const fog={...allFull,P01:'insufficient',P02:'insufficient',P03:'insufficient'};
  assert.equal(portal.api.calculatePResults({answers:fog}).modules[1].status,'Туман');

  const p40={...allFull,P40:'no'};
  assert.equal(portal.api.calculatePResults({answers:p40,p40Risk:'confirmed'}).modules[7].status,'Буря');
  assert.equal(portal.api.calculatePResults({answers:p40,p40Risk:'not_confirmed'}).modules[7].status,'Хмарно');
});

test('P badges explain practices and never show a numerical percentage',()=>{
  for(const [status,expected] of [
    ['Ясно','☀ Ясно (усі практики реалізовані)'],
    ['Хмарно','☁ Хмарно (є окремі прогалини)'],
    ['Буря','🌧 Буря (є суттєва прогалина)'],
    ['Туман','≋ Туман (недостатньо даних)']
  ]){
    const badge=portal.api.mapStatusBadge(status,'P',1);
    assert.ok(badge.includes(expected));
    assert.doesNotMatch(badge,/%|boundary-flag/);
  }
});

test('weather map and report omit visible boundary messages',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E01:1},lOverrides:{L01:1}});
  const rows=portal.api.actualResultModel();
  const map=portal.api.weatherMapHtml(rows,environment);
  const report=portal.api.buildReportHtml(environment);
  for(const markup of [map,report]){
    assert.doesNotMatch(markup,/Ясно біля межі|Хмарно біля межі|Буря біля межі|неокругленими значеннями/);
    assert.doesNotMatch(markup,/<span class="boundary-flag"/);
    assert.match(markup,/Усі 6 реалізовано повністю/);
  }
});

test('public methodology describes the four weather statuses and how results are calculated',()=>{
  const weather=publicHtml.split('<div class="subsection" id="weather">')[1]?.split('id="matrix"')[0];
  assert.ok(weather);
  const tables=Array.from(weather.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g),m=>m[1]);
  assert.equal(tables.length,2);
  for(const table of tables)for(const label of ['Ясно','Хмарно','Буря','Туман'])assert.ok(table.includes(label));
  assert.match(tables[0],/сприятливих відповідей щонайменше 75%, несприятливих менше 15%/i);
  assert.match(tables[0],/несприятливих відповідей щонайменше 30%/i);
  assert.match(tables[0],/Не стосується моєї роботи/);
  assert.match(weather,/потім усереднює ці частки/i);
  assert.match(weather,/сприятливих відповідей менше 55% або несприятливих щонайменше 30%/i);
  assert.match(tables[1],/щонайменше дві будь-які практики або хоча б одну критичну практику/);
  assert.match(weather,/якісний статус без відсотка/);
});

test('all 64 interpretation combinations remain available and recommendations stay capped at three',()=>{
  assert.equal(Object.keys(portal.api.COMBO64).length,64);
  assert.doesNotMatch(JSON.stringify(portal.api.COMBO64),/Організаційний чекап підтверджує/);
  for(const key of Object.keys(portal.api.COMBO64)){
    const [e,l,p]=key.split('|');
    assert.doesNotMatch(portal.api.managementSignal({e,l,p},[]),/\. [а-яіїєґ]/u);
  }
  const r=research();
  portal.api.setState({screen:'dash',r,env:null,module:1,modal:null,demo:true,returnResearch:null});
  for(let moduleId=1;moduleId<=7;moduleId++)assert.ok(portal.api.selectedActions(moduleId).length<=3);
});

test('E16 routes primarily to the new pay-equity thematic recommendation',()=>{
  setSurveyIssueScenario('E16');
  const links=Array.from(portal.api.FINE_ITEMS.E16.links,link=>({target:link.target,role:link.role}));
  assert.deepEqual(links,[
    {target:'THEME:Перевірити обґрунтованість оплати за роботу рівної цінності',role:'primary'},
    {target:'P19',role:'supporting'},
    {target:'P24',role:'conditional'},
  ]);
  const action=portal.api.selectedActions(4)[0];
  assert.equal(action.id,'M4-A1');
  assert.equal(action.title,'Перевірити обґрунтованість оплати за роботу рівної цінності');
  assert.deepEqual(Array.from(action.basis_codes),['E16']);
  for(const term of ["оплати й преміювання","роботу рівної цінності"])assert.ok(action.action.includes(term));
  assert.match(action.check,/Повторне опитування/);;
});

test('E22 routes primarily to the new time-and-pace flexibility recommendation',()=>{
  setSurveyIssueScenario('E22');
  const links=Array.from(portal.api.FINE_ITEMS.E22.links,link=>({target:link.target,role:link.role}));
  assert.deepEqual(links,[
    {target:'THEME:Надати допустиму гнучкість у керуванні часом і темпом роботи',role:'primary'},
    {target:'P32',role:'conditional'},
  ]);
  const action=portal.api.selectedActions(5)[0];
  assert.equal(action.id,'M5-A1');
  assert.equal(action.title,'Забезпечити погоджену гнучкість робочого часу й темпу');
  assert.deepEqual(Array.from(action.basis_codes),['E22']);
  for(const term of ["робочим часом і темпом","вимог безпеки"])assert.ok(action.action.includes(term));
  assert.match(action.check,/Повторне опитування/);;
});

test('E25 uses the feedback recommendation, explains work problem, and keeps P18 non-primary',()=>{
  setSurveyIssueScenario('E25');
  const links=Array.from(portal.api.FINE_ITEMS.E25.links,link=>({target:link.target,role:link.role}));
  assert.deepEqual(links,[
    {target:'THEME:Забезпечити зворотний зв’язок після повідомлення про робочу проблему',role:'primary'},
    {target:'P18',role:'conditional'},
  ]);
  const action=portal.api.selectedActions(5)[0];
  assert.equal(action.id,'M5-A3');
  assert.equal(action.title,'Налагодити зворотний зв’язок після повідомлення про робочу проблему');
  assert.deepEqual(Array.from(action.basis_codes),['E25']);
  for(const term of ["строк відповіді","пояснення рішення","нового строку"])assert.ok(action.action.includes(term));
  assert.match(action.check,/Повторне опитування/);
  const attention=portal.api.attentionAspects(5,{e:'Буря',l:'Ясно',p:'Ясно'}).map(item=>item.topic).join(' ');
  assert.match(attention,/Під “робочою проблемою” мається на увазі ситуація/);
  assert.equal(portal.api.SURVEY_ITEMS.find(item=>item.code==='E25').text,'Коли я повідомляю про робочу проблему, мене інформують про результат її розгляду та рішення щодо подальших дій.');
});

test('L21 routes to P38 and every runtime P38 copy uses the revised wording',()=>{
  const links=Array.from(portal.api.FINE_ITEMS.L21.links,link=>({target:link.target,role:link.role}));
  assert.deepEqual(links,[
    {target:'P38',role:'primary'},
    {target:'P29',role:'supporting'},
  ]);
  const copies=[
    portal.api.P_LIST.find(item=>item.code==='P38')?.text,
    ...Object.values(portal.api.P).flat().filter(item=>item.code==='P38').map(item=>item.text),
  ];
  assert.equal(copies.length,2);
  assert.ok(copies.every(text=>text===portal.api.P38_TEXT));
  assert.equal(portal.api.P38_TEXT,'Компанія регулярно та перед суттєвими змінами в роботі проводить оцінювання для виявлення психосоціальних небезпек і пов’язаних із ними ризиків, а також повторює оцінювання після значущих інцидентів; для пріоритетних ризиків визначає заходи, відповідальних, строки й ресурси та перевіряє результативність вжитих заходів.');
});

test('COMBO64 situation hypothesis appears only with a weak situational practice in that module',()=>{
  setSurveyIssueScenario('E16',{checkupOverrides:{P19:'partial'}});
  assert.equal(portal.api.hasWeakSituationalPractice(4),false);
  const everyday=portal.api.comboTemplate('Ясно','Ясно','Хмарно',4);
  assert.ok(!everyday.hypotheses.includes(portal.api.SITUATIONAL_HYPOTHESIS));
  assert.doesNotMatch(everyday.gap_analysis.join(' '),/ще не стикалися із ситуацією/);

  setSurveyIssueScenario('E34',{checkupOverrides:{P42:'partial'}});
  assert.equal(portal.api.hasWeakSituationalPractice(7),true);
  const situational=portal.api.comboTemplate('Ясно','Ясно','Хмарно',7);
  assert.ok(situational.hypotheses.includes(portal.api.SITUATIONAL_HYPOTHESIS));
  assert.match(situational.gap_analysis.join(' '),/ще не стикалися із ситуацією/);
});

test('manager detail is never retained below ten responses',()=>{
  const managerRows=Array.from({length:9},()=>({answers:Object.fromEntries(portal.api.SURVEY_ITEMS.filter(x=>x.source==='L').map(x=>[x.code,5]))}));
  const result=portal.api.aggregateSource(managerRows,'L',9);
  assert.equal(result.detailAllowed,false);
  assert.equal(result.items,null);
  assert.equal(result.problems.length,0);

  const r=research();
  r.periods[0].envs.push({id:'env-1',name:'Мала група',emp:20,man:9,invE:20,invL:9,survey:{results:{l:{totalResponses:9,items:{L01:{}},problems:[{code:'L01'}]}}}});
  portal.api.normalizeResearch(r);
  assert.equal(r.periods[0].envs[0].survey.results.l.items,null);
  assert.equal(r.periods[0].envs[0].survey.results.l.problems.length,0);
});

test('E=19 has no status or problem items, while E=20 gets a weather status',()=>{
  const below=portal.api.aggregateSource(surveyRows('E',19,{answer:1}),'E');
  assert.equal(below.eligible,false);
  assert.equal(below.detailAllowed,false);
  assert.equal(below.items,null);
  assert.equal(below.problems.length,0);
  assert.ok(Object.values(below.modules).every(module=>module.status===null));
  const atThreshold=portal.api.aggregateSource(surveyRows('E',20),'E');
  assert.equal(atThreshold.eligible,true);
  assert.ok(atThreshold.items);
  assert.ok(Object.values(atThreshold.modules).every(module=>module.status==='Ясно'));
});

test('L=9 has no status or problem items, while L=10 gets a weather status',()=>{
  const below=portal.api.aggregateSource(surveyRows('L',9,{answer:1}),'L');
  assert.equal(below.eligible,false);
  assert.equal(below.detailAllowed,false);
  assert.equal(below.items,null);
  assert.equal(below.problems.length,0);
  assert.ok(Object.values(below.modules).every(module=>module.status===null));
  const atThreshold=portal.api.aggregateSource(surveyRows('L',10),'L');
  assert.equal(atThreshold.eligible,true);
  assert.ok(atThreshold.items);
  assert.ok(Object.values(atThreshold.modules).every(module=>module.status==='Ясно'));
});

test('eligible E and L with too few applicable answers receive Туман, not a sample warning',()=>{
  const {eResult,lResult}=setRuntimeScenario({eAnswer:'NA',lAnswer:'NA'});
  for(const result of [eResult,lResult]){
    assert.equal(result.eligible,true);
    assert.equal(result.problems.length,0);
    assert.ok(Object.values(result.modules).every(module=>module.status==='Туман'));
  }
  const row=portal.api.actualResultModel()[0];
  assert.equal(row.e,'Туман');
  assert.equal(row.l,'Туман');
  const input=portal.api.barometerRuntimeInput();
  assert.equal(input.E.states.E01,'T');
  assert.equal(input.L.states.L01,'T');
});

test('E=19 is excluded from final comparison while valid L and P still produce analysis',()=>{
  const {environment}=setRuntimeScenario({eCount:19,eAnswer:1,lOverrides:{L01:1},pOverrides:{P01:'no'}});
  const rows=portal.api.actualResultModel();
  assert.ok(rows.every(row=>row.e==='Недостатня вибірка'));
  assert.equal(rows[0].l,'Буря');
  assert.equal(rows[0].p,'Хмарно');
  assert.match(portal.api.mapStatusBadge(rows[0].e,'E',1,environment.survey.results),/Статус не розраховується/);
  assert.doesNotMatch(portal.api.mapStatusBadge(rows[0].e,'E',1,environment.survey.results),/Туман/);
  const analysis=portal.api.barometerSemanticInterpretation();
  assert.equal(analysis.input.E.eligible,false);
  assert.equal(analysis.input.E.states.E01,'X');
  assert.equal(analysis.input.L.states.L01,'S');
  assert.equal(analysis.input.P.states.P01,'G');
  assert.equal(analysis.input.branches.E01,'sample');
  assert.equal(analysis.input.branches.L01,'negative');
  assert.ok(!analysis.modules[1].problemCodes.includes('E01'));
  assert.ok(analysis.modules[1].problemCodes.includes('L01'));
  assert.ok(analysis.modules[1].problemCodes.includes('P01'));
  assert.ok(analysis.modules[1].actions.length>0);
  assert.match(analysis.modules[1].dataNotes.join(' '),/Працівники: отримано 19 валідних анкет/);
});

test('L=9 is excluded from final comparison while valid E and P still produce analysis',()=>{
  setRuntimeScenario({lCount:9,lAnswer:1,eOverrides:{E01:1},pOverrides:{P01:'no'}});
  const rows=portal.api.actualResultModel();
  assert.ok(rows.every(row=>row.l==='Недостатня вибірка'));
  assert.equal(rows[0].e,'Хмарно');
  assert.equal(rows[0].p,'Хмарно');
  const analysis=portal.api.barometerSemanticInterpretation();
  assert.equal(analysis.input.L.eligible,false);
  assert.equal(analysis.input.L.states.L01,'X');
  assert.equal(analysis.input.E.states.E01,'S');
  assert.equal(analysis.input.P.states.P01,'G');
  assert.equal(analysis.input.branches.L01,'sample');
  assert.equal(analysis.input.branches.E01,'negative');
  assert.ok(!analysis.modules[1].problemCodes.includes('L01'));
  assert.ok(analysis.modules[1].problemCodes.includes('E01'));
  assert.ok(analysis.modules[1].problemCodes.includes('P01'));
  assert.ok(analysis.modules[1].actions.length>0);
  assert.match(analysis.modules[1].dataNotes.join(' '),/Керівники: отримано 9 валідних анкет/);
});

test('zero manager responses no longer block the final dashboard availability',()=>{
  const r=research();
  const environment={id:'env-1',name:'Середовище',emp:30,man:2,survey:{results:{e:{totalResponses:30},l:{totalResponses:0}}}};
  r.periods[0].envs=[environment];r.periods[0].checkup.done=true;
  portal.api.setState({screen:'home',r,env:null,module:1,modal:null,demo:false,returnResearch:null});
  assert.equal(portal.api.canDashboard(environment),true);
});

test('plan is isolated by period and export contains action description',()=>{
  const p1={id:'p1',label:'Перший',start:'2026-01-01',end:'2026-01-31',envs:[{id:'e1',name:'Офіс',emp:20,man:2,invE:20,invL:2,survey:{}}],checkup:{answers:{},notes:{},done:false}};
  const p2={id:'p2',label:'Другий',start:'2026-02-01',end:'2026-02-28',envs:[],checkup:{answers:{},notes:{},done:false}};
  const r=research({periods:[p1,p2],plan:[
    {id:'a1',periodId:'p1',envId:'e1',module:'Модуль',aspect:'Аспект',action:'Дія 1',description:'Що саме зробити',priority:'Високий',status:'У роботі'},
    {id:'a2',periodId:'p2',module:'Модуль',aspect:'Інший аспект',action:'Дія 2',description:'Інший опис',priority:'Середній',status:'Не розпочато'},
  ]});
  portal.api.setState({screen:'plan',r,env:null,module:1,modal:null,demo:false,returnResearch:null});
  assert.deepEqual(portal.api.currentPlan().map(action=>action.id),['a1']);
  const rows=portal.api.planRows();
  portal.api.render();
  const fields=[...portal.app.innerHTML.matchAll(/<label>([^<]+)<\/label><(?:input|textarea|select) data-f=/g)].map(match=>match[1]);
  assert.equal(fields.length,7);
  assert.deepEqual(Array.from(rows[0]),['Робоче середовище',...fields]);
  assert.equal(rows[1][0],'Офіс');
  assert.equal(rows[1][2],'Що саме зробити');
  assert.equal(rows.length,2);
});

test('Excel sorts saved actions by priority then module without changing their order in the Plan',()=>{
  const {M}=portal.api;
  const labels=['Ручна дія',M[2],M[5],M[1],M[6],M[0],M[2],M[4],M[3],M[1],'Ручна дія'];
  const priorities=['','Середній','Високий','Високий','','Низький','Середній','Низький','Середній','','Високий'];
  const r=research({plan:labels.map((label,index)=>({
    id:'action-'+index,periodId:'period-1',envId:null,
    module:label==='Ручна дія'?'Додано вручну':label,
    action:'Дія '+index,priority:priorities[index],
    status:'Не розпочато'
  }))});
  const state={screen:'plan',r,env:null,module:1,modal:null,demo:false,returnResearch:null};
  portal.api.setState(state);
  const rows=portal.api.planRows().slice(1);
  assert.ok(rows.every(row=>row[0]==='Уся компанія'));
  assert.deepEqual(Array.from(rows,row=>row[1]),[3,2,10,1,6,8,5,7,9,4,0].map(index=>'Дія '+index));
  assert.equal(rows.find(row=>row[1]==='Дія 3')[3],'Високий');
  assert.deepEqual(r.plan.map(card=>card.action),labels.map((_,index)=>'Дія '+index));
  state.planScopePeriod='period-1';state.planScope='manual';
  assert.deepEqual(Array.from(portal.api.planRows().slice(1),row=>row[1]),['Дія 10','Дія 0']);
});

test('legacy plan actions are assigned to the period that owns their environment',()=>{
  const p1={id:'p1',label:'Перший',start:'2026-01-01',end:'2026-01-31',envs:[{id:'e1',name:'Офіс',emp:20,man:0,invE:20,invL:0,survey:{}}],checkup:{answers:{},notes:{},done:false}};
  const p2={id:'p2',label:'Другий',start:'2026-02-01',end:'2026-02-28',envs:[{id:'e2',name:'Склад',emp:20,man:0,invE:20,invL:0,survey:{}}],checkup:{answers:{},notes:{},done:false}};
  const r=research({periods:[p1,p2],plan:[{id:'a1',envId:'e2'}]});
  portal.api.normalizeResearch(r);
  assert.equal(r.plan[0].periodId,'p2');
});

test('backup validation rejects inconsistent structures before replacement',()=>{
  const valid=research();
  assert.equal(portal.api.validateBackupResearch(valid),true);
  const duplicate=research({periods:[valid.periods[0],{...valid.periods[0]}]});
  assert.throws(()=>portal.api.validateBackupResearch(duplicate),/дубльовані ідентифікатори/);
  const badDates=research();badDates.periods[0].end='2025-12-31';
  assert.throws(()=>portal.api.validateBackupResearch(badDates),/не може бути раніше/);
  const badPlan=research({plan:[null]});
  assert.throws(()=>portal.api.validateBackupResearch(badPlan),/некоректний запис/);
});

test('no-manager interpretation removes manager-specific hypotheses and checks',()=>{
  const result=portal.api.comboTemplate('Хмарно','Не застосовується','Буря');
  for(const text of [...result.hypotheses,...result.checks,...result.next_step]){
    assert.doesNotMatch(text,/(керівник|управлінськ|лідер)/i);
  }
});

test('report sentences start with capitals',()=>{
  const text=portal.api.managementSignal({e:'Хмарно',l:'Буря',p:'Хмарно'},[]);
  assert.doesNotMatch(text,/\. [а-яіїєґ]/u);
});

test('environment and period validation rejects inconsistent values',()=>{
  assert.match(portal.api.validateEnvironmentValues(''),/Вкажіть назву робочого середовища/);
  assert.equal(portal.api.validateEnvironmentValues('Офіс'),'');
  assert.match(portal.api.validatePeriodDates('2026-02-02','2026-02-01'),/не може бути раніше/);
});

test('public portal describes the four checkup answers and warns how to protect saved data',()=>{
  for(const answer of ['Реалізовано повністю','Реалізовано частково або нерівномірно','Не реалізовано або не працює','Недостатньо підтверджених даних для оцінювання']){
    assert.ok(publicHtml.includes('<strong>'+answer+'</strong>'));
  }
  assert.match(publicHtml,/виберіть тип файлу «CSV UTF-8»/);
  assert.match(publicHtml,/Барометр не шифрує дані у сховищі браузера та у файлі резервної копії/);
});

function semanticFixture({e={},l={},p={},eEligible=true,lEligible=true,p40Applicable=false,p40Known=false}={}){
  // v45 consumes actual item metrics and practice answers, not v2 state labels alone.
  const metrics=(source,states,total)=>Object.fromEntries(portal.api.SURVEY_ITEMS.filter(x=>x.source===source).map(x=>{
    const state=states[x.code]||'N';return [x.code,{favorable:state==='S'?0:100,unfavorable:state==='S'?100:0,applicable:state==='T'?0:total,na:state==='T'?total:0}];
  }));
  const answers=Object.fromEntries(portal.api.P_LIST.map(x=>[x.code,({G:'no',T:'insufficient',N:'full'})[p[x.code]||'N']]));
  return {E:{eligible:eEligible,total:eEligible?20:19,states:e,metrics:metrics('E',e,20)},L:{eligible:lEligible,total:lEligible?10:9,states:l,metrics:metrics('L',l,10)},P:{states:p,answers,done:true,p40Applicable,p40Known:p40Known||p40Applicable}};
}
test('v45 defines seven modules with four sections and the approved positive conclusion',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture());assert.equal(a.version,'profile-v45-2026-10-26');assert.equal(Object.keys(a.modules).length,7);for(const m of Object.values(a.modules)){for(const key of ['alignment','attention','steps','checks'])assert.ok(Array.isArray(m.sections[key]));assert.match(m.lead,/за доступними твердженнями модуля сприятливі/);assert.equal(m.actions.length,0);}});
test('semantic v2 E-only problem is aspect-specific',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E01:'S'}})),m=a.modules[1];assert.deepEqual(Array.from(m.problemCodes),['E01']);assert.match(m.lead,/Несприятливі відповіді працівників.*не всім зрозумілі їхні робочі обов’язки/);assert.ok(m.actions.some(x=>x.basis_codes.includes('E01')));assert.doesNotMatch(m.lead,/\bякщо\b/i);});
test('semantic v2 alignment names concrete evidence from each available source',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E09:'S'},l:{L06:'S'},p:{P31:'G'}}));assert.ok(a.modules[2].problemCodes.includes('E09'));assert.ok(a.modules[2].problemCodes.includes('L06'));assert.ok(a.modules[6].problemCodes.includes('P31'));assert.match(a.modules[2].lead,/навантаження|ресурс/);assert.match(a.modules[6].lead,/навантаження/);assert.doesNotMatch(a.modules[2].lead,/пов’язаний сигнал у цьому аспекті/i);});
test('semantic v2 visible interpretation avoids banned technical wording',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P08:'G',P16:'G',P33:'G',P34:'G'},l:{L17:'S'}}));const visible=Object.values(a.modules).map(m=>[m.lead,...m.sections.attention,...m.sections.steps.map(x=>x.text)].join(' ')).join(' ');assert.ok(visible.length>100);assert.doesNotMatch(visible,/блокер|ескалац|маршрутизац|управлінська спроможність/i);assert.match(visible,/передає питання за межами своїх повноважень/i);assert.match(visible,/психологічн|професійн.*допомог/i);});
test('semantic v2 L-only problem is retained',()=>{const m=portal.api.barometerSemanticInterpretation(semanticFixture({l:{L01:'S'}})).modules[1];assert.deepEqual(Array.from(m.problemCodes),['L01']);assert.match(m.lead,/Несприятливі відповіді керівників команд.*які рішення вони можуть ухвалювати самостійно/);assert.ok(m.actions.some(x=>x.basis_codes.includes('L01')));});
test('semantic v2 P-only gap is preventive',()=>{const m=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P01:'G'}})).modules[1];assert.deepEqual(Array.from(m.problemCodes),['P01']);assert.match(m.lead,/За організаційним чекапом компанії не реалізовано/);assert.doesNotMatch(m.lead,/Несприятливі відповіді/);assert.ok(m.actions.some(x=>x.basis_codes.includes('P01')));});
test('semantic v2 E problem and favorable company practice retain distinct evidence',()=>{const m=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E01:'S'},p:{P01:'N',P06:'N'}})).modules[1];assert.match(m.lead,/робочі обов’язки.*За організаційним чекапом на рівні компанії/);assert.doesNotMatch(m.lead,/Можливий розрив|розбіжність/);assert.ok(m.actions.some(x=>x.basis_codes.includes('E01')));});
test('P gap A: problematic E remains actionable with favorable L and corporate P',()=>{setRuntimeScenario({eOverrides:{E01:1}});const row=portal.api.actualResultModel()[0],m=portal.api.barometerSemanticInterpretation().modules[1];assert.deepEqual([row.e,row.l,row.p],["Хмарно","Ясно","Ясно"]);assert.match(m.lead,/За організаційним чекапом на рівні компанії/);assert.doesNotMatch(m.lead,/Можливий розрив|розбіжність/);for(const c of ["E01"]){assert.ok(m.problemCodes.includes(c));assert.ok(m.actions.some(x=>x.basis_codes.includes(c)));assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));}assert.doesNotMatch(m.lead,/практика існує лише формально|доведено, що практика|спільну причину встановлено/);});
test('P gap B: problematic L is retained and manager access is checked despite favorable E and P',()=>{setRuntimeScenario({lOverrides:{L01:1}});const row=portal.api.actualResultModel()[0],m=portal.api.barometerSemanticInterpretation().modules[1];assert.deepEqual([row.e,row.l,row.p],["Ясно","Буря","Ясно"]);assert.match(m.lead,/За організаційним чекапом на рівні компанії/);assert.doesNotMatch(m.lead,/Можливий розрив|розбіжність/);for(const c of ["L01"]){assert.ok(m.problemCodes.includes(c));assert.ok(m.actions.some(x=>x.basis_codes.includes(c)));assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));}assert.doesNotMatch(m.lead,/практика існує лише формально|доведено, що практика|спільну причину встановлено/);});
test('P gap C: problematic E and L give a stronger local signal without claiming a proved cause',()=>{setRuntimeScenario({eOverrides:{E01:1},lOverrides:{L01:1}});const row=portal.api.actualResultModel()[0],m=portal.api.barometerSemanticInterpretation().modules[1];assert.deepEqual([row.e,row.l,row.p],["Хмарно","Буря","Ясно"]);assert.match(m.lead,/За організаційним чекапом на рівні компанії/);assert.doesNotMatch(m.lead,/Можливий розрив|розбіжність/);for(const c of ["E01","L01"]){assert.ok(m.problemCodes.includes(c));assert.ok(m.actions.some(x=>x.basis_codes.includes(c)));assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));}assert.doesNotMatch(m.lead,/практика існує лише формально|доведено, що практика|спільну причину встановлено/);});
test('P gap D: one checkup serves two environments and only the weaker environment shows a local gap',()=>{
  setRuntimeScenario();
  const state=portal.api.getState(),checkup=state.r.periods[0].checkup;
  const second={id:'env-second',name:'Друге середовище',emp:20,man:10,invE:20,invL:10,
    survey:{ok:true,e:20,l:10,results:{
      e:portal.api.aggregateSource(surveyRows('E',20,{overrides:{E01:1}}),'E'),
      l:portal.api.aggregateSource(surveyRows('L',10,{overrides:{L01:1}}),'L'),
    }}};
  state.r.periods[0].envs.push(second);
  const firstRow=portal.api.actualResultModel()[0],first=portal.api.barometerSemanticInterpretation();
  portal.api.setState({...state,env:second.id});
  const secondRow=portal.api.actualResultModel()[0],other=portal.api.barometerSemanticInterpretation();
  assert.strictEqual(state.r.periods[0].checkup,checkup);
  assert.equal(firstRow.p,'Ясно');assert.equal(secondRow.p,'Ясно');
  assert.equal(firstRow.e,'Ясно');assert.equal(firstRow.l,'Ясно');
  assert.equal(secondRow.e,'Хмарно');assert.equal(secondRow.l,'Буря');
  assert.equal(JSON.stringify(first.input.P.states),JSON.stringify(other.input.P.states));
  assert.equal(first.modules[1].actions.length,0);
  assert.match(other.modules[1].lead,/Несприятливі відповіді працівників.*Несприятливі відповіді керівників.*За організаційним чекапом на рівні компанії/);
  for(const code of ['E01','L01'])assert.ok(other.modules[1].problemCodes.includes(code));
});
test('P gap at module level: diffuse cloudy E and L remain visible even without a problem item',()=>{
  setRuntimeScenario();
  const state=portal.api.getState(),environment=state.r.periods[0].envs[0];
  for(const [source,count] of [['E',20],['L',10]]){
    const codes=portal.api.SURVEY_ITEMS.filter(item=>item.source===source&&item.module===1).map(item=>item.code);
    const rows=surveyRows(source,count);
    for(let i=0;i<rows.length;i++)if(i>=Math.ceil(count*0.7))rows[i].answers={...rows[i].answers,...Object.fromEntries(codes.map(code=>[code,3]))};
    environment.survey.results[source.toLowerCase()]=portal.api.aggregateSource(rows,source);
  }
  const row=portal.api.actualResultModel()[0],semantic=portal.api.barometerSemanticInterpretation().modules[1];
  assert.equal(row.e,'Хмарно');assert.equal(row.l,'Хмарно');assert.equal(row.p,'Ясно');
  assert.equal(semantic.aspects.length,0);
  assert.equal(semantic.problemCodes.length,0);
  assert.match(semantic.lead,/Частина працівників.*Керівники команд по-різному/);
  assert.ok(semantic.sections.steps.length>0);
  assert.doesNotMatch(semantic.lead,/якість даних обмежує висновок/);
  const cloudyE=environment.survey.results.e,cloudyL=environment.survey.results.l;
  environment.survey.results.l=portal.api.aggregateSource(surveyRows('L',10),'L');
  assert.match(portal.api.barometerSemanticInterpretation().modules[1].lead,/працівників/i);
  environment.survey.results.e=portal.api.aggregateSource(surveyRows('E',20),'E');
  environment.survey.results.l=cloudyL;
  assert.match(portal.api.barometerSemanticInterpretation().modules[1].lead,/Керівники команд по-різному оцінюють/);
  environment.survey.results.e=cloudyE;
});
test('P gap across different aspects: E and L together warrant a module check, not an assumed shared cause',()=>{setRuntimeScenario({eOverrides:{E01:1},lOverrides:{L02:1}});const row=portal.api.actualResultModel()[0],m=portal.api.barometerSemanticInterpretation().modules[1];assert.deepEqual([row.e,row.l,row.p],['Хмарно','Буря','Ясно']);assert.deepEqual(Array.from(m.problemCodes).sort(),['E01','L02']);for(const c of ['E01','L02'])assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));assert.match(m.lead,/За організаційним чекапом на рівні компанії/);assert.doesNotMatch(m.lead,/Можливий розрив|розбіжність/);assert.doesNotMatch(m.lead,/спільну причину встановлено/);});
test('semantic v2 fog does not close active issue',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E01:'T'},l:{L01:'S'}})),m=a.modules[1];assert.equal(a.input.branches.E01,'applicability');assert.match(m.dataNotes.join(' '),/недостатньо застосовних даних/);assert.match(m.lead,/Несприятливі відповіді керівників/);assert.ok(m.actions.some(x=>x.basis_codes.includes('L01')));assert.ok(!m.problemCodes.includes('E01'));});
test('fog-only module retains data-limitation guidance and permits only diagnostic plan actions',()=>{const pOverrides=Object.fromEntries(portal.api.P_LIST.filter(x=>x.module===1).map(x=>[x.code,'insufficient']));const {environment}=setRuntimeScenario({eAnswer:'NA',lAnswer:'NA',pOverrides});const m=portal.api.barometerSemanticInterpretation().modules[1],row=portal.api.actualResultModel()[0];assert.deepEqual([row.e,row.l,row.p],['Туман','Туман','Туман']);assert.equal(m.actions.length,0);assert.match(m.sections.alignment.join(' '),/обрали «Не стосується моєї роботи»/);assert.ok(m.sections.steps.length>0);const markup=portal.api.barometerSemanticModuleMarkup(row);for(const title of ['На що звернути увагу','Рекомендовані організаційні дії','Як перевірити результат'])assert.ok(markup.includes(title));for(const match of markup.matchAll(/data-a="add-routed-action" data-m="1" data-target="([^"]+)"/g))assert.match(match[1],/^M1-PLAN:/);assert.match(portal.api.buildReportHtml(environment),/обрали «Не стосується моєї роботи»/);});
test('a real problem or P gap remains visible beside fog',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E01:'T'},l:{L01:'S'},p:{P01:'G'}})),m=a.modules[1];assert.ok(m.actions.length>0);for(const c of ['L01','P01'])assert.ok(m.problemCodes.includes(c));assert.equal(a.input.branches.E01,'applicability');assert.match(m.dataNotes.join(' '),/недостатньо застосовних даних/);});
test('semantic v2 insufficient E sample is excluded, not fog',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({eEligible:false,l:{L01:'S'},p:{P01:'G'}}));assert.match(a.modules[1].dataNotes.join(' '),/Працівники: отримано 19 валідних анкет/);assert.equal(a.input.branches.E01,'sample');assert.ok(!a.modules[1].problemCodes.includes('E01'));assert.ok(a.modules[1].problemCodes.includes('L01'));});
test('semantic v2 insufficient L sample is excluded, not fog',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({lEligible:false,e:{E01:'S'}}));assert.match(a.modules[1].dataNotes.join(' '),/Керівники: отримано 9 валідних анкет/)});
test('semantic v2 source not measured is not favorable',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E05:'S'}})),m=a.modules[1];assert.ok(m.problemCodes.includes('E05'));const actions=m.actions.filter(x=>x.basis_codes.includes('E05'));assert.ok(actions.length>0);assert.ok(actions.every(x=>x.basis_codes.every(c=>!c.startsWith('L'))));});
test('semantic v2 E20 alone does not trigger M4-A3',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E20:'S'}}));assert.ok(a.modules[4].problemCodes.includes('E20'));assert.ok(a.modules[4].sections.steps.some(x=>x.codes.includes('E20')));assert.ok(!a.actions.some(x=>x.id==='M4-A3'));});
test('semantic v2 E31 recommends confidential reporting and optional anonymous clarification',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E31:'S'}})),m=a.modules[7];assert.ok(m.problemCodes.includes('E31'));assert.match(m.sections.steps.map(x=>x.text).join(' '),/За потреби анонімно уточнити/);assert.match(m.sections.steps.map(x=>x.text).join(' '),/канал для конфіденційних звернень.*поза лінією підпорядкування/);assert.ok(!a.actions.some(x=>['M3-A3','M4-A3','M7-A3'].includes(x.id)));});
test('semantic v2 L16 alone produces narrow manager action',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({l:{L16:'S'}})),x=a.actions.find(x=>x.id==='M6-A1');assert.ok(x);assert.deepEqual(Array.from(x.basis_codes),['L16']);assert.match(x.title,/можливість реагувати/);assert.ok(x.steps.length>=3);assert.ok(x.steps.every(s=>!s.includes('оплати і преміювання')));});
test('semantic v2 L21 alone produces narrow change-risk action',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({l:{L21:'S'}})),x=a.actions.find(x=>x.id==='M7-A2');assert.ok(x);assert.deepEqual(Array.from(x.basis_codes),['L21']);assert.match(x.title,/Залучати керівників/);assert.ok(x.steps.length>=3);assert.ok(x.steps.every(s=>!s.includes('оплати і преміювання')));});
test('semantic v2 P40 requires confirmed applicability',()=>{const no=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P40:'G'},p40Applicable:false}));const clarify=no.actions.find(x=>x.id==='M7-A3');assert.ok(clarify);assert.match(clarify.title,/Уточнити ризик/);assert.equal(clarify.steps.length,1);assert.ok(no.modules[7].sections.steps.some(x=>x.units.includes('P40-CHECK')));const excluded=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P40:'G'},p40Known:true,p40Applicable:false}));assert.ok(!excluded.actions.some(x=>x.id==='M7-A3'));const yes=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P40:'G'},p40Applicable:true})),x=yes.actions.find(x=>x.id==='M7-A3');assert.ok(x);assert.match(x.title,/третіх осіб/);assert.deepEqual(Array.from(x.basis_codes),['P40']);});
test('one corporate P40 result yields local action only where applicability is confirmed',()=>{
  setRuntimeScenario({pOverrides:{P40:'no'}});
  const state=portal.api.getState(),researchState=state.r,cp=researchState.periods[0].checkup;
  const first=researchState.periods[0].envs[0],second={...first,id:'env-second',name:'Інше середовище'};
  researchState.periods[0].envs.push(second);
  cp.p40Risk='confirmed';cp.p40ApplicabilityByEnvironment={[first.id]:'confirmed',[second.id]:'not_confirmed'};
  cp.results=portal.api.calculatePResults(cp);
  const evaluate=environmentId=>{
    portal.api.setState({...state,r:researchState,env:environmentId});
    return {input:portal.api.barometerRuntimeInput(),analysis:portal.api.barometerSemanticInterpretation()};
  };
  const confirmed=evaluate(first.id);
  assert.equal(confirmed.input.P.p40Applicable,true);
  assert.ok(confirmed.analysis.modules[7].actions.some(action=>action.id==='M7-A3'));
  const notConfirmed=evaluate(second.id);
  assert.equal(notConfirmed.input.P.p40Known,true);
  assert.equal(notConfirmed.input.P.p40Applicable,false);
  assert.ok(!notConfirmed.analysis.modules[7].actions.some(action=>action.id==='M7-A3'));
  assert.ok(!notConfirmed.analysis.modules[7].aspects.some(aspect=>aspect.id==='M7-C3'));
  assert.ok(!notConfirmed.analysis.modules[7].sections.steps.some(x=>x.codes.includes('P40')));
  assert.doesNotMatch(notConfirmed.analysis.modules[7].lead,/якість даних обмежує висновок/);
  delete cp.p40ApplicabilityByEnvironment[second.id];
  const missing=evaluate(second.id);
  assert.equal(missing.input.P.p40Applicable,false);
  assert.equal(missing.input.P.p40Known,false);
  const clarify=missing.analysis.modules[7].actions.find(action=>action.id==='M7-A3');
  assert.ok(clarify);assert.match(clarify.title,/Уточнити ризик/);assert.equal(clarify.steps.length,1);
  assert.ok(missing.analysis.modules[7].sections.steps.some(x=>x.units.includes('P40-CHECK')));
  assert.match(missing.analysis.modules[7].sections.checks.map(x=>x.text).join(' '),/актуальність ризику для цього робочого середовища/);
  cp.p40ApplicabilityByEnvironment[second.id]='needs_check';
  assert.equal(evaluate(second.id).input.P.p40Applicable,false);
  assert.equal(cp.results.modules[7].status,'Буря');
});
test('semantic v2 keeps five active aspects in one module',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E16:'S',E18:'S',E20:'S'},l:{L10:'S',L11:'S'}})),m=a.modules[4];assert.deepEqual(Array.from(m.problemCodes).sort(),['E16','E18','E20','L10','L11']);for(const c of m.problemCodes)assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));});
test('semantic v2 C01 replaces duplicate change actions',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E05:'S',E24:'S'}}));assert.ok(a.actions.some(x=>x.id==='C01'));assert.ok(!a.actions.some(x=>x.id==='M1-A3'));assert.ok(!a.actions.some(x=>x.id==='M5-A3'))});
test('H01 C01 preserves independent emergency action M7-A3',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E05:'S',E24:'S',E34:'S'}}));const ids=a.actions.map(x=>x.id);assert.ok(ids.includes('C01'));assert.ok(ids.includes('M7-A3'),'Do not lose emergency action when merging change actions');assert.ok(!ids.includes('M1-A3'));assert.ok(!ids.includes('M5-A3'))});
test('H01 C01 preserves other independent actions as well',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E05:'S',E24:'S',E16:'S',E34:'S'}}));const ids=a.actions.map(x=>x.id);assert.ok(ids.includes('C01'));assert.ok(ids.includes('M4-A1'),'Do not lose fairness action');assert.ok(ids.includes('M7-A3'),'Do not lose emergency action');assert.ok(!ids.includes('M1-A3'));assert.ok(!ids.includes('M5-A3'))});
test('semantic v2 adaptive M4-A1 shows only relevant E17 steps',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E17:'S'}})),x=a.actions.find(x=>x.id==='M4-A1');assert.ok(x);assert.ok(x.steps.some(s=>/який внесок залишається непоміченим/.test(s)));assert.ok(!x.steps.some(s=>/оплати й преміювання|роботу рівної цінності/.test(s)))});
test('semantic v2 P35 and P36 keep their action subsets separate',()=>{const p35=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P35:'G'}})).actions.find(x=>x.id==='M6-A3');assert.ok(p35);assert.ok(!p35.steps.some(s=>/травматич/.test(s)));const p36=portal.api.barometerSemanticInterpretation(semanticFixture({p:{P36:'G'}})).actions.find(x=>x.id==='M6-A3');assert.ok(p36);assert.ok(!p36.steps.some(s=>/тривалої відсутності/.test(s)))});
test('semantic v2 E28 does not add overload steps',()=>{const x=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E28:'S'}})).actions.find(x=>x.id==='M6-A1');assert.ok(x);assert.ok(x.steps.some(s=>/неробочий час/.test(s)));assert.ok(!x.steps.some(s=>/повторюваного надмірного навантаження/.test(s)))});
test('semantic v2 E31 and confirmed P40 stay separate',()=>{const a=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E31:'S'},p:{P40:'G'},p40Applicable:true})),m=a.modules[7];assert.ok(m.problemCodes.includes('E31')&&m.problemCodes.includes('P40'));const e31=m.sections.steps.filter(x=>x.codes.includes('E31'));assert.ok(e31.length);assert.ok(e31.every(x=>!x.codes.includes('P40')));assert.doesNotMatch(e31.map(x=>x.text).join(' '),/клієнт|пасажир|пацієнт/i);const action=a.actions.find(x=>x.id==='M7-A3');assert.ok(action);assert.deepEqual(Array.from(action.basis_codes),['P40']);});
test('semantic v2 action cards use bullets and omit legacy sections',()=>{setRuntimeScenario({eOverrides:{E17:1}});const markup=portal.api.barometerSemanticModuleMarkup(portal.api.actualResultModel()[3]);for(const title of ['На що звернути увагу','Рекомендовані організаційні дії','Як перевірити результат'])assert.ok(markup.includes(title));assert.match(markup,/<ul/);assert.doesNotMatch(markup,/Чому це рекомендовано|Що уточнити/);});
test('module findings, actions and checks retain all evidence for 1, 2 and 5 active issues',()=>{for(const [opts,module,codes] of [[{e:{E01:'S'}},1,['E01']],[{e:{E01:'S',E02:'S'}},1,['E01','E02']],[{e:{E16:'S',E18:'S',E20:'S'},l:{L10:'S',L11:'S'}},4,['E16','E18','E20','L10','L11']]]){const m=portal.api.barometerSemanticInterpretation(semanticFixture(opts)).modules[module];assert.deepEqual(Array.from(m.problemCodes).sort(),codes);for(const key of ['alignment','steps','checks'])assert.ok(m.sections[key].length>0);for(const c of codes)assert.ok(m.sections.steps.some(x=>x.codes.includes(c)));}});
test('v45 visible interpretation contains substantive user text without technical identifiers',()=>{const fixtures=[semanticFixture({e:{E01:'S'}}),semanticFixture({l:{L01:'S'}}),semanticFixture({p:{P01:'G'}}),semanticFixture({e:{E09:'S'},l:{L06:'S'},p:{P31:'G'}}),semanticFixture({e:{E31:'S'}}),semanticFixture({e:{E20:'S'}})];for(const f of fixtures){const visible=Object.values(portal.api.barometerSemanticInterpretation(f).modules).map(m=>[m.lead,...m.sections.attention,...m.sections.steps.map(x=>x.text)].join(' ')).join(' ');assert.ok(visible.length>100);assert.doesNotMatch(visible,/\b(DIRECT|SUPPORT|ROUTE|NOT_MEASURED|AVAILABLE|semantic layer|active code|trigger|source combination)\b/i);}});
test('semantic v2 dynamic signal wording is grammatically integrated',()=>{const mixed=portal.api.barometerSemanticInterpretation(semanticFixture({e:{E01:'S'},l:{L01:'N'},p:{P01:'N',P06:'N'}})).modules[1];assert.match(mixed.lead,/Несприятливі відповіді працівників.*не всім зрозумілі їхні робочі обов’язки/);assert.doesNotMatch(mixed.lead,/За сприятливими відповідями керівників команд/);assert.match(mixed.lead,/введення працівника в роль/);const fog=portal.api.barometerSemanticInterpretation(semanticFixture({l:{L21:'S'},p:{P37:'T'}})).modules[7];const text=[fog.lead,...fog.dataNotes,...fog.sections.steps.map(x=>x.text)].join(' ');assert.match(text,/недостатньо підтверджених даних/i);assert.match(text,/управляти психосоціальними ризиками/i);assert.doesNotMatch(text,/оцінити інтеграція/i);});
test('public portal describes the outputs of the local portal',()=>{
  const outputs=publicHtml.split('id="library-actions"')[1]?.split('</article>')[0];
  assert.ok(outputs);
  for(const title of ['Карта організаційної погоди','Ключові висновки та рекомендації','Як узгоджуються джерела','На що звернути увагу','Рекомендовані організаційні дії','Як перевірити результат']){
    assert.ok(outputs.includes('<strong>'+title+'.</strong>'),title);
  }
});

test('embedded local portal is byte-for-byte synchronized after base64 decoding',()=>{const match=publicHtml.match(/const embeddedLocalPortal = '([A-Za-z0-9+/=]+)';/);assert.ok(match);const decoded=Buffer.from(match[1],'base64'),localBytes=fs.readFileSync(new URL('../local/index.html',import.meta.url));assert.equal(Buffer.compare(decoded,localBytes),0);});

// Corrective patch F01/F02/F03/F04/F06: exercise the final runtime.
for(const boundary of [15,30,55,75])test(`F01 stable comparison on both sides of ${boundary}%`,()=>{
  assert.equal(portal.api.compareSurveyPercent(boundary-1e-7,boundary),-1);
  assert.equal(portal.api.compareSurveyPercent(boundary,boundary),0);
  assert.equal(portal.api.compareSurveyPercent(boundary+1e-7,boundary),1);
  for(const noise of [-1e-12,0,1e-12])assert.equal(portal.api.compareSurveyPercent(boundary+noise,boundary),0);
});
for(const [label,values,expected] of [
  ['15 below',[85,15-1e-7],'Ясно'],['15 exact',[85,14.999999999999995],'Хмарно'],['15 above',[85,15+1e-7],'Хмарно'],
  ['30 below',[70,30-1e-7],'Хмарно'],['30 exact',[70,29.99999999999999],'Буря'],['30 above',[70,30+1e-7],'Буря'],
  ['75 below',[75-1e-7,10],'Хмарно'],['75 exact',[74.99999999999999,10],'Ясно'],['75 above',[75+1e-7,10],'Ясно'],
])test(`F01 weather ${label}`,()=>assert.equal(portal.api.weatherStatus(...values),expected));
for(const [f,u,expected] of [[55-1e-7,10,true],[54.99999999999999,10,false],[55+1e-7,10,false],[70,30-1e-7,false],[70,29.99999999999999,true],[70,30+1e-7,true]])test(`F01 problem item ${f}/${u}`,()=>{
  assert.equal(portal.api.isProblemSurveyItem({adequate:true,favorable:f,unfavorable:u}),expected);
  setRuntimeScenario();
  const source=portal.api.getState().r.periods[0].envs[0].survey.results.e;
  source.items.E01={...source.items.E01,favorable:f,unfavorable:u};
  assert.equal(portal.api.barometerRuntimeInput().E.states.E01,expected?'S':'N');
});
for(const [source,n,negative,status] of [['L',10,9,'Буря'],['L',20,9,'Хмарно'],['E',20,18,'Буря']])test(`F01 respondent profiles ${source} n=${n} negatives=${negative}`,()=>{
  const rows=moduleRows(source,n,1,(r,i)=>i>=3?'NA':r<negative&&i===r%3?1:5);
  const result=portal.api.aggregateSource(rows,source),m=result.modules[1];
  assert.ok(Math.abs(m.unfavorable-negative/n/3*100)<1e-10);
  assert.equal(m.status,status);
  const {environment}=setRuntimeScenario();environment.survey.results[source.toLowerCase()]=result;
  assert.equal(portal.api.actualResultModel()[0][source.toLowerCase()],status);
  assert.ok(portal.api.buildReportHtml(environment).includes(status));
});
for(const [name,overrides,positive,negative,missing] of [
  ['N+NA',{E11:5,E13:'NA'},['E11'],[],['E13']],
  ['S+NA',{E11:1,E13:'NA'},[],['E11'],['E13']],
  ['N+S',{E11:5,E13:1},['E11'],['E13'],[]],
  ['NA+NA',{E11:'NA',E13:'NA'},[],[],['E11','E13']],
  ['direct measured/additional NA',{E11:5,E13:5,E14:'NA'},['E11','E13'],[],[]],
])test(`F02 measured evidence is scoped: ${name}`,()=>{setRuntimeScenario({eOverrides:overrides,lOverrides:{L09:1}});const a=portal.api.barometerSemanticInterpretation(),m=a.modules[3];for(const c of positive){assert.equal(a.input.branches[c],'favorable');assert.ok(!m.problemCodes.includes(c));}for(const c of negative){assert.equal(a.input.branches[c],'negative');assert.ok(m.problemCodes.includes(c));}for(const c of missing){assert.equal(a.input.branches[c],'applicability');assert.ok(!m.problemCodes.includes(c));assert.ok(!m.actions.some(x=>x.basis_codes.includes(c)));}if(missing.length)assert.match(m.sections.alignment.join(' '),/обрали «Не стосується моєї роботи»/);if(overrides.E14==='NA')assert.equal(a.input.branches.E14,'applicability');});
test('F02 partial NA remains visible even with no adverse signals',()=>{const {environment}=setRuntimeScenario({eOverrides:{E13:'NA'}});const a=portal.api.barometerSemanticInterpretation(),m=a.modules[3];assert.equal(a.input.branches.E13,'applicability');assert.ok(!m.problemCodes.includes('E13'));assert.match(m.sections.alignment.join(' '),/обрали «Не стосується моєї роботи»/);assert.match(portal.api.buildReportHtml(environment),/обрали «Не стосується моєї роботи»/);});
for(const [code,id,terms] of [
  ['E09','M2-D1',[/поточне навантаження/,/строк, пріоритет, обсяг або розподіл/]],
  ['E10','M2-D2',[/недавніх рішень/,/ризики/]],
  ['E14','M3-D1',[/конфіденційних розмовах/,/конкретну зміну в роботі команди/]],
  ['L04','M2-D3',[/кількість прямих підлеглих/,/інші робочі обов’язки/]],
  ['L06','M2-D4',[/бюджету, обладнання/,/рішення іншого рівня/]],
  ['L17','M6-D1',[/практичне навчання/,/межами їхньої ролі/]],
  ['L18','M6-D1',[/скерувати працівника/,/межі їхньої ролі/]],
])test(`F03 isolated ${code} has a concrete plan-ready diagnostic action`,async()=>{
  const {environment}=setSurveyIssueScenario(code),a=portal.api.barometerSemanticInterpretation();
  const action=a.actions.find(x=>x.id===id);assert.ok(action);assert.equal(action.variant,'diagnostic');assert.equal(action.planEligible,true);
  for(const term of terms)assert.match(action.action,term);
  assert.ok(portal.api.selectedActions(action.module).find(x=>x.target===id));
  assert.match(portal.api.buildReportHtml(environment),new RegExp(action.title));
  if(code==='E14')assert.ok(!a.actions.some(x=>x.id==='M3-A1'));
  const button={dataset:{a:'add-routed-action',m:String(action.module),target:id},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const plan=portal.api.getState().r.plan;assert.equal(plan.length,1);assert.equal(plan[0].sourceTarget,id);
  const displayed=portal.api.profileV45ActionGroups(a.modules[action.module]).find(group=>group.id===id);
  assert.equal(plan[0].description,displayed.steps.map(({text})=>'• '+text).join('\n'));
  assert.equal(plan[0].priority,'');
  await portal.listeners.get('click')({target:{closest(){return button}}});assert.equal(plan.length,1);
  const saved=JSON.parse([...portal.storage.values()].at(-1));assert.equal(saved.plan[0].sourceTarget,id);
  assert.ok(portal.api.planXlsxBytes(portal.api.planRows()).length>1000);
});
test('F03 L17 and L18 deduplicate and do not duplicate an existing help action',()=>{
  setRuntimeScenario({lOverrides:{L17:1,L18:1}});
  let actions=portal.api.barometerSemanticInterpretation().actions;
  assert.equal(actions.filter(x=>x.id==='M6-D1').length,1);
  assert.deepEqual(Array.from(actions.find(x=>x.id==='M6-D1').basis_codes),['L17','L18']);
  setRuntimeScenario({eOverrides:{E29:1},lOverrides:{L17:1,L18:1}});
  actions=portal.api.barometerSemanticInterpretation().actions;
  assert.ok(actions.some(x=>x.id==='M6-A2'));assert.ok(!actions.some(x=>x.id==='M6-D1'));
});
for(const companion of [null,'E32','P41','L19'])test(`F04 E33 with ${companion||'favorable E32/L19/P41'}`,()=>{
  setRuntimeScenario({eOverrides:{E33:1,...(companion==='E32'?{E32:1}:{})},lOverrides:companion==='L19'?{L19:1}:{},pOverrides:companion==='P41'?{P41:'partial'}:{}});
  const a=portal.api.barometerSemanticInterpretation(),x=a.actions.find(x=>x.id==='M7-A1');
  assert.ok(x);assert.match(x.action,/правила безпеки/);assert.match(x.action,/інструктаж/);assert.match(x.action,/застосувати правила/);
  if(companion){assert.ok(x.basis_codes.includes(companion));assert.match(x.action,/небезпечн|доступн/);}
  else{assert.doesNotMatch(x.action,/небезпечну умову|Оцінити її практичне значення/);assert.match(x.title,/знання правил/);assert.deepEqual(Array.from(x.basis_codes),['E33']);assert.ok(a.modules[7].problemCodes.includes('E33'))}
});
for(let i=0;i<6;i++)test(`F06 current category ${i+1} and numeric equivalent import`,()=>{
  assert.equal(portal.api.parseResponseValue(portal.api.RESPONSE_SCALE[i]),i===5?'NA':i+1);
  for(const value of [String(i+1),i+1])assert.equal(portal.api.parseResponseValue(value),i===5?'NA':i+1);
  const headers=[portal.api.ROLE_QUESTION,...portal.api.SURVEY_ITEMS.map(x=>`${x.code}. ${x.text}`)];
  const table=[headers,['Так',...portal.api.SURVEY_ITEMS.map(()=>portal.api.RESPONSE_SCALE[i])]];
  assert.equal(portal.api.validateTableRows(table,'current.csv').errors.length,0);
});
for(const value of ['Важко відповісти','Не погоджуюся','Погоджуюся','Цілком погоджуюсь','Невідома категорія'])test(`F06 rejects and names ${value}`,()=>{
  assert.equal(portal.api.parseResponseValue(value),undefined);
  const table=[[portal.api.ROLE_QUESTION,...portal.api.SURVEY_ITEMS.map(x=>`${x.code}. ${x.text}`)],['Так',...portal.api.SURVEY_ITEMS.map(x=>x.code==='E01'?value:'5')]];
  const v=portal.api.validateTableRows(table,'legacy.csv');
  assert.ok(v.errors.some(x=>x.includes(value)&&x.includes('шкалі Барометра v1.0')&&x.includes('не перекодовано')));
});
test('F06 blank stays absent, not neutral or NA',()=>{
  assert.equal(portal.api.parseResponseValue(''),null);
  const table=[[portal.api.ROLE_QUESTION,...portal.api.SURVEY_ITEMS.map(x=>`${x.code}. ${x.text}`)],['Ні',...portal.api.SURVEY_ITEMS.map(x=>x.source==='L'?'':x.code==='E01'?'':'5')]];
  const v=portal.api.validateTableRows(table,'blank.csv');assert.ok(v.errors.some(x=>x.includes('E01')&&x.includes('відсутнє')));assert.ok(!v.errors.some(x=>/L\d\d/.test(x)));
});
test('old backup keeps cached weather until source file is reimported',()=>{
  const {environment}=setRuntimeScenario();
  const rows=moduleRows('L',10,1,(r,i)=>r<9&&i===r%3?1:5);
  const result=portal.api.aggregateSource(rows,'L');result.modules[1].status='Хмарно';
  environment.survey.results.l=result;
  const restored=JSON.parse(JSON.stringify(portal.api.getState().r));
  assert.equal(portal.api.validateBackupResearch(restored),true);
  portal.api.normalizeResearch(restored);
  assert.equal(restored.periods[0].envs[0].survey.results.l.modules[1].status,'Хмарно');
  restored.periods[0].envs[0].survey.results.l=portal.api.aggregateSource(rows,'L');
  assert.equal(restored.periods[0].envs[0].survey.results.l.modules[1].status,'Буря');
});

// Continuation QA: exact literals, L partial coverage, and real restore handler.
for(const [f,u,expected] of [[85,15,'Хмарно'],[70,30,'Буря'],[75,10,'Ясно'],[55,10,'Хмарно']])test(`F01 exact literal weather ${f}/${u}`,()=>{
  assert.equal(portal.api.weatherStatus(f,u),expected);
});
test('F01 exact literal 55 is not a problem without 30 unfavorable',()=>{
  assert.equal(portal.api.isProblemSurveyItem({adequate:true,favorable:55,unfavorable:29}),false);
  assert.equal(portal.api.isProblemSurveyItem({adequate:true,favorable:55,unfavorable:30}),true);
});
for(const value of [5,1])test(`F02 L partial NA retains measured L17=${value} and missing L18`,()=>{setRuntimeScenario({lOverrides:{L17:value,L18:'NA'}});const a=portal.api.barometerSemanticInterpretation(),m=a.modules[6];assert.equal(a.input.branches.L18,'applicability');assert.equal(a.input.branches.L17,value===5?'favorable':'negative');assert.match(m.sections.alignment.join(' '),/обрали «Не стосується моєї роботи»/);assert.ok(!m.actions.some(x=>x.basis_codes.includes('L18')));assert.equal(m.problemCodes.includes('L17'),value===1);});
test('existing study load and JSON restore preserve cached status but use current interpretation',async()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E13:'NA'}});
  const rows=moduleRows('L',10,1,(r,i)=>r<9&&i===r%3?1:5);
  environment.survey.results.l=portal.api.aggregateSource(rows,'L');
  environment.survey.results.l.modules[1].status='Хмарно';
  const original=JSON.parse(JSON.stringify(portal.api.getState().r));
  portal.storage.set(portal.api.STORE,JSON.stringify(original));
  const loaded=portal.api.load();
  assert.equal(loaded.periods[0].envs[0].survey.results.l.modules[1].status,'Хмарно');
  const query=portal.document.querySelector;
  portal.document.querySelector=selector=>selector==='#restore-file'?{files:[{text:async()=>JSON.stringify({format:'barometr-backup',data:original})}]}:query(selector);
  try{
    await portal.listeners.get('click')({target:{closest(){return {dataset:{a:'restore-backup'}}}}});
    const restored=portal.api.getState().r;
    const e=restored.periods[0].envs[0];
    assert.equal(e.survey.results.l.modules[1].status,'Хмарно');
    assert.equal(JSON.parse(portal.storage.get(portal.api.STORE)).periods[0].envs[0].survey.results.l.modules[1].status,'Хмарно');
    portal.api.setState({...portal.api.getState(),env:e.id,screen:'dash'});
    assert.equal(portal.api.actualResultModel()[0].l,'Хмарно');
    assert.match(portal.api.barometerSemanticInterpretation().modules[3].sections.alignment.join(' '),/обрали «Не стосується моєї роботи»/);
    e.survey.results.l=portal.api.aggregateSource(rows,'L');
    assert.equal(portal.api.actualResultModel()[0].l,'Буря');
  }finally{portal.document.querySelector=query}
});


// Study progress reads existing state; navigation reuses production handlers.
function progressScenario({envCount=1,imported=0,done=false,modules=0,planCount=0}={}){
  const {environment}=setRuntimeScenario();
  const r=portal.api.getState().r,p=r.periods[0];
  p.envs=Array.from({length:envCount},(_,i)=>({...JSON.parse(JSON.stringify(environment)),id:`progress-${i}`,name:`Середовище ${i+1}`,survey:i<imported?JSON.parse(JSON.stringify(environment.survey)):{} }));
  p.checkup.done=done;
  if(!done){p.checkup.answers=Object.fromEntries(portal.api.P_LIST.filter(x=>x.module<=modules).map(x=>[x.code,'full']));p.checkup.results=null;}
  r.plan=Array.from({length:planCount},(_,i)=>({id:`plan-${i}`,periodId:p.id,envId:p.envs[0]?.id,module:'Модуль',action:'Дія',description:'Опис',status:'Не розпочато'}));
  portal.api.setState({...portal.api.getState(),r,screen:'home',env:null});
  return {r,p,html:portal.api.studyProgress()};
}
function progressStep(html,n){return html.split(`data-step="${n}"`)[1].split('<li class="study-step')[0];}
function progressButton(html,action,id){
  const tags=[...html.matchAll(/<button\b([^>]*)>/g)].map(x=>x[1]);
  const tag=tags.find(x=>x.includes(`data-a="${action}"`)&&(id===undefined||x.includes(`data-id="${id}"`)));
  assert.ok(tag,`visible ${action} ${id||''}`);
  return {dataset:Object.fromEntries([...tag.matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]))};
}
async function clickProgress(html,action,id){const button=progressButton(html,action,id);await portal.listeners.get('click')({target:{closest(){return button}}});}

test('study progress replaces three questions and has five steps without persistent writes',()=>{
  const {r}=progressScenario({envCount:0});const before=JSON.stringify(r),saved=JSON.stringify([...portal.storage]);
  portal.api.render();
  assert.equal((portal.app.innerHTML.match(/class="study-step(?: is-done)?"/g)||[]).length,5);
  assert.doesNotMatch(portal.app.innerHTML,/Що я досліджую\?|Які дані вже є\?|Що мені треба зробити далі\?/);
  assert.match(portal.app.innerHTML,/Ваше дослідження/);assert.match(portal.app.innerHTML,/Робочі середовища/);
  assert.equal(JSON.stringify(r),before);assert.equal(JSON.stringify([...portal.storage]),saved);
  const html=portal.api.studyProgress();assert.match(progressStep(html,1),/aria-current="step"/);
  assert.match(html,/додайте перше робоче середовище/);assert.doesNotMatch(progressStep(html,3),/is-done|✓ Завершено/);
  progressButton(html,'add-env');progressButton(html,'edit-research');progressButton(html,'plan');
});
for(const field of ['company','owner'])test(`study progress settings require ${field}`,()=>{
  const {r}=progressScenario();r[field]=' ';assert.doesNotMatch(progressStep(portal.api.studyProgress(),1),/✓ Завершено/);
});
test('study progress empty checkup and survey remain independently accessible',()=>{
  const {html}=progressScenario();assert.match(progressStep(html,1),/✓ Завершено/);
  assert.match(progressStep(html,2),/Не розпочато/);assert.match(progressStep(html,3),/>Доступно</);
  progressButton(html,'checkup');progressButton(html,'upload','progress-0');progressButton(html,'plan');
  assert.match(progressStep(html,4),/Ще недоступно/);assert.doesNotMatch(progressStep(html,4),/data-a="dash"/);
});
test('study progress partial checkup counts actual complete modules',()=>{
  const {p}=progressScenario();p.checkup.answers=Object.fromEntries([1,2,3].flatMap(m=>portal.api.P[m]).map(x=>[x.code,'full']));
  const html=portal.api.studyProgress();assert.match(progressStep(html,2),/У процесі, 3 із 7 модулів/);
  assert.match(html,/продовжте організаційний чекап. Завершено 3 із 7 модулів/);
});
test('study progress complete checkup offers company results and optional survey import',()=>{
  const {html}=progressScenario({done:true});assert.match(progressStep(html,2),/✓ Завершено/);
  assert.match(progressStep(html,4),/aria-current="step"/);assert.match(progressStep(html,4),/Чекап компанії готовий до перегляду/);progressButton(html,'upload','progress-0');
});
test('study progress survey import before P does not claim results ready',()=>{
  const {html}=progressScenario({imported:1});assert.match(progressStep(html,3),/✓ Завершено/);
  assert.match(progressStep(html,4),/Ще недоступно/);progressButton(html,'upload','progress-0');
});
for(const imported of [1,2,3])test(`study progress shows ${imported} of three independent imports`,()=>{
  const {html}=progressScenario({envCount:3,imported,done:true});
  assert.match(html,new RegExp(`Завантажено дані для ${imported} із 3`));
  assert.match(progressStep(html,3),imported===3?/✓ Завершено/:/У процесі/);
  assert.equal((progressStep(html,3).match(/data-a="upload"/g)||[]).length,3);
  assert.equal((progressStep(html,4).match(/data-a="dash"/g)||[]).length,imported);
  assert.doesNotMatch(progressStep(html,4),/Завершено/);assert.doesNotMatch(progressStep(html,5),/Завершено/);
});
test('study progress import replacement uses correct environment and preserves other data',async()=>{
  const {html,p}=progressScenario({envCount:3,imported:2,done:true});
  const other=JSON.stringify(p.envs[0]);await clickProgress(html,'upload','progress-1');
  assert.equal(portal.api.getState().modal.e.id,'progress-1');
  assert.equal(portal.api.getState().modal.step,1);assert.equal(JSON.stringify(p.envs[0]),other);
});
test('study progress new environment reopens import stage',()=>{
  const {p}=progressScenario({imported:1,done:true});p.envs.push({id:'later',name:'Нове',survey:{}});
  const html=portal.api.studyProgress();assert.match(html,/Завантажено дані для 1 із 2/);
  assert.match(progressStep(html,3),/У процесі/);assert.match(html,/«Нове»/);
});
test('study progress obeys production canDashboard even for insufficient sample',()=>{
  const {p}=progressScenario({envCount:2,imported:1,done:true});
  p.envs[0].survey.results.e=portal.api.aggregateSource(surveyRows('E',5),'E');
  assert.equal(portal.api.canDashboard(p.envs[0]),true);
  const html=portal.api.studyProgress();progressButton(html,'dash','progress-0');
  assert.equal((progressStep(html,4).match(/data-a="dash"/g)||[]).length,1);
  assert.match(progressStep(html,4),/Для профілю середовища завантажте відповіді та завершіть чекап компанії/);
});
test('study progress dashboard buttons select the requested environment',async()=>{
  const {html}=progressScenario({envCount:3,imported:3,done:true});
  for(const id of ['progress-2','progress-0','progress-1']){await clickProgress(html,'dash',id);assert.equal(portal.api.getState().env,id);assert.equal(portal.api.getState().screen,'dash');}
  assert.doesNotMatch(progressStep(portal.api.studyProgress(),4),/Завершено/);
});
for(const planCount of [0,1,4,11])test(`study progress plan ${planCount} has factual count without completion`,async()=>{
  const {html}=progressScenario({planCount});
  assert.match(progressStep(html,5),planCount?new RegExp(`У Плані: ${planCount}`):/>Доступно</);
  assert.doesNotMatch(progressStep(html,5),/Завершено/);await clickProgress(html,'plan');assert.equal(portal.api.getState().screen,'plan');
});
test('study progress follows period switching and persisted restore',async()=>{
  const {r,p}=progressScenario({imported:1,done:true,planCount:4});
  const next={id:'next-period',label:'Новий період',start:'2026-02-01',end:'2026-02-28',envs:[],checkup:{answers:{},notes:{},done:false,schemaVersion:p.checkup.schemaVersion}};
  r.periods.push(next);r.current=next.id;let html=portal.api.studyProgress();
  assert.match(html,/Завантажено дані для 0 із 0/);assert.doesNotMatch(progressStep(html,5),/У Плані:/);
  const button={dataset:{a:'switch-period',id:p.id}};await portal.listeners.get('click')({target:{closest(){return button}}});
  portal.api.save();const loaded=portal.api.load();portal.api.setState({...portal.api.getState(),r:loaded});
  html=portal.api.studyProgress();assert.match(html,/Завантажено дані для 1 із 1/);assert.match(html,/У Плані: 4 дії/);
});
test('study progress safely renders imported environment names',()=>{
  const {p}=progressScenario({imported:1,done:true});p.envs[0].name='<img src=x onerror=alert(1)>';
  const html=portal.api.studyProgress();assert.doesNotMatch(html,/<img src=x/);assert.match(html,/&lt;img/);
});


// Regression cases limited to M02 JSON restore and M03 CSV preamble.
test('M02 validates nested E/L and organizational checkup results',()=>{
  setRuntimeScenario();
  const original=JSON.parse(JSON.stringify(portal.api.getState().r));
  assert.equal(portal.api.validateBackupResearch(original),true);
  const modifications=[
    r=>{r.periods[0].envs[0].survey.results.e.modules=null},
    r=>{r.periods[0].envs[0].survey.results.l.modules={}},
    r=>{r.periods[0].envs[0].survey.results.e.modules[1].favorable=160},
    r=>{r.periods[0].envs[0].survey.results.e.modules[1].status='UNKNOWN'},
    r=>{r.periods[0].envs[0].survey.results.l.totalResponses=-10},
    r=>{r.periods[0].envs[0].survey.results.e.items.E01.naRate=130},
    r=>{r.periods[0].checkup.results.modules=null}
  ];
  for(const modification of modifications){
    const r=JSON.parse(JSON.stringify(original));modification(r);
    assert.throws(()=>portal.api.validateBackupResearch(r),/Некоректні/);
  }
});
test('M02 restore rejects malformed aggregates without changing existing research',async()=>{
  setRuntimeScenario();
  const initial=JSON.parse(JSON.stringify(portal.api.getState().r));
  const corrupted=JSON.parse(JSON.stringify(initial));corrupted.periods[0].envs[0].survey.results.e.modules=null;
  portal.storage.set(portal.api.STORE,JSON.stringify(initial));
  const query=portal.document.querySelector;
  portal.document.querySelector=selector=>selector==='#restore-file'?{files:[{text:async()=>JSON.stringify({format:'barometr-backup',data:corrupted})}]}:query(selector);
  try{
    await portal.listeners.get('click')({target:{closest(){return {dataset:{a:'restore-backup'}}}}});
    assert.equal(portal.storage.get(portal.api.STORE),JSON.stringify(initial));
    assert.equal(portal.api.getState().r.periods[0].envs[0].survey.results.e.modules[1].status,initial.periods[0].envs[0].survey.results.e.modules[1].status);
  }finally{portal.document.querySelector=query}
});
for(const delim of [',',';','\t'])for(const prefix of [[],['Службова інформація'],['Звіт; метадані; період','Експорт, дата, джерело']]){
  test('M03 CSV prefix '+prefix.length+' and delimiter '+JSON.stringify(delim),()=>{
    const cell=x=>{const t=String(x??'');return t.includes(delim)||t.includes('"')||t.includes('\n')?'"'+t.replace(/"/g,'""')+'"':t};
    const headers=[portal.api.ROLE_QUESTION,...portal.api.SURVEY_ITEMS.map(x=>x.code+'. '+x.text)];
    const data=Array.from({length:24},(_,i)=>[i<12?'Так':'Ні',...portal.api.SURVEY_ITEMS.map(x=>x.source==='E'||i<12?'5':'')]);
    const source=[...prefix,headers,...data].map(r=>Array.isArray(r)?r.map(cell).join(delim):r).join('\r\n');
    const result=portal.api.validateTableRows(portal.api.parseCSV(source),'M03-test.csv');
    assert.equal(result.errors.length,0);
    assert.equal(result.total,24);
    assert.equal(result.managers,12);
    assert.equal(result.found.length,56);
  });
}


test('M02 allows legacy checkup results to be migrated instead of rejecting the old schema',()=>{
  setRuntimeScenario();
  const r=JSON.parse(JSON.stringify(portal.api.getState().r));
  r.periods[0].checkup.schemaVersion='legacy-checkup';
  r.periods[0].checkup.results={modules:null};
  assert.equal(portal.api.validateBackupResearch(r),true);
});

test('M02 backup rejects invalid current-schema P values and unknown P codes',()=>{
  setRuntimeScenario();
  const original=JSON.parse(JSON.stringify(portal.api.getState().r));
  for(const [code,value] of [['P01','INVALID'],['P01',42],['P01','yes'],['P99','full']]){
    const invalid=JSON.parse(JSON.stringify(original));
    invalid.periods[0].checkup.answers[code]=value;
    assert.throws(()=>portal.api.validateBackupResearch(invalid),/Некоректні відповіді організаційного чекапу/);
  }
  for(const malformed of [[], 'full']){
    const invalid=JSON.parse(JSON.stringify(original));
    invalid.periods[0].checkup.answers=malformed;
    assert.throws(()=>portal.api.validateBackupResearch(invalid),/Некоректні відповіді організаційного чекапу/);
  }
});
test('M02 backup recognizes every supported current-schema P answer, including partial drafts',()=>{
  setRuntimeScenario();
  const original=JSON.parse(JSON.stringify(portal.api.getState().r));
  for(const choice of ['full','partial','no','insufficient']){
    const valid=JSON.parse(JSON.stringify(original));
    valid.periods[0].checkup.answers.P01=choice;
    assert.equal(portal.api.validateBackupResearch(valid),true);
  }
  const draft=JSON.parse(JSON.stringify(original));
  draft.periods[0].checkup.done=false;
  draft.periods[0].checkup.answers={P01:null,P02:''};
  assert.equal(portal.api.validateBackupResearch(draft),true);
});
test('M02 backup rejects invalid calendar dates in periods and current checkup',()=>{
  setRuntimeScenario();
  const original=JSON.parse(JSON.stringify(portal.api.getState().r));
  for(const date of ['2026-02-30','2025-02-29','2026-13-01','2026-10-32','2026-1-01']){
    for(const field of ['start','end']){
      const invalid=JSON.parse(JSON.stringify(original));
      invalid.periods[0][field]=date;
      assert.throws(()=>portal.api.validateBackupResearch(invalid),/Некоректна календарна дата/);
    }
    const invalid=JSON.parse(JSON.stringify(original));
    invalid.periods[0].checkup.asOfDate=date;
    assert.throws(()=>portal.api.validateBackupResearch(invalid),/Некоректна календарна дата/);
  }
  const leap=JSON.parse(JSON.stringify(original));
  leap.periods[0].start='2024-02-29';
  leap.periods[0].end='2024-03-01';
  assert.equal(portal.api.validateBackupResearch(leap),true);
});
test('M02 restore invalid P answer or date does not change existing research and storage',async()=>{
  setRuntimeScenario();
  const before=JSON.parse(JSON.stringify(portal.api.getState().r));
  const beforeText=JSON.stringify(before),oldQuery=portal.document.querySelector;
  portal.storage.set(portal.api.STORE,beforeText);
  try{
    for(const change of [r=>{r.periods[0].checkup.answers.P01='INVALID'},r=>{r.periods[0].start='2026-02-30'}]){
      const corrupted=JSON.parse(beforeText);change(corrupted);
      portal.document.querySelector=selector=>selector==='#restore-file'?{files:[{text:async()=>JSON.stringify({format:'barometr-backup',data:corrupted})}]}:oldQuery(selector);
      await portal.listeners.get('click')({target:{closest(){return {dataset:{a:'restore-backup'}}}}});
      assert.equal(portal.storage.get(portal.api.STORE),beforeText);
      assert.deepEqual(JSON.parse(JSON.stringify(portal.api.getState().r)),before);
    }
  }finally{portal.document.querySelector=oldQuery}
});
test('M02 keeps legacy schema backup compatible with checkup migration',()=>{
  setRuntimeScenario();
  const valid=JSON.parse(JSON.stringify(portal.api.getState().r));
  valid.periods[0].checkup.schemaVersion='legacy-checkup';
  valid.periods[0].checkup.answers.P01='historical-value';
  assert.equal(portal.api.validateBackupResearch(valid),true);
});

  
// Real Microsoft Forms E20 export truncates the 221-character heading to
// the first 196 characters and three dots. Use synthetic answers only.
function checkTruncatedE20Export(e20Header){
  const items=portal.api.SURVEY_ITEMS;
  const headers=['ID',...items.filter(x=>x.source==='E').map(x=>x.code==='E20'?e20Header:x.text),
    portal.api.ROLE_QUESTION,...items.filter(x=>x.source==='L').map(x=>x.text)];
  const rows=Array.from({length:34},(_,i)=>[String(i+1),...Array(35).fill('4'),
    i<8?'Так':'Ні',...Array(21).fill(i<8?'5':'')]);
  return portal.api.validateTableRows([headers,...rows],'microsoft-forms-export.xlsx');
}
test('F07 shortened Microsoft Forms E20 is uniquely recognized with an audit warning',()=>{
  const e20=portal.api.SURVEY_ITEMS.find(x=>x.code==='E20').text;
  const exported=e20.slice(0,196)+'...';
  assert.equal(exported.length,199);
  const parsed=checkTruncatedE20Export(exported);
  assert.equal(parsed.errors.length,0);
  assert.equal(parsed.total,34);
  assert.equal(parsed.managers,8);
  assert.equal(parsed.found.length,56);
  assert.equal(parsed.warnings.filter(x=>x.includes('E20')).length,1);
});
test('F07 a unicode ellipsis and unchanged full E20 still import correctly',()=>{
  const e20=portal.api.SURVEY_ITEMS.find(x=>x.code==='E20').text;
  for(const heading of [e20,e20.slice(0,196)+'…']){
    const parsed=checkTruncatedE20Export(heading);
    assert.equal(parsed.errors.length,0);
    assert.equal(parsed.found.length,56);
    assert.equal(parsed.warnings.some(x=>x.includes('E20')),heading.endsWith('…'));
  }
});
test('F07 rejects unmarked, short, changed and coded truncated E20 headings',()=>{
  const e20=portal.api.SURVEY_ITEMS.find(x=>x.code==='E20').text;
  for(const [label,heading,expectedError] of [
    ['unmarked',e20.slice(0,196),'Відсутнє твердження E20'],
    ['too short',e20.slice(0,120)+'...','Відсутнє твердження E20'],
    ['changed prefix',e20.slice(0,195)+'х...','Відсутнє твердження E20'],
    ['coded truncation','E20. '+e20.slice(0,196)+'...','Змінено текст твердження E20'],
  ]){
    const parsed=checkTruncatedE20Export(heading);
    assert.ok(parsed.errors.some(error=>error.startsWith(expectedError)),label+' unexpectedly accepted: '+parsed.errors.join('; '));
  }
});

test('profile map and item tables cover all 64 weather combinations in every module',()=>{
  const survey={'Ясно':5,'Хмарно':3,'Буря':1,'Туман':'NA'};
  const practice={'Ясно':'full','Хмарно':'partial','Буря':'no','Туман':'insufficient'};
  for(const [e,eAnswer] of Object.entries(survey)){
    for(const [l,lAnswer] of Object.entries(survey)){
      for(const [p,answer] of Object.entries(practice)){
        const pOverrides=Object.fromEntries(portal.api.P_LIST.map(item=>[item.code,answer]));
        const {environment}=setRuntimeScenario({eAnswer,lAnswer,pOverrides});
        const rows=portal.api.actualResultModel();
        assert.equal(rows.length,7);
        for(const row of rows)assert.deepEqual([row.e,row.l,row.p],[e,l,p]);
        const report=portal.api.buildReportHtml(environment);
        assert.equal((report.match(/class="pf-items"/g)||[]).length,21);
        assert.equal((report.match(/class="pf-status pf-status-/g)||[]).length,21);
        assert.equal((report.match(/class="pf-module module-card/g)||[]).length,7);
        assert.equal((report.match(/class="pf-card pf-followup"/g)||[]).length,1);
        assert.ok(report.indexOf('Повторне опитування й організаційний чекап')>report.indexOf('id="matrix-7"'));
        assert.match(report,/через 6–12 місяців після внесення організаційних змін/);
        for(const code of ['E01','E35','L01','L21','P01','P42'])assert.ok(report.includes('>'+code+'<')||report.includes('>'+code+' '));
      }
    }
  }
});

test('confidential reporting recommendation follows P15 and is shared between modules',()=>{
  const scenarios=[
    ['full','Перевірити, чи працівники можуть знайти канал для конфіденційних звернень'],
    ['partial','З’ясувати, для яких груп працівників або в яких робочих ситуаціях канал для конфіденційних звернень недоступний'],
    ['no','Запровадити канал для конфіденційних звернень поза лінією підпорядкування'],
    ['insufficient','З’ясувати у HR або в особи, відповідальної за розгляд звернень'],
    [undefined,'З’ясувати у HR або в особи, відповідальної за розгляд звернень'],
  ];
  for(const [answer,step] of scenarios){
    for(const eOverrides of [{E15:1},{E31:1},{E15:1,E31:1}]){
      const {environment}=setRuntimeScenario({eOverrides,pOverrides:{P15:answer}});
      const analysis=portal.api.barometerSemanticInterpretation();
      const moduleThree=!!eOverrides.E15||['partial','no'].includes(answer);
      const m3=analysis.modules[3],m7=analysis.modules[7];
      assert.equal(m3.sections.steps.filter(entry=>entry.text.startsWith(step)).length,Number(moduleThree));
      assert.equal(m7.sections.steps.filter(entry=>entry.text.startsWith(step)).length,Number(!moduleThree));
      if(eOverrides.E15)assert.match(m3.lead,/побоювання щодо наслідків повідомлення/);
      if(eOverrides.E31)assert.match(m7.lead,/неприйнятне ставлення/);
      portal.api.render();
      for(const [html,screen] of [[portal.app.innerHTML,true],[portal.api.buildReportHtml(environment),false]]){
        const summaryStart=html.indexOf('class="profile-executive-summary"');
        const summaryEnd=html.indexOf('Детальні результати за модулями',summaryStart);
        const summary=html.slice(summaryStart,summaryEnd);
        const summaryStep=eOverrides.E31?'Разом із працівниками або їхніми представниками оцінити':
          answer==='no'?'Запровадити канал для конфіденційних звернень':
          answer==='partial'?'Перевірити на навчальному сценарії, чи можна знайти канал для конфіденційних звернень':
          answer==='full'?'Перевірити доступність каналу для конфіденційних звернень':
          'З’ясувати у відповідальних за розгляд звернень, чи діє канал для конфіденційних звернень';
        const isPriority=!!eOverrides.E31||answer==='no'||!!eOverrides.E15;
        assert.equal(summary.split(summaryStep).length-1,Number(isPriority));
        assert.equal(summary.split('Рекомендовані першочергові дії').length-1,Number(isPriority));
        const link=screen?'href="#profile-action-3-M3-A3" data-a="open-profile-action" data-m="3">модулі 3</a>':'href="#profile-action-3-M3-A3">модулі 3</a>';
        assert.equal(html.includes(link),!!eOverrides.E31&&moduleThree);
        assert.ok(html.includes('Під час повторного організаційного чекапу оцініть усі практики модуля'));
      }
    }
  }
});

function summaryPriorities(html){
  const summary=html.match(/<section class="profile-executive-summary">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(summary);
  return [...summary.matchAll(/<tr><th scope="row" class="profile-summary-number">\d+<\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)]
    .map(([,finding,step])=>({finding,step}));
}

test('profile summary keeps one action next to each signal and matches the export',()=>{
  const options={
    eOverrides:{E15:[...Array(6).fill(1)],E31:[1],E34:[...Array(16).fill(1)],E35:[...Array(16).fill(1)]},
    pOverrides:{P28:'no'},
  };
  const {environment}=setRuntimeScenario(options);
  portal.api.getState().r.company='Добробут+';
  portal.api.render();
  const priorities=summaryPriorities(portal.app.innerHTML);
  assert.deepEqual(priorities,summaryPriorities(portal.api.buildReportHtml(environment)));
  assert.equal(priorities.length,3);
  assert.equal(priorities[0].finding,'У відповідях працівників є сигнали про неприйнятне ставлення та побоювання щодо наслідків повідомлення про нього.');
  assert.match(priorities[0].step,/у яких робочих ситуаціях, у яких формах і з боку кого.*політику запобігання.*канал для конфіденційних звернень.*неупереджений розгляд.*захист від негативних наслідків.*практичне навчання/);
  const emergency=priorities.find(({step})=>step.includes('отримують оповіщення'));
  assert.match(emergency.finding,/прямої загрози.*отримати офіційні вказівки.*залишатися в безпеці/);
  const checkup=priorities.find(({step})=>step.startsWith('Запросити працівників'));
  assert.match(checkup.finding,/Організаційний чекап показав, що компанія не залучає працівників до оцінювання психосоціальних ризиків/);
  assert.doesNotMatch(JSON.stringify(priorities),/\d|відсотк|інцидентів/);
});

test('summary uses the approved wording only for the two survey signals and a partial P14',()=>{
  const finding='За відповідями працівників, у командах не завжди безпечно говорити про робочі проблеми чи висловлювати незгоду. Частина працівників побоюється осуду або приниження, якщо розповість про власну помилку. Організаційний чекап показав, що безпечне обговорення робочих питань у командах налагоджено лише частково або нерівномірно.';
  const {environment}=setRuntimeScenario({eOverrides:{E11:1,E12:1},pOverrides:{P14:'partial'}});
  portal.api.render();
  const priorities=summaryPriorities(portal.app.innerHTML);
  assert.deepEqual(priorities,summaryPriorities(portal.api.buildReportHtml(environment)));
  assert.deepEqual(priorities,[{
    finding,
    step:'Погодити з керівниками й працівниками, як у командах реагуватимуть на повідомлення про робочі проблеми, незгоду чи помилки. Передбачити можливість висловитися без осуду й домовитися, хто розгляне питання, коли дасть відповідь та як повідомить про результат.',
  }]);
  const withManagers=setRuntimeScenario({eOverrides:{E11:1,E12:1},lOverrides:{L09:1},pOverrides:{P14:'partial'}});
  const combined=summaryPriorities(portal.api.buildReportHtml(withManagers.environment))[0].finding;
  assert.ok(combined.startsWith(finding+' У відповідях керівників команд'));
  for(const options of [
    {eOverrides:{E11:1},pOverrides:{P14:'partial'}},
    {eOverrides:{E11:1,E12:1},pOverrides:{P14:'full'}},
    {eOverrides:{E11:1,E12:3},pOverrides:{P14:'partial'}},
  ]){
    const {environment:other}=setRuntimeScenario(options);
    assert.ok(summaryPriorities(portal.api.buildReportHtml(other)).every(item=>!item.finding.includes(finding)));
  }
});

test('ordinary partial practices stay in the module and P12 assesses training application',()=>{
  const pOverrides=Object.fromEntries(portal.api.P_LIST.map(({code})=>[code,'partial']));
  const {environment}=setRuntimeScenario({pOverrides});
  portal.api.render();
  const priorities=summaryPriorities(portal.app.innerHTML);
  const report=portal.api.buildReportHtml(environment);
  assert.deepEqual(priorities,summaryPriorities(report));
  assert.equal(priorities.length,0);
  const module=portal.api.barometerSemanticInterpretation().modules[2];
  assert.ok(module.problemCodes.includes('P07'));
  assert.ok(module.problemCodes.includes('P12'));
  assert.ok(module.sections.steps.some(({text})=>text.includes('Обговорити з керівниками команд кілька недавніх ситуацій')));
  assert.ok(module.sections.steps.some(({text})=>text.includes('знеособлений зворотний зв’язок працівників')));
  assert.ok(module.sections.checks.some(({text})=>text.includes('чи змогли вони скористатися новими повноваженнями')));
  assert.match(report,/Забезпечити керівників команд ресурсами, повноваженнями та підтримкою/);
});

test('P40 appears in the summary only for a confirmed local gap',()=>{
  for(const [company,local,answer,expected] of [
    ['needs_check','needs_check','no',0],
    ['confirmed','needs_check','partial',0],
    ['confirmed','not_confirmed','no',0],
    ['not_confirmed','needs_check','no',0],
    ['confirmed','confirmed','partial',1],
    ['confirmed','confirmed','no',1],
    ['confirmed','confirmed','full',0],
  ]){
    const {environment}=setRuntimeScenario({pOverrides:{P40:answer}});
    const checkup=portal.api.getState().r.periods[0].checkup;
    checkup.p40Risk=company;
    checkup.p40ApplicabilityByEnvironment={[environment.id]:local};
    assert.equal(summaryPriorities(portal.api.buildReportHtml(environment)).length,expected);
    if(company!=='not_confirmed'&&local==='needs_check')assert.match(portal.api.barometerSemanticInterpretation().modules[7].sections.steps.map(x=>x.text).join(' '),/з’ясувати, чи виникає ризик/i);
  }
});

test('storm leads the numbered summary while ordinary cloudy issues stay in their modules',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E09:1,E26:1},pOverrides:{P01:'no',P02:'no'}});
  const report=portal.api.buildReportHtml(environment);
  const priorities=summaryPriorities(report);
  assert.equal(priorities.length,2);
  assert.ok(priorities.every(({finding})=>finding.startsWith('За організаційним чекапом')));
  assert.match(report,/profile-summary-number">1<\/th>/);
  assert.match(report,/profile-summary-number">2<\/th>/);
  assert.match(report,/звичний обсяг роботи не завжди вдається/);
});

test('adverse direct-threat signals survive another storm and five mandatory checkup findings',()=>{
  for(const code of ['E34','E35','L20','combined']){
    const eOverrides=code==='combined'?{E34:1,E35:1}:code.startsWith('E')?{[code]:1}:{};
    const lOverrides=['L20','combined'].includes(code)?{L20:1}:{};
    for(const codes of [['P01','P02'],['P04','P16','P21','P28','P31']]){
      const pOverrides=Object.fromEntries(codes.map(key=>[key,'no']));
      const {environment}=setRuntimeScenario({eOverrides,lOverrides,pOverrides});
      portal.api.render();
      const rows=summaryPriorities(portal.app.innerHTML);
      assert.deepEqual(rows,summaryPriorities(portal.api.buildReportHtml(environment)));
      assert.equal(rows.length,codes.length+1);
      assert.equal(rows.filter(row=>/під час тренування|Під час тренування/.test(row.step)).length,1);
    }
  }
});

test('combined survey and partial checkup signals keep the practice-specific verification',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E31:[1],E34:1},pOverrides:{P15:'partial',P42:'partial'}});
  const priorities=summaryPriorities(portal.api.buildReportHtml(environment));
  assert.equal(priorities.length,2);
  const channel=priorities.find(({finding})=>finding.includes('канал для конфіденційних звернень'));
  assert.match(channel.step,/канал для конфіденційних звернень поза прямою лінією підпорядкування.*захист від негативних наслідків.*практичне навчання/);
  const readiness=priorities.find(({finding})=>finding.includes('порядок оповіщення'));
  assert.match(readiness.step,/під час тренування.*оповіщення.*отримують допомогу.*якої складової бракує/i);
});

test('summary combines the workload signals with a joint change to work planning',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E09:1,E26:1,E22:1}});
  const priorities=summaryPriorities(portal.api.buildReportHtml(environment));
  assert.equal(priorities.length,1);
  assert.ok(priorities.some(({finding,step})=>finding.includes('навантаження')&&
    finding.includes('звичний обсяг роботи')&&step.includes('що відкласти чи перерозподілити')&&step.includes('перегляд строку чи обсягу роботи')));
});

test('summary recommends organizational actions for concerns about pay and access',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E16:1,E18:1,E19:1}});
  portal.api.render();
  const priorities=summaryPriorities(portal.app.innerHTML);
  assert.deepEqual(priorities,summaryPriorities(portal.api.buildReportHtml(environment)));
  const pay=priorities.find(({finding})=>finding.includes('оплату несправедливою'));
  assert.match(pay.step,/оцінювання робіт за єдиними критеріями.*усунути виявлені необґрунтовані відмінності в оплаті за роботу рівної цінності/i);
  const access=priorities.find(({finding})=>finding.includes('однаковий доступ'));
  assert.match(access.finding,/працівники, які виконують подібні завдання, не завжди мають однаковий доступ/);
  assert.match(access.step,/інструкції, робочі дані та інструменти.*надати доступ.*хто усуватиме перешкоди/);
  assert.doesNotMatch(access.finding+' '+access.step,/схожих ролях|команди, зміни/);
});

test('summary retains all critical checkup gaps and works with the checkup alone',()=>{
  setRuntimeScenario({eOverrides:{E31:[1]},pOverrides:{P04:'no',P15:'no',P21:'no',P28:'no',P31:'no',P36:'no',P38:'no',P42:'no'}});
  const state=portal.api.getState();
  state.env=null;
  const company={scope:'company',id:null,name:'Компанія'};
  const priorities=summaryPriorities(portal.api.buildReportHtml(company));
  assert.equal(priorities.length,8);
  assert.ok(priorities.every(({finding})=>/^(За організаційним чекапом|Організаційний чекап показав)/.test(finding)));
  assert.equal(new Set(priorities.map(({step})=>step)).size,8);
});

test('summary respects applicability, participation and a single adverse E31 answer',()=>{
  for(const [eCount,eOverrides,pOverrides,expected] of [
    [20,{}, {},0],
    [20,{E31:[3]}, {},0],
    [20,{E31:[1]}, {},1],
    [19,{E31:[1]}, {},0],
    [20,{E31:[1,...Array(19).fill('NA')]}, {},0],
    [20,{E31:'NA',E32:'NA',E33:'NA',E34:'NA',E35:'NA'}, {P28:'no'},1],
  ]){
    const {environment}=setRuntimeScenario({eCount,eOverrides,pOverrides});
    environment.invitedTotal=200;
    environment.invitedManagers=50;
    const rows=portal.api.actualResultModel();
    if(eCount===20&&eOverrides.E31?.length===1&&eOverrides.E31[0]===1)assert.equal(rows[6].e,'Ясно');
    if(eOverrides.E31==='NA')assert.equal(rows[6].e,'Туман');
    const report=portal.api.buildReportHtml(environment);
    assert.match(report,/Що робити за низької участі/);
    const priorities=summaryPriorities(report);
    assert.equal(priorities.length,expected);
    if(!expected)assert.match(report,/За доступними результатами першочергових сигналів не виявлено/);
    if(eOverrides.E31==='NA')assert.match(priorities[0].step,/запросити працівників/i);
    if(eCount===20&&eOverrides.E31?.length===1&&eOverrides.E31[0]===1){
      assert.match(priorities[0].finding,/неприйнятне ставлення/);
      assert.doesNotMatch(JSON.stringify(priorities),/\d|інцидент/);
    }
  }
});

test('module interpretation distinguishes two survey aspects and compares only a corresponding checkup practice',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E13:1,E34:1}});
  const {modules}=portal.api.barometerSemanticInterpretation();
  assert.match(modules[3].lead,/відповідями керівників команд видно, що керівники команд мають зрозумілі орієнтири, як реагувати на помилки/);
  assert.match(modules[3].lead,/відповіді працівників показують, що просити допомоги в команді не завжди можна без страху осуду/);
  assert.doesNotMatch(modules[3].lead,/розбіжність|розрив/);
  assert.match(modules[7].lead,/можлива розбіжність: чекап компанії.*в цьому робочому середовищі не всім зрозуміло, де перебувати в безпеці/);
  assert.equal(modules[7].lead.match(/де перебувати в безпеці/g).length,1);
  const pdf=portal.api.buildReportHtml(environment);
  assert.doesNotMatch(pdf,/Більшість працівників повідомляє, що не стикається з неприйнятним ставленням/);
});

test('module clarification appears with recommended steps while findings and checks remain distinct',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E13:[1,3,3,3,3,3,3,3],E21:'NA'}});
  portal.api.render();
  for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
    const applicability=html.match(/<section class="pf-module module-card matrix" id="matrix-5">([\s\S]*?)id="matrix-6"/)?.[1];
    assert.ok(applicability);
    const actionStart=applicability.indexOf('Рекомендовані організаційні дії');
    assert.ok(actionStart>0);
    assert.match(applicability.slice(0,actionStart),/обрали «Не стосується моєї роботи»/);
    assert.match(applicability.slice(0,actionStart),/Визначте, для кого цей аспект актуальний/);
    assert.equal(applicability.match(/Визначте, для кого цей аспект актуальний/g).length,1);
    assert.doesNotMatch(html,/Повторна перевірка результатів модуля/);
  }
  const module=portal.api.barometerSemanticInterpretation().modules[3];
  assert.ok(module.sections.checks.some(({text})=>text.includes('зафіксовано рішення та перевірено їх виконання')));
});

test('profile export respects source availability, item privacy, plan period and environment',()=>{
  for(const [e,l,groups] of [[19,9,1],[20,9,2],[19,10,2],[20,10,3],[20,19,3],[20,20,3]]){
    const {environment}=setRuntimeScenario({eCount:e,lCount:l,eOverrides:{E16:1},pOverrides:{P19:'no'}});
    const state=portal.api.getState(),a=portal.api.barometerSemanticInterpretation().actions[0];
    const pid=state.r.current;
    const card={id:'test',final_action_id:a.id,sourceTarget:a.id,envId:environment.id,periodId:pid};
    state.r.plan=[{...card,envId:'other'},{...card,periodId:'other'}];
    const report=portal.api.buildReportHtml(environment);
    assert.equal((report.match(/class="pf-items"/g)||[]).length,7*groups);
    assert.equal(report.includes(' · Кількість відповідей</th>'),l>=10&&l<20);
    assert.equal(report.includes('>Додано до плану</span>'),false);
    state.r.plan.push(card);
    assert.ok(portal.api.buildReportHtml(environment).includes('>Додано до плану</span>'));
    state.r.plan.pop();
    assert.ok(!portal.api.buildReportHtml(environment).includes('>Додано до плану</span>'));
    const checkup=portal.api.buildReportHtml({scope:'company',id:null,name:'Компанія'});
    assert.equal((checkup.match(/class="pf-items"/g)||[]).length,7);
    assert.equal((checkup.match(/class="pf-card pf-followup"/g)||[]).length,1);
    assert.match(checkup,/<h3>Повторний організаційний чекап<\/h3>/);
    assert.ok(!checkup.includes('Проведіть анонімне опитування за тими самими анкетами'));
    assert.equal(state.env,environment.id);
  }
});

test('approved E31 recommendations distinguish missing, neutral, and adverse answers',()=>{
  for(const [answer,pulse,signal] of [['NA',false,false],[3,false,false],[5,false,false],[1,false,true]]){
    const {environment}=setRuntimeScenario({eOverrides:{E31:answer}});
    portal.api.render();
    const analysis=portal.api.barometerSemanticInterpretation();
    assert.equal(analysis.modules[7].sections.steps.some(x=>x.codes.includes('E31')),pulse||signal);
    assert.equal(analysis.modules[7].sections.checks.some(x=>x.codes.includes('E31')),signal);
    for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
      assert.equal(html.includes('з боку яких категорій осіб'),pulse);
      if(pulse)assert.doesNotMatch(html,/Перевірити експорт анкет працівників на пропуски|чи зрозумілі працівникам зміст твердження/);
    }
  }
  const {environment}=setRuntimeScenario({eOverrides:{E31:1},pOverrides:{P13:'no',P15:'no'}});
  const report=portal.api.buildReportHtml(environment);
  assert.match(report,/за організаційним чекапом бракує правил поважної взаємодії/);
  assert.match(report,/погодити з керівництвом політику запобігання або оновлення до неї та заходи для виявлених ситуацій.*канал для конфіденційних звернень поза прямою лінією підпорядкування/);
  assert.doesNotMatch(report,/за твердженням про справедливе ставлення незалежно від особистих обставин \(модуль 4, E20\)/);
});

test('checkup limitations stay in the module details and P40 reflects the evidence already captured',()=>{
  for(const [answer,practiceCheck] of [['insufficient',true],[undefined,false]]){
    const {environment}=setRuntimeScenario({pOverrides:{P08:answer},eOverrides:{E21:'NA'}});
    portal.api.render();
    for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
      assert.doesNotMatch(html,/Прогалини в даних/);
      const details=html.slice(html.indexOf('Детальні результати за модулями'));
      assert.equal(details.includes('Попросіть когось із керівників команд описати недавній випадок'),practiceCheck);
      assert.equal(details.includes('В організаційному чекапі компанії немає відповіді, чи компанія перевіряє'),!practiceCheck);
      assert.match(details,/20 із 20 опитаних працівників обрали «Не стосується моєї роботи»/);
    }
  }
  for(const [confirmed,known,expected] of [
    [true,true,/погодити заходи запобігання/],
    [false,false,/За результатами визначити потрібні заходи захисту/],
    [false,true,/реалізована частково.*ризик для цього робочого середовища не підтвердився/],
  ]){
    const f=semanticFixture({p40Applicable:confirmed,p40Known:known});
    f.P.answers.P40='partial';
    const m=portal.api.barometerSemanticInterpretation(f).modules[7];
    assert.match([m.lead,...m.sections.steps.map(x=>x.text)].join(' '),expected);
    assert.equal(m.sections.steps.some(x=>x.codes.includes('P40')),confirmed||!known);
  }
});

test('approved module recommendations appear in the report and retain their routes',()=>{
  const scenarios=[
    [{pOverrides:{P04:'partial'}},1,/Розглянути недавній випадок суперечливих або небезпечних вимог/,/реальній або навчальній ситуації/],
    [{eOverrides:{E09:1},lOverrides:{L06:1},pOverrides:{P12:'partial'}},2,/Розглянути з працівниками й керівниками команд недавні випадки/,/Коли команда отримає наступне додаткове завдання/],
    [{eOverrides:{E11:1}},3,/погодьте з керівництвом компанії спільний порядок реагування/,/чи стало легше говорити про проблеми/],
    [{eOverrides:{E17:1}},4,/Погодити з працівниками й керівниками команд спільні правила визнання/,/недавні приклади доречного визнання/],
    [{eOverrides:{E21:3},pOverrides:{P26:'partial'}},5,/перегляньте порядок погоджень і звітності/,/Після кількох повторень процесу/],
    [{eOverrides:{E30:1}},6,/пройдіть шлях від запису до отримання психологічної допомоги/,/чи усунено прогалини в порядку запису/],
    [{pOverrides:{P38:'no'}},7,/відповідає за виконання кожного заходу/,/чи допоміг він зменшити ризик/],
  ];
  for(const [options,module,step,check] of scenarios){
    const {environment}=setRuntimeScenario(options);
    const a=portal.api.barometerSemanticInterpretation();
    assert.ok(a.modules[module].sections.steps.some(x=>step.test(x.text)),String(step));
    assert.ok(a.modules[module].sections.checks.some(x=>check.test(x.text)),String(check));
    const report=portal.api.buildReportHtml(environment);
    assert.match(report,step);
    assert.match(report,check);
  }
});

test('partial survey progress and shared consultation use their approved wording',()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E02:3,E05:1,E24:1}});
  const a=portal.api.barometerSemanticInterpretation();
  assert.ok(a.modules[1].sections.checks.some(x=>x.codes.includes('E02')&&/Якщо з’явилися несприятливі відповіді/.test(x.text)));
  const shared=/Узгодьте з тими, хто готує зміну в робочому процесі/;
  assert.ok(a.modules[1].sections.steps.some(x=>shared.test(x.text)));
  assert.ok(a.modules[5].sections.steps.every(x=>!shared.test(x.text)));
  assert.ok(a.modules[5].sections.checks.some(x=>x.units.includes('shared-consultation')));
  assert.match(portal.api.buildReportHtml(environment),/<a href="#profile-action-1-C01">[^<]*модул[іь] 1/);
});

test('majority not applicable is reported per item and survey group at strictly more than half',()=>{
  const {environment}=setRuntimeScenario();
  const eRows=surveyRows('E',20),lRows=surveyRows('L',10);
  for(const [index,row] of eRows.entries())row.answers={...row.answers,E01:index<11?'NA':5};
  for(const [index,row] of lRows.entries())row.answers={...row.answers,L01:index<5?'NA':5};
  environment.survey.results.e=portal.api.aggregateSource(eRows,'E');
  environment.survey.results.l=portal.api.aggregateSource(lRows,'L');
  const check=text=>{
    assert.match(text,/11 із 20 опитаних працівників обрали «Не стосується моєї роботи»/);
    assert.match(text,/Визначте, для кого цей аспект актуальний/);
    assert.doesNotMatch(text,/5 із 10 опитаних керівників команд обрали/);
    assert.doesNotMatch(text,/За цими питаннями недостатньо застосовних даних/);
  };
  const row=portal.api.actualResultModel()[0];
  assert.equal(row.e,'Ясно');
  check(portal.api.barometerSemanticModuleMarkup(row));
  check(portal.api.buildReportHtml(environment));
  lRows[5].answers.L01='NA';
  environment.survey.results.l=portal.api.aggregateSource(lRows,'L');
  const markup=portal.api.barometerSemanticModuleMarkup(portal.api.actualResultModel()[0]);
  assert.match(markup,/6 із 10 опитаних керівників команд обрали «Не стосується моєї роботи»/);
  assert.equal(markup.split('Визначте, для кого цей аспект актуальний').length,2);
});

test('recommendations address the study owner across individual signals and linked priorities',()=>{
  // Findings and outcome checks can legitimately describe what a manager does.
  // In action copy the manager may be a partner, not the person being instructed.
  const managerDirective=/(?:^|[.!?]\s+)(?:Керівники(?: команд)? (?:мають|повинні)|Керівникам(?: команд)? (?:дякувати|погодити|запрошувати)|Керівник разом із командою звіряє|Своєчасно (?:дякувати|відзначайте)|Використовувати конкретні приклади виконаної роботи)/u;
  for(const {code} of [...portal.api.SURVEY_ITEMS,...portal.api.P_LIST]){
    const isPractice=code.startsWith('P');
    const input=semanticFixture({[code[0].toLowerCase()]:{[code]:isPractice?'G':'S'},p40Applicable:true});
    const model=portal.api.barometerSemanticInterpretation(input);
    const steps=Object.values(model.modules).flatMap(module=>module.sections.steps.map(entry=>entry.text));
    assert.ok(steps.length,code);
    for(const text of steps)assert.doesNotMatch(text,managerDirective,code);
  }
  const {environment}=setRuntimeScenario({eOverrides:{E09:1,E26:1,E11:1,E12:1},pOverrides:{P31:'partial',P14:'partial'}});
  portal.api.render();
  for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
    assert.ok(html.includes('Рекомендовані першочергові дії для власника дослідження'));
    assert.ok(html.includes('Рекомендовані організаційні дії для власника дослідження'));
    for(const {step} of summaryPriorities(html))assert.doesNotMatch(step,managerDirective);
  }
});


test('Plan and XLSX carry the module steps and evidence, with priority left to the owner', async()=>{
  setRuntimeScenario({eOverrides:{E11:1,E12:1},pOverrides:{P14:'partial'}});
  const analysis=portal.api.barometerSemanticInterpretation();
  const group=portal.api.profileV45ActionGroups(analysis.modules[3]).find(item=>item.id==='M3-A1');
  const button={dataset:{a:'add-routed-action',m:'3',target:group.id},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const card=portal.api.currentPlan()[0];
  assert.ok(group.steps.some(({text})=>text.startsWith('Конфіденційно з’ясувати')));
  assert.equal(card.description,group.steps.map(({text})=>'• '+text).join('\n'));
  assert.deepEqual([...card.basisSources],['E','P']);
  assert.equal(portal.api.planRows()[1][2],card.description);
  assert.equal(portal.api.planRows()[1][3],'');
  assert.equal(card.indicator,group.checks.filter(({kind})=>kind!=='repeat-rule').map(({text})=>'• '+text).join('\n'));
  portal.api.getState().screen='plan';
  portal.api.render();
  assert.match(portal.app.innerHTML,/<option value="" selected>Оберіть пріоритетність<\/option>/);
  card.priority='Високий';
  card.description='Погоджений власником опис.';
  portal.api.save();
  assert.equal(portal.api.planRows()[1][2],'Погоджений власником опис.');
  assert.equal(portal.api.planRows()[1][3],'Високий');
});

test('one adverse E31 answer can be added from module 7, while the summary remains informational',async()=>{
  setRuntimeScenario({eOverrides:{E31:[1]}});
  portal.api.render();
  const summary=portal.app.innerHTML.match(/<section class="profile-executive-summary">([\s\S]*?)<\/section>/)[1];
  assert.match(summary,/неприйнятне ставлення/);
  assert.doesNotMatch(summary,/add-routed-action/);
  assert.match(portal.app.innerHTML,/data-a="add-routed-action" data-m="7" data-target="E31-ACTION"/);
  const button={dataset:{a:'add-routed-action',m:'7',target:'E31-ACTION'},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const cards=portal.api.currentPlan();
  assert.equal(cards.length,1);
  assert.equal(cards[0].action,'Удосконалити порядок реагування на неприйнятну поведінку');
  assert.match(cards[0].description,/Не запитувати імен/);
  assert.equal(portal.api.planRows()[1].length,8);
  assert.deepEqual([...cards[0].basisCodes],['E31']);
  assert.equal(cards[0].priority,'');
});

test('C01 wording propagates from the live analysis to a new plan card and spreadsheet',async()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E05:1,E24:1},pOverrides:{P05:'no',P29:'no'}});
  const a=portal.api.barometerSemanticInterpretation();
  const group=portal.api.profileV45ActionGroups(a.modules[1]).find(group=>group.id==='C01');
  assert.ok(group);
  const title='Завчасно залучати працівників до змін в організації роботи й оновлювати робочі домовленості';
  const step='Завчасно пояснити, що саме зміниться в організації роботи, чому і як це вплине на працівників.';
  assert.equal(group.title,title);
  const report=portal.api.buildReportHtml(environment);
  assert.ok(report.includes(title));
  const button={dataset:{a:'add-routed-action',m:'1',target:'C01'},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const card=portal.api.getState().r.plan[0];
  assert.equal(card.action,title);
  assert.ok(card.description.includes(step),card.description);
  assert.equal(card.description,group.steps.map(({text})=>'• '+text).join('\n'));
  assert.equal(card.indicator,group.checks.filter(({kind})=>kind!=='repeat-rule').map(({text})=>'• '+text).join('\n'));
  const bytes=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
  assert.ok(bytes.includes(Buffer.from(title)));
  assert.ok(bytes.includes(Buffer.from(step)));
  card.description='Ручний текст власника';
  card.indicator='Мій показник';
  const updated=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
  assert.ok(updated.includes(Buffer.from(card.description)));
  assert.ok(updated.includes(Buffer.from(card.indicator)));
});

test('fairness recommendations are consistent across the profile, report and action-plan export',async()=>{
  const {environment}=setRuntimeScenario({eOverrides:{E16:1,E17:1,E18:1},pOverrides:{P19:'partial',P20:'no',P24:'partial'}});
  const module=portal.api.barometerSemanticInterpretation().modules[4];
  const group=portal.api.profileV45ActionGroups(module).find(item=>item.id==='M4-A1');
  const oldTerminology=/порівнюв[а-яіїєґ]+ (?:рол[а-яіїєґ]+|груп[а-яіїєґ]+)|працю рівної цінності/i;
  const expected=[/основну оплату, доплати й премії за роботу рівної цінності/,/спільні правила визнання/,/хто його розглядає та коли буде відповідь/,/критерії доступу до навчання та просування/];
  const button={dataset:{a:'add-routed-action',m:'4',target:group.id},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const card=portal.api.currentPlan()[0];
  const description=portal.api.planRows()[1][2];
  assert.equal(description,card.description);
  for(const output of [portal.api.barometerSemanticModuleMarkup(portal.api.actualResultModel()[3]),portal.api.buildReportHtml(environment),description]){
    assert.doesNotMatch(output,oldTerminology);
    for(const pattern of expected)assert.match(output,pattern);
  }
});

test('the fairness wording update migrates only exact generated clauses in saved cards',()=>{
  const earlier='Для оплати і преміювання визначити зрозумілі правила та перевіряти суттєві відмінності між порівнюваними ролями.';
  const custom=earlier+' Примітка власника.';
  const title='Перевірити обґрунтованість оплати за працю рівної цінності';
  const {environment}=setRuntimeScenario();
  const r=portal.api.getState().r;
  r.plan=[
    {id:'old',periodId:r.current,envId:environment.id,sourceTarget:'M4-A1',action:title,description:'• '+earlier+'\n'+custom,owner:'HR',priority:'Високий'},
    {id:'manual',periodId:r.current,action:title,description:earlier},
  ];
  portal.api.setState({...portal.api.getState(),r:portal.api.normalizeResearch(r)});
  const [generated,manual]=portal.api.currentPlan();
  assert.equal(generated.action,'Перевірити обґрунтованість оплати за роботу рівної цінності');
  assert.match(generated.description.split('\n')[0],/^• .*за роботу рівної цінності/);
  assert.equal(generated.description.split('\n')[1],custom);
  assert.equal(generated.owner,'HR');
  assert.equal(generated.priority,'Високий');
  assert.equal(manual.action,title);
  assert.equal(manual.description,earlier);
});

test('E10 safety wording agrees across the profile, action card and XLSX',async()=>{
 const {environment}=setSurveyIssueScenario('E10');
 const a=portal.api.barometerSemanticInterpretation();
 const action=a.actions.find(x=>x.id==='M2-D2');
 const title="З’ясувати, як під час ухвалення управлінських рішень враховують безпеку та здоров’я працівників",aspect="Урахування безпеки та здоров’я працівників в управлінських рішеннях",step1="Розглянути кілька недавніх рішень щодо строків, навантаження або організації роботи.",step2="З’ясувати, хто ухвалював рішення, що на той момент було відомо про ризики для працівників, як ці ризики врахували та чи могли працівники повідомити про них до ухвалення рішення.",check="На конкретних прикладах зафіксовано, які ризики для безпеки та здоров’я працівників врахували, які залишилися поза увагою і чи потрібно уточнити порядок ухвалення таких рішень.";
 assert.equal(action.title,title);
 const group=portal.api.profileV45ActionGroups(a.modules[2]).find(g=>g.id==='M2-D2');
 for(const step of [step1,step2])assert.ok(group.steps.some(x=>x.text===step));
 assert.ok(group.checks.some(x=>x.text===check));
 const report=portal.api.buildReportHtml(environment);
 for(const text of [title,step1,step2,check])assert.ok(report.includes(text),text);
 assert.doesNotMatch(report,/безпечність роботи/i);
 const button={dataset:{a:'add-routed-action',m:'2',target:'M2-D2'},replaceWith(){}};
 await portal.listeners.get('click')({target:{closest(){return button}}});
 const [card]=portal.api.getState().r.plan;
 assert.equal(card.action,title);assert.equal(card.aspect,aspect);
 assert.ok(card.description.includes(step1)&&card.description.includes(step2));
 assert.ok(card.indicator.includes(check));assert.doesNotMatch(card.indicator,/E10|безпечність роботи/);
 const xlsx=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
 for(const text of [title,step1,step2,check])assert.ok(xlsx.includes(Buffer.from(text)),text);
});

test('E14 agreed diagnostic wording appears in the profile, new plan action and XLSX',async()=>{
 const {environment}=setSurveyIssueScenario('E14');
 const a=portal.api.barometerSemanticInterpretation();
 const act=a.actions.find(x=>x.id==='M3-D1');
 const title="З’ясувати, що заважає працівникам відкрито висловлюватися в команді",step1="У конфіденційних розмовах або короткому анонімному опитуванні з’ясувати, чи є ситуації, у яких працівники утримуються від висловлення думки або пропозиції через побоювання, як на це відреагують. Уточнити, що саме їх стримує.",step2="Якщо виявлено перешкоду, погодити конкретну зміну в роботі команди й визначити, коли та як перевірити її результат.",example="Наприклад, якщо працівників перебивають або їхні пропозиції відхиляють без пояснення, погодити правило для нарад: дати людині завершити думку й пояснити, чому пропозицію прийняли, відклали або відхилили.",check="З’ясовано, чи є робочі ситуації, у яких працівники стримуються через побоювання негативної реакції. Якщо перешкоду підтверджено, погоджено конкретну зміну й проведено повторну перевірку: чи застосовують зміну на практиці та чи стало працівникам легше висловлюватися в цих ситуаціях.";
 assert.equal(act.title,title);
 const group=portal.api.profileV45ActionGroups(a.modules[3]).find(g=>g.id==='M3-D1');
 for(const step of [step1,step2,example])assert.ok(group.steps.some(x=>x.text===step),step);
 assert.ok(group.checks.some(x=>x.text===check));
 const report=portal.api.buildReportHtml(environment);
 for(const copy of [title,step1,step2,example,check])assert.ok(report.includes(copy),copy);
 assert.doesNotMatch(report,/загальну небезпечність обговорень/);
 const button={dataset:{a:'add-routed-action',m:'3',target:'M3-D1'},replaceWith(){}};
 await portal.listeners.get('click')({target:{closest(){return button}}});
 const [card]=portal.api.getState().r.plan;
 assert.equal(card.action,title);
 for(const step of [step1,step2,example])assert.ok(card.description.includes(step),step);
 assert.ok(card.indicator.includes(check));
 const xlsx=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
 for(const copy of [title,step1,step2,example,check])assert.ok(xlsx.includes(Buffer.from(copy)),copy);
});

test('module 7 conditions action transfers the approved wording from the profile to the Plan and XLSX',async()=>{
 const title='Організувати усунення небезпечних умов праці та бар’єрів доступності.';
 const steps=[
  'Разом із фахівцями з безпеки праці та охорони здоров’я і працівниками розглянути конкретні робочі ситуації. З’ясувати, що створює небезпеку, а що ускладнює доступ до робочого місця, користування обладнанням чи цифровими інструментами або виконання завдань.',
  'За безпосередньої загрози одразу забезпечити захист працівників. Якщо безпеку неможливо забезпечити, призупинити відповідну роботу. Якщо усунення небезпеки потребує часу, запровадити тимчасові заходи захисту до впровадження постійного рішення.',
  'Для кожної підтвердженої проблеми погодити захід і строк виконання та визначити, хто відповідає за реалізацію.',
 ];
 const check='Повторна перевірка тих самих робочих ситуацій за участю працівників підтвердила, що джерело небезпеки усунено або впроваджені заходи забезпечують захист, а виявлені бар’єри доступності усунено. Якщо постійне рішення ще впроваджується, перевірити, чи тимчасові заходи захищають працівників і чи дотримуються погодженого строку.';
 const scenarios=[
  {eOverrides:{E32:1}},
  {lOverrides:{L19:1}},
  {pOverrides:{P41:'partial'}},
  {eOverrides:{E32:1,E33:1},lOverrides:{L19:1},pOverrides:{P41:'no'}},
 ];
 for(const scenario of scenarios){
  const {environment}=setRuntimeScenario(scenario);
  const analysis=portal.api.barometerSemanticInterpretation();
  const group=portal.api.profileV45ActionGroups(analysis.modules[7]).find(g=>g.id==='M7-A1');
  assert.equal(group.title,title);
  assert.deepEqual(Array.from(group.steps,x=>x.text).filter(text=>steps.includes(text)),steps);
  assert.equal(group.checks.filter(x=>x.text===check).length,1);
  portal.api.render();
  for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
   for(const text of [title,...steps,check])assert.ok(html.includes(text),text);
  }
  const button={dataset:{a:'add-routed-action',m:'7',target:group.id},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const [card]=portal.api.currentPlan();
  assert.equal(card.action,title);
  assert.equal(card.description,group.steps.map(({text})=>'• '+text).join('\n'));
  assert.ok(card.indicator.includes(check));
  assert.equal(card.indicator,group.checks.filter(({kind})=>kind!=='repeat-rule').map(({text})=>'• '+text).join('\n'));
  const xlsx=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
  for(const text of [title,...steps,check])assert.ok(xlsx.includes(Buffer.from(text)),text);
 }
});

test('a changed module recommendation updates only the plan fields explicitly selected by the owner',async()=>{
 const id='M7-A1';
 const click=(action,dataset={})=>portal.listeners.get('click')({target:{closest(){
  return {dataset:{a:action,...dataset},replaceWith(){}};
 }}});
 setRuntimeScenario({pOverrides:{P41:'partial'}});
 await click('add-routed-action',{m:'7',target:id});
 const [card]=portal.api.currentPlan();
 Object.assign(card,{description:'Адаптована власником дія.',owner:'HR',priority:'Високий',due:'2026-12-18',status:'У роботі'});
 const saved={...card};
 setRuntimeScenario({eOverrides:{E32:1,E33:1},lOverrides:{L19:1},pOverrides:{P41:'no'}});
 portal.api.getState().r.plan.push(card);
 const row=portal.api.actualResultModel()[6];
 const module=portal.api.barometerSemanticInterpretation().modules[7];
 const group=portal.api.profileV45ActionGroups(module).find(item=>item.id===id);
 const markup=()=>portal.api.barometerSemanticModuleMarkup(row);
 assert.match(markup(),/Переглянути зміни/);
 await click('review-plan-recommendation',{m:'7',target:id});
 assert.match(portal.app.innerHTML,/Зараз у Плані[\s\S]+Адаптована власником дія/);
 assert.match(portal.app.innerHTML,/відредаговано в Плані/);
 await click('close');
 assert.deepEqual({...card},saved);
 await click('review-plan-recommendation',{m:'7',target:id});
 const query=portal.document.querySelector;
 portal.document.querySelector=selector=>selector==='#plan-recommendation-indicator'?{checked:true}:query(selector);
 try{await click('apply-plan-recommendation')}finally{portal.document.querySelector=query}
 const indicator=group.checks.filter(({kind})=>kind!=='repeat-rule').map(({text})=>'• '+text).join('\n');
 assert.deepEqual({...card,profileRecommendation:{...card.profileRecommendation}},{...saved,indicator,profileRecommendation:{...saved.profileRecommendation,indicator}});
 assert.equal(portal.api.load().plan[0].description,saved.description);
 assert.equal(portal.api.planRows()[1][7],indicator);
 assert.match(markup(),/Переглянути зміни/);
});

test('stored text from an older plan is offered for review without automatically replacing it',async()=>{
 const {environment}=setRuntimeScenario({eOverrides:{E32:1}});
 const legacy={id:'previous-card',periodId:'period-1',envId:environment.id,sourceTarget:'M7-A1',
  module:portal.api.M[6],action:'Збережена назва',description:'Мій опис',indicator:'Мій показник',due:'2026-12-18'};
 portal.api.getState().r.plan.push(legacy);
 portal.api.render();
 const expected={...legacy};
 assert.match(portal.app.innerHTML,/Переглянути зміни/);
 await portal.listeners.get('click')({target:{closest(){return {dataset:{a:'review-plan-recommendation',m:'7',target:'M7-A1'}}}}});
 assert.match(portal.app.innerHTML,/type="checkbox" id="plan-recommendation-description">/);
 assert.match(portal.app.innerHTML,/Мій опис/);
 assert.deepEqual(legacy,expected);
});

test('all seven modules give standalone action cards a button, and shared cards link to one action',async()=>{
  const pOverrides=Object.fromEntries(portal.api.P_LIST.map(({code})=>[code,'no']));
  setRuntimeScenario({eAnswer:1,lAnswer:1,pOverrides});
  const click=(m,target)=>portal.listeners.get('click')({target:{closest(){
    return {dataset:{a:'add-routed-action',m:String(m),target},replaceWith(){}};
  }}});
  const rows=portal.api.actualResultModel();
  const allModuleHtml=rows.map(row=>portal.api.barometerSemanticModuleMarkup(row));
  assert.equal(allModuleHtml.length,7);
  for(const html of allModuleHtml){
    const cards=[...html.matchAll(/<article class="pf-action"[^>]*>([\s\S]*?)<\/article>/g)];
    assert.ok(cards.length);
    for(const [,card] of cards){
      const add=card.includes('data-a="add-routed-action"');
      const shared=card.includes('data-a="open-profile-action"');
      assert.notEqual(add,shared);
    }
  }
  assert.match(allModuleHtml[4],/href="#profile-action-1-C01" data-a="open-profile-action" data-m="1"/);
  assert.equal(allModuleHtml.join('').match(/data-a="add-routed-action" data-m="1" data-target="C01"/g).length,1);
  await click(5,'C01');
  await click(1,'C01');
  await click(1,'C01');
  for(const module of [1,7]){
    await click(module,'M'+module+'-PLAN:followup');
    const group=portal.api.profileV45ActionGroups(portal.api.barometerSemanticInterpretation().modules[module]).find(g=>g.id==='followup');
    const card=portal.api.currentPlan().at(-1);
    const bullets=entries=>entries.map(entry=>'• '+(typeof entry==='string'?entry:entry.text)).join('\n');
    assert.equal(card.action,group.title);
    assert.equal(card.description,bullets(group.steps));
    assert.equal(card.indicator,bullets(group.checks));
    assert.doesNotMatch(card.indicator,/undefined/);
    const row=portal.api.planRows().at(-1);
    assert.deepEqual([row[1],row[2],row[7]],[card.action,card.description,card.indicator]);
  }
  assert.deepEqual(Array.from(portal.api.currentPlan(),({sourceTarget})=>sourceTarget),['C01','M1-PLAN:followup','M7-PLAN:followup']);
});

test('confidential reporting terminology stays explicit in the portals, profile, Plan and Excel',async()=>{
  const unqualified=/(?<!\p{L})канал[а-яіїєґ]*(?!\p{L}| для конфіденційних звернень)/giu;
  for(const html of [localHtml,publicHtml])assert.doesNotMatch(html,unqualified);
  const {environment}=setRuntimeScenario({eOverrides:{E15:1,E31:1},pOverrides:{P15:'partial'}});
  const wording='З’ясувати, для яких груп працівників або в яких робочих ситуаціях канал для конфіденційних звернень недоступний або не працює належним чином, і усунути виявлені перешкоди.';
  const web=portal.api.barometerSemanticModuleMarkup(portal.api.actualResultModel()[2]);
  for(const html of [web,portal.api.buildReportHtml(environment)]){
    assert.ok(html.includes(wording));
    assert.doesNotMatch(html,unqualified);
  }
  const click={dataset:{a:'add-routed-action',m:'3',target:'M3-A3'},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return click}}});
  const description=portal.api.planRows()[1][2];
  assert.ok(description.includes(wording));
  const xlsx=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
  assert.ok(xlsx.includes(Buffer.from(wording)));
});

test('P12 management support flows from both kinds of profile to new Plan cards and XLSX',async()=>{
  const title="Забезпечити керівників команд ресурсами, повноваженнями та підтримкою для управління людьми",step1="Обговорити з керівниками команд кілька недавніх ситуацій, у яких їм було складно виконати управлінське завдання. Наприклад, перерозподілити роботу в перевантаженій команді, владнати конфлікт або пояснити працівникам зміни в організації роботи. За наявності використати знеособлений зворотний зв’язок працівників і підсумки командних обговорень.",step2="З’ясувати, чого бракувало в кожній ситуації: часу, людей, інформації, повноважень змінити пріоритети або строки, навичок для складної розмови чи можливості вчасно отримати допомогу.",step3="Узгодити з відповідальними за ці рішення, що має змінити компанія. Наприклад, визначити, у яких межах керівники команд можуть переглядати строки та хто і в який строк розглядає запити щодо перевантаження.",check="Після впровадження організаційних змін обговорити з керівниками команд схожі робочі ситуації. З’ясувати, чи змогли вони скористатися новими повноваженнями, ресурсами або підтримкою, чи це допомогло розв’язати проблему та які перешкоди ще залишаються.";
  for(const opt of [
    {eCount:0,lCount:0,pOverrides:{P12:'no'}},
    {eCount:0,lCount:0,pOverrides:{P12:'partial'}},
    {pOverrides:{P12:'partial'}},
    {eOverrides:{E07:1},lOverrides:{L04:1},pOverrides:{P12:'no'}},
    {eOverrides:{E09:1},lOverrides:{L06:1},pOverrides:{P12:'partial'}},
    {pOverrides:{P09:'partial',P10:'no',P12:'partial'}},
  ]){
    const {environment}=setRuntimeScenario(opt);
    const company=opt.eCount===0?{scope:'company',id:null,name:'Компанія'}:null;
    if(company)portal.api.getState().env=null;
    const a=portal.api.barometerSemanticInterpretation();
    const g=portal.api.profileV45ActionGroups(a.modules[2]).find(g=>g.id==='M2-A3');
    assert.equal(g.title,title);
    assert.ok(g.steps.some(s=>s.text===step1));
    assert.ok(g.steps.some(s=>s.text===step2));
    const last=g.steps.find(s=>s.text.startsWith(step3)).text;
    assert.ok(g.checks.some(s=>s.text===check));
    assert.equal(last.includes('Якщо бракує конкретних навичок'),!opt.pOverrides.P09);
    assert.equal(g.steps.filter(s=>s.text===step1).length,1);
    const marker='data-a="add-routed-action" data-m="2" data-target="M2-A3"';
    const web=portal.api.barometerSemanticModuleMarkup(portal.api.actualResultModel()[1]);
    assert.ok(web.includes(marker));
    for(const h of [web,portal.api.buildReportHtml(company||environment)]){
      for(const t of [title,step1,step2,last,check])assert.ok(h.includes(t),t);
      assert.doesNotMatch(h,/не охоплено перевіркою|Є результати регулярних перевірок роботи керівників/);
    }
    const button={dataset:{a:'add-routed-action',m:'2',target:'M2-A3'},replaceWith(){}};
    await portal.listeners.get('click')({target:{closest(){return button}}});
    const [card]=portal.api.currentPlan();
    assert.equal(card.action,title);
    for(const t of [step1,step2,last])assert.ok(card.description.includes(t));
    assert.ok(card.indicator.includes(check));
    const xlsx=Buffer.from(portal.api.planXlsxBytes(portal.api.planRows()));
    for(const t of [title,step1,step2,last,check])assert.ok(xlsx.includes(Buffer.from(t)),t);
  }
});


test('E31 presents only a confidential signal and action, independent of scoring adequacy',()=>{
 const signal='У відповідях працівників є сигнал про неприйнятне ставлення на роботі.';
 const prohibited=/поширеність|Більшість працівників повідомляє, що не стикається|з боку яких категорій осіб|25 із 40/;
 const before=Array(25).fill('NA');
 for(const [p15,step] of [['full',/На умовному прикладі перевірити/],['no',/Запровадити канал для конфіденційних звернень/],['partial',/На умовному прикладі перевірити/],['insufficient',/На умовному прикладі перевірити/]]){
  const {environment}=setRuntimeScenario({eCount:40,eOverrides:{E31:[...before,1]},pOverrides:{P15:p15}});
  const mod=portal.api.barometerSemanticInterpretation().modules[7];
  assert.ok(mod.sections.alignment.includes(signal));
  assert.ok(mod.sections.steps.some(entry=>entry.codes.includes('E31')&&step.test(entry.text)));
  const report=portal.api.buildReportHtml(environment),entries=summaryPriorities(report);
  const entry=entries.filter(x=>x.finding.startsWith(signal.slice(0,-1)));
  assert.equal(entry.length,1);
  assert.match(entry[0].step,step);
  const row=report.match(/<tr[^>]*><th scope="row">E31<\/th>[\s\S]*?<\/tr>/)[0];
  assert.match(row,/pf-color-3[^>]*><\/div><small>Туман<\/small>/);
  assert.doesNotMatch(row,/Застосовні відповіді:|%/);
  assert.doesNotMatch(report,prohibited);
 }
 for(const [eCount,answers,expected,fog] of [[40,before,false,true],[40,[1,...Array(31).fill('NA')],false,true],[19,[1],false,false],[40,[1],true,false],[40,[5],false,false]]){
  const {environment}=setRuntimeScenario({eCount,eOverrides:{E31:answers}});
  const mod=portal.api.barometerSemanticInterpretation().modules[7];
  const report=portal.api.buildReportHtml(environment);
  assert.equal(summaryPriorities(report).some(x=>x.finding===signal),expected);
  assert.equal(mod.sections.alignment.includes(signal),expected);
  assert.equal(mod.sections.steps.some(x=>x.codes.includes('E31')),expected);
  if(fog)assert.match(report.match(/<tr[^>]*><th scope="row">E31<\/th>[\s\S]*?<\/tr>/)[0],/<small>Туман<\/small>/);
  assert.doesNotMatch(report,prohibited);
 }
});

test('profile clarifies priorities, time for individual conversations and compound items before selecting a measure',()=>{
 const allPartial='усі працівники, які оцінили це твердження';
 for(const [scenario,expected,absent] of [
  [{eOverrides:{E03:3}},['Обговорити з працівниками на прикладі недавніх завдань',allPartial],[]],
  [{eOverrides:{E03:[5,...Array(19).fill(3)]}},['Обговорити з працівниками на прикладі недавніх завдань'],[allPartial]],
  [{lOverrides:{L04:3}},['чи вистачає часу на індивідуальні розмови'],['організаційні вимоги обмежують час']],
  [{lOverrides:{L04:1}},['організаційні вимоги обмежують час'],['достатньо часу, знань і навичок']],
  [{eOverrides:{E30:1,E32:3}},['побоювання щодо конфіденційності звернення','чи виникають труднощі з доступом до робочого місця'],[]],
  [{pOverrides:{P16:'partial',P38:'partial'}},['На умовному прикладі пройти шлях від подання звернення','коли оцінювали ризики, як планували заходи'],[]],
  [{},[],[allPartial,'організаційні вимоги обмежують час','На умовному прикладі пройти шлях від подання звернення']],
 ]){
  const {environment}=setRuntimeScenario(scenario);
  const report=portal.api.buildReportHtml(environment);
  for(const text of expected)assert.ok(report.includes(text),text);
  for(const text of absent)assert.ok(!report.includes(text),text);
  if(scenario.pOverrides){
   portal.api.getState().env=null;
   const company=portal.api.buildReportHtml({scope:'company',id:null,name:'Компанія'});
   for(const text of expected)assert.ok(company.includes(text),text);
  }
 }
});

test('E03 and partial L04 ask first in profile, PDF and newly saved plan cards',async()=>{
 for(const [scenario,module,id,first,second] of [
  [{eOverrides:{E03:3}},1,'M1-A2','Обговорити з працівниками на прикладі недавніх завдань','Якщо працівники вкажуть на труднощі'],
  [{lOverrides:{L04:3}},2,'M2-D3','чи вистачає часу на індивідуальні розмови','Якщо розмови доводиться відкладати'],
  [{eOverrides:{E03:3,E31:1}},1,'M1-A2','провести коротке анонімне пульс-опитування','Якщо працівники вкажуть на труднощі']
 ]){
  const {environment}=setRuntimeScenario(scenario);
  const a=portal.api.barometerSemanticInterpretation();
  const group=portal.api.profileV45ActionGroups(a.modules[module]).find(g=>g.id===id);
  const ordered=t=>assert.ok(t.includes(first)&&t.includes(second)&&t.indexOf(first)<t.indexOf(second),t);
  ordered(group.steps.map(s=>s.text).join('\n'));
  portal.api.render();
  for(const html of [portal.app.innerHTML,portal.api.buildReportHtml(environment)]){
   const end=html.lastIndexOf(second),start=html.lastIndexOf(first);
   assert.ok(start>=0&&end>start,[module,start,end].join(' '));
   if(scenario.eOverrides?.E31)assert.doesNotMatch(html,/Обговорити з працівниками на прикладі недавніх завдань/);
  }
  const button={dataset:{a:'add-routed-action',m:String(module),target:id},replaceWith(){}};
  await portal.listeners.get('click')({target:{closest(){return button}}});
  const card=portal.api.getState().r.plan[0];
  ordered(card.description);
  if(scenario.eOverrides?.E31){
   assert.match(card.description,/без імен і деталей/);
   assert.match(card.description,/канал для конфіденційних звернень/);
  }
 }
});
