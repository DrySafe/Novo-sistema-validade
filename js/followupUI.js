import {followupService as api} from './followupService.js';
import {dailyQueue,followupMetrics,previousPeriod,statusLabel,auditLabel,auditDetails} from './followupRules.js';
import {exportFollowup,reportRows,metricValue} from './followupReports.js';
import {hojeBrasil,formatDate,formatTimestamp} from './lifecycleRules.js';
import {permissionsFor} from './permissions.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(label,fn)=>{const b=el('button',label,'btn btn-secondary');b.type='button';b.onclick=fn;return b;};
function field(form,label,type='text',value='',options){const box=el('div',undefined,'form-group');const input=el(options?'select':type==='textarea'?'textarea':'input');input.id='follow-'+crypto.randomUUID();if(!options&&type!=='textarea')input.type=type;input.required=true;if(options)for(const [v,l]of options){const o=el('option',l);o.value=v;input.append(o);}input.value=value;const title=el('label',label);title.htmlFor=input.id;box.append(title,input);form.append(box);return input;}
function modal(title){const d=el('dialog',undefined,'vs-dialog follow-dialog');const h=el('div',undefined,'modal-header'),heading=el('h2',title);heading.id='follow-title-'+crypto.randomUUID();d.setAttribute('aria-labelledby',heading.id);h.append(heading,btn('Fechar',()=>d.close()));d.append(h);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return d;}
function submit(form,label,run,saved){const status=el('p');status.setAttribute('role','status');const b=el('button',label,'btn btn-primary');b.type='submit';form.append(status,b);form.onsubmit=async e=>{e.preventDefault();b.disabled=true;status.textContent='Salvando…';try{await run();await saved();}catch(error){status.textContent=error.message;}finally{b.disabled=false;}};}
function logList(container,events,state){const details=el('details');details.append(el('summary','Histórico do acompanhamento ('+(events.length>100?'últimos 100 de ':'')+events.length+')'));const list=el('ol');for(const e of events.slice(-100).reverse())list.append(el('li',formatTimestamp(e.ocorrido_em)+' · '+auditLabel(e.acao)+' · '+e.usuario_nome+' · '+e.motivo+' · '+auditDetails(e,state)));if(!events.length)list.append(el('li','Nenhuma ação adicional registrada.'));details.append(list);container.append(details);}
function taskForm(loja,state,items,refresh,item){const d=modal('Planejar ação preventiva');d.append(el('p','Esta ação registra planejamento e resultado. Ela não altera saldo, preço ou movimentações.'));const f=el('form');
 const target=field(f,'Produto / registro','text',item?.id||'',[['','Ação geral da loja'],...items.map(i=>[i.id,i.produto_nome+' · '+i.lote_fisico+' · '+i.localizacao])]);
 target.required=false;
 const warning=el('p');f.append(warning);
 target.onchange=()=>{
  const existing=state.tarefas.find(t=>t.item_id===target.value&&isOpen(t));
  warning.textContent=existing?'Já existe uma ação aberta para este registro. Confira antes de criar outra.':'';
 };
 target.onchange();
 const type=field(f,'Tipo de ação','text','Conferência',['Conferência','Exposição','Remanejamento','Desconto','Devolução','Outro'].map(t=>[t,t]));
 const title=field(f,'O que precisa ser feito?');title.maxLength=160;title.value=item?'Conferir '+item.produto_nome:'';
 const desc=field(f,'Orientações','textarea');desc.required=false;desc.maxLength=2000;
 const due=field(f,'Prazo','date',hojeBrasil());
 const owner=field(f,'Responsável','text',state.usuario_id,state.participantes.map(p=>[p.id,p.nome]));
 submit(f,'Criar ação',()=>api.task(loja,{item_id:target.value||null,tipo:type.value,titulo:title.value,descricao:desc.value,prazo:due.value,responsavel_id:owner.value}),async()=>{d.close();await refresh();});d.append(f);}
function taskStatus(t,state,refresh,initial='em_andamento'){const d=modal('Atualizar ação — '+t.titulo);d.append(el('p','Concluir informa a execução da ação. Registre separadamente qualquer saída, correção ou preço nas opções atuais do produto.'));const f=el('form');const allowed=[['em_andamento','Em andamento'],['concluida','Concluída'],['impedida','Impedida'],...(state.gestor?[['cancelada','Cancelada']]:[])];const status=field(f,'Situação','text',initial,allowed);const result=field(f,'Resultado / justificativa','textarea');result.placeholder='Descreva o resultado ou a dificuldade em pelo menos 10 caracteres';result.minLength=10;result.maxLength=2000;submit(f,'Salvar resultado',()=>api.updateTask(t,status.value,result.value),async()=>{d.close();await refresh();});d.append(f);}
export async function openItemFollow(item,profile,refresh,{returnToBoard=false}={}){const d=modal('Acompanhamento — '+item.produto_nome);const body=el('div');d.append(body);
 const saved=async()=>{
  if(!returnToBoard)return render();
  d.close();await refresh();
 };
 const render=async()=>{body.replaceChildren(el('p','Carregando…'));try{
 const state=await api.load(item.loja_id);body.replaceChildren(el('p','Saldo: '+item.quantidade+' un. · Lote físico: '+item.lote_fisico+' · Local: '+item.localizacao));
 if(state.pode_criar)body.append(btn('Planejar ação para este item',()=>taskForm(item.loja_id,state,[item],saved,item)));
 if(permissionsFor(profile).movimentacao){const f=el('form');f.append(el('h3','Atualizar posição do registro inteiro'),el('p','Move a identificação de localização de todas as '+item.quantidade+' unidades deste registro, sem alterar a quantidade. Para mover apenas parte, registre uma ação de remanejamento e solicite a conferência à gestão.'));
 const position=field(f,'Nova posição','text','',[["","Selecione"],...state.posicoes.filter(p=>p.ativa).map(p=>[p.id,p.categoria+' · '+p.nome])]);const reason=field(f,'Motivo da mudança');reason.minLength=10;
 submit(f,'Atualizar posição',()=>api.move(item,position.value,reason.value),async()=>{d.close();await refresh();});body.append(f);}
 if(state.gestor){const cost=state.custos.find(c=>c.item_id===item.id);const f=el('form');f.append(el('h3','Custo unitário para indicadores'),el('p','Opcional. Não altera o preço de venda. Saídas anteriores sem custo histórico continuam sem valor financeiro calculado.'));const value=field(f,'Custo unitário (R$)','number',cost?.custo??'');value.min=0;value.step='0.0001';const reason=field(f,'Origem / justificativa do custo');reason.minLength=10;submit(f,'Salvar custo',()=>api.cost(item,Number(value.value),reason.value,cost?.versao||0),saved);body.append(f);}
 for(const t of state.tarefas.filter(t=>t.item_id===item.id)){const row=el('div',undefined,'follow-card');row.append(el('strong',t.titulo),el('p',statusLabel(t.estado)+' · prazo '+formatDate(t.prazo)+' · '+(t.responsavel_nome||t.responsavel_id)));if(state.gestor||(t.responsavel_id===state.usuario_id&&!['concluida','cancelada'].includes(t.estado)))row.append(btn('Atualizar ação',()=>taskStatus(t,state,saved)));body.append(row);}
 logList(body,state.eventos.filter(e=>e.item_id===item.id),state);
 }catch(e){body.replaceChildren(el('p',e.message));}};await render();}
export async function fillEntryPositions(loja){const select=document.getElementById('entry-position');if(!select)return;select.replaceChildren();const legacy=el('option','Usar somente o Local acima');legacy.value='';select.append(legacy);const request=crypto.randomUUID();select.dataset.request=request;select.disabled=true;try{const positions=await api.positions(loja);if(select.dataset.loja!==loja||select.dataset.request!==request)return;for(const p of positions){const o=el('option',p.categoria+' · '+p.nome);o.value=p.id;select.append(o);}}catch{legacy.textContent='Sem posições disponíveis; usando o Local acima';}finally{if(select.dataset.loja===loja&&select.dataset.request===request)select.disabled=false;}}
export async function confirmAdditional(result,loja,profile,refresh){return new Promise(resolve=>{const d=modal('Estoque semelhante já acompanhado');d.append(el('p','Há registros ativos com o mesmo produto, lote físico e validade, na posição escolhida ou em um local antigo ainda não detalhado, inclusive em rodadas anteriores. Para reconferir, use o registro existente. Nova entrada significa unidades adicionais.'));
 let resolved=false;d.addEventListener('close',()=>{if(!resolved)resolve(null);});for(const r of result.semelhantes||[result.registroExistente]){const row=el('div',undefined,'follow-card');row.append(el('strong',r.quantidade+' un. · '+(r.origem_codigo||r.lote)),el('p',r.localizacao+' · '+(r.usuario_nome||'Cadastro existente')));row.append(btn('Ver registro existente',async()=>{resolved=true;resolve(null);d.close();await refresh();const {lifecycleService}=await import('./lifecycleService.js');const snapshot=await lifecycleService.carregar(loja);const item=snapshot.itens.find(i=>i.id===r.id);if(item)await openItemFollow(item,profile,refresh);}));d.append(row);}
 const f=el('form');const reason=field(f,'Por que estas são unidades adicionais?');reason.minLength=10;reason.maxLength=500;const c=el('label',undefined,'vs-confirm'),check=el('input');check.type='checkbox';check.required=true;c.append(check,el('span','Conferi fisicamente: não estou recontando as mesmas unidades.'));f.append(c);const save=el('button','Registrar entrada adicional','btn btn-primary');save.type='submit';f.append(save);f.onsubmit=e=>{e.preventDefault();if(!check.checked||reason.value.trim().length<10)return;resolved=true;resolve(reason.value.trim());d.close();};d.append(f);});}
function settings(loja,state,refresh){const d=modal('Posições e fila diária');const f=el('form');f.append(el('h3','Nova posição da loja'));const name=field(f,'Nome da posição');name.maxLength=60;const category=field(f,'Tipo de local','text','Gôndola',['Gôndola','Depósito','Ponta','Ilha','Câmara','Outros'].map(c=>[c,c]));submit(f,'Cadastrar posição',()=>api.position(loja,name.value,category.value),async()=>{d.close();await refresh();});d.append(f);
 for(const p of state.posicoes){const row=el('div',undefined,'follow-card');row.append(el('span',p.categoria+' · '+p.nome+' · '+(p.ativa?'Ativa':'Inativa')),btn(p.ativa?'Desativar':'Ativar',async()=>{try{await api.position(loja,p.nome,p.categoria,p.id,!p.ativa);d.close();await refresh();}catch(e){row.append(el('p',e.message));}}));d.append(row);}
 const cfg=el('form');cfg.append(el('h3','Janela complementar de acompanhamento'),el('p','Não altera as rodadas ou faixas atuais. A fila é calculada ao abrir; não envia notificações externas.'));const days=field(cfg,'Mostrar vencimentos até quantos dias?','number',state.config.dias_alerta);days.min=1;days.max=60;const cadence=field(cfg,'Repetir conferência complementar após quantos dias?','number',state.config.cadencia_dias);cadence.min=1;cadence.max=15;submit(cfg,'Salvar rotina',()=>api.config(loja,Number(days.value),Number(cadence.value)),async()=>{d.close();await refresh();});d.append(cfg);}
export async function renderFollowup(snapshot,container,profile,refresh,loja,isCurrent=()=>true){container.className='';container.textContent='Carregando acompanhamento…';const state=await api.load(loja);if(!container.isConnected||!isCurrent())return;
 container.replaceChildren();
 const report=el('section',undefined,'follow-section');
 actionBoard(container,state,snapshot.itens,profile,refresh,loja,report);
}

function renderResults(report,items,state){
 const today=hojeBrasil(),controls=el('div',undefined,'follow-toolbar');
 const from=field(controls,'De','date',today.slice(0,8)+'01'),to=field(controls,'Até','date',today);
 const metrics=el('div'),error=el('p'),comparison=el('details');
 error.setAttribute('role','alert');
 comparison.append(el('summary','Comparar com período anterior'));
 const table=el('table',undefined,'follow-table'),head=table.createTHead().insertRow(),body=table.createTBody();
 comparison.append(table);
 report.append(el('h2','Resultados da loja'),controls,error,metrics,comparison);
 logList(report,state.eventos,state);
 const valid=()=>from.value&&to.value&&from.value<=to.value;
 for(const [label,format] of [['Exportar Excel','xlsx'],['Exportar PDF','pdf']]){
  controls.append(btn(label,()=>{
   try{
    error.textContent='';
    if(!valid())throw new Error('Informe um período válido.');
    exportFollowup(items,state,from.value,to.value,format);
   }catch(e){error.textContent=e.message;}
  }));
 }
 function compare(){
  if(!comparison.open||!valid())return;
  const prev=previousPeriod(from.value,to.value);
  head.replaceChildren(el('th','Indicador'),el('th','Período selecionado'),el('th',formatDate(prev.from)+' a '+formatDate(prev.to)));
  body.replaceChildren();
  for(const r of reportRows(items,state,from.value,to.value)){
   const row=body.insertRow();
   row.append(el('th',r.Indicador),el('td',r.Atual),el('td',r.Anterior));
  }
 }
 function cards(entries){
  const group=el('div',undefined,'follow-metrics');
  for(const [label,value] of entries){
   const card=el('div',undefined,'follow-card');
   card.append(el('span',label),el('strong',value));group.append(card);
  }
  return group;
 }
 function draw(){
  metrics.replaceChildren();error.textContent='';comparison.hidden=!valid();
  if(!valid()){error.textContent='Informe um período válido.';return;}
  const m=followupMetrics(items,state,from.value,to.value);
  metrics.append(el('h3','Ações concluídas no período'));
  if(m.concluidas){
   const progress=el('progress');
   progress.max=m.concluidas;progress.value=m.noPrazo;
   progress.setAttribute('aria-label','Ações concluídas no prazo');
   metrics.append(progress,el('p',m.noPrazo+' de '+m.concluidas+' dentro do prazo ('+m.percentualPrazo.toLocaleString('pt-BR')+'%).'));
  }else metrics.append(el('p','Nenhuma ação concluída neste período.'));
  const movements=[['Descarte de vencidos',m.descarteVencido+' un.'],['Vendas informadas',m.vendasInformadas+' un.'],['Avarias',m.avarias+' un.']];
  if(state.gestor){
   const cost=metricValue('custoDescarteVencido',m);
   movements.push(['Descarte de vencidos com custo histórico',typeof cost==='number'?cost.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):cost]);
  }
  metrics.append(el('h3','Movimentações no período'),cards(movements),
   el('h3','Situação atual da loja'),cards([['A vencer em até '+(state.config?.dias_alerta??15)+' dias',m.unidadesRisco+' un.'],
   ['Vencidos com saldo',m.unidadesVencidas+' un.'],['Ações atrasadas',m.atrasadas]]),
   el('p','Estoque e atrasos mostram a posição atual, independentemente do período. '+(state.gestor?
    m.semCustoRisco+' unidades em risco ou vencidas sem custo e '+m.descarteSemCusto+' descartadas sem custo histórico. Valores podem ser parciais.':
    'Valores de custo restritos à gestão.')+' Vendas informadas não comprovam perdas evitadas.','action-intro'));
  compare();
 }
 comparison.ontoggle=compare;
 from.onchange=to.onchange=draw;
 draw();
}

const isOpen=t=>!['concluida','cancelada'].includes(t.estado);
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
function primary(label,run){
 const b=btn(label,run);
 b.className='btn btn-primary';
 return b;
}

function productInfo(item){
 const box=el('div',undefined,'action-product');
 box.append(el('h3',item.produto_nome));
 const list=el('dl');
 for(const [label,value] of [['Local',item.localizacao],['Lote',item.lote_fisico],['Saldo',item.quantidade+' un.'],['Validade',formatDate(item.data_vencimento)]]){
  list.append(el('dt',label),el('dd',value||'Não informado'));
 }
 box.append(list);
 return box;
}

function taskControls(panel,t,state,refresh){
 const update=(label,status)=>btn(label,()=>taskStatus(t,state,refresh,status));
 if(!isOpen(t)){
  if(state.gestor)panel.append(update('Reabrir ação','em_andamento'));
  return;
 }
 if(!state.gestor&&t.responsavel_id!==state.usuario_id)return;
 const actions=el('div',undefined,'action-buttons');
 if(t.estado!=='em_andamento')actions.append(update(t.estado==='impedida'?'Retomar ação':'Iniciar ação','em_andamento'));
 if(t.estado!=='impedida')actions.append(update('Informar impedimento','impedida'));
 if(state.gestor)actions.append(update('Cancelar ação','cancelada'));
 panel.append(primary('Registrar conclusão',()=>taskStatus(t,state,refresh,'concluida')),actions,
  el('p','Concluir não altera o estoque. Registre saídas, correções e preços separadamente no produto.'));
}

function actionBoard(container,state,items,profile,refresh,loja,report){
 const today=hojeBrasil(),queue=dailyQueue(items,state,today);
 const byId=new Map(items.map(i=>[i.id,i]));
 const people=new Map(state.participantes.map(p=>[p.id,p.nome]));
 const mine=t=>t.responsavel_id===state.usuario_id;
 const owner=t=>mine(t)?'Você':t.responsavel_nome||people.get(t.responsavel_id)||'Outro colaborador';
 const tasks=[...state.tarefas].sort((a,b)=>a.prazo.localeCompare(b.prazo));
 const openByItem=new Map();
 for(const t of tasks)if(t.item_id&&isOpen(t)&&!openByItem.has(t.item_id))openByItem.set(t.item_id,t);
 const taskFilters=[
  ['Minhas abertas',t=>mine(t)&&isOpen(t)],
  ['Atrasadas',t=>mine(t)&&isOpen(t)&&t.prazo<today,'red','◷'],
  ['Para hoje',t=>mine(t)&&isOpen(t)&&t.prazo===today,'gold','▣'],
  ['Próximas',t=>mine(t)&&isOpen(t)&&t.prazo>today,'blue','→'],
  ['Concluídas',t=>mine(t)&&t.estado==='concluida','green','✓'],
  ['Equipe · abertas',isOpen],
  ['Equipe · hoje e atrasadas',t=>isOpen(t)&&t.prazo<=today],
  ['Equipe · impedidas',t=>t.estado==='impedida'],
  ['Equipe · concluídas',t=>t.estado==='concluida'],
  ['Todas as ações',()=>true]
 ];
 const queueFilters=[['Todos os produtos',()=>true],['Sem ação aberta',r=>!r.taskOpen],['Com ação aberta',r=>r.taskOpen]];
 const bar=el('div',undefined,'follow-toolbar');
 bar.append(el('strong','Hoje · '+formatDate(today)));
 const actions=el('div',undefined,'action-buttons');
 if(state.gestor)actions.append(btn('Posições e rotina',()=>settings(loja,state,refresh)));
 if(state.pode_criar)actions.append(primary('Nova ação',()=>taskForm(loja,state,items,refresh)));
 bar.append(actions);
 const tabs=el('div',undefined,'action-tabs'),stats=el('div',undefined,'action-stats');
 const intro=el('p','Sugestões por validade e pendências. Planeje uma ação para definir responsável e prazo.','action-intro');
 const grid=el('div',undefined,'action-grid'),left=el('section'),right=el('aside',undefined,'action-detail');
 const heading=el('div',undefined,'follow-toolbar'),title=el('h2'),count=el('small');
 count.setAttribute('role','status');heading.append(title,count);
 const tools=el('div',undefined,'action-tools'),search=el('input'),filter=el('select');
 search.type='search';search.placeholder='Buscar produto ou lote';search.setAttribute('aria-label',search.placeholder);
 filter.setAttribute('aria-label','Filtrar lista');tools.append(search,filter);
 const rows=el('div'),nav=el('div',undefined,'follow-toolbar');
 left.append(heading,tools,rows,nav);grid.append(left,right);
 const board=el('div',undefined,'action-board');
 board.append(bar,tabs,stats,intro,grid,report);container.append(board);
 let products=false,page=0;
 const pageSize=25;
 function switchTab(index,option=0){
  products=index===1;
  [...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
  stats.hidden=index!==0;intro.hidden=!products;grid.hidden=index===2;report.hidden=index!==2;
  if(index===2){
   if(!report.hasChildNodes())renderResults(report,items,state);
   return;
  }
  search.value='';
  filter.replaceChildren();
  (products?queueFilters:taskFilters).forEach(([label],i)=>{
   const o=el('option',label);o.value=i;filter.append(o);
  });
  filter.selectedIndex=option;
  reset();
 }
 ['Minhas ações','Conferir produtos','Resultados'].forEach((label,i)=>{
  const tab=btn(label,()=>switchTab(i));
  if(i<2)tab.append(el('b',i?queue.length:tasks.filter(taskFilters[0][1]).length));
  tabs.append(tab);
 });
 taskFilters.slice(1,5).forEach(([label,test,color,symbol],i)=>{
  const b=btn('',()=>switchTab(0,i+1)),icon=el('span',symbol,color),caption=el('span',label);
  icon.setAttribute('aria-hidden','true');
  caption.append(el('strong',tasks.filter(test).length));b.append(icon,caption);stats.append(b);
 });

 function details(panel,record,item){
  const afterSave=async()=>{panel.closest('dialog')?.close();await refresh();};
  panel.replaceChildren();
  if(!panel.closest('dialog'))panel.append(el('small',products?'Conferência':'Detalhes da ação'));
  if(products){
   panel.append(el('h2',item.produto_nome),el('p',record.reason),productInfo(item));
   const existing=openByItem.get(item.id);
   if(existing){
    panel.append(el('h3','Ação aberta'),el('p',existing.titulo+' · '+owner(existing)+' · '+formatDate(existing.prazo)));
    panel.append(btn('Ver ação existente',()=>{
     panel.closest('dialog')?.close();
     switchTab(0,5);
     page=Math.floor(tasks.filter(isOpen).indexOf(existing)/pageSize);
     draw(existing);
     rows.querySelector('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest'});
    }));
   }else if(state.pode_criar){
    panel.append(primary('Planejar ação',()=>taskForm(loja,state,items,afterSave,item)));
   }
   panel.append(btn('Ver acompanhamento',()=>openItemFollow(item,profile,afterSave,{returnToBoard:true})));
   return;
  }
  const t=record;
  panel.append(el('h2',t.titulo),el('p',[owner(t),t.tipo,'Prazo '+formatDate(t.prazo),statusLabel(t.estado)].filter(Boolean).join(' · ')));
  if(item)panel.append(productInfo(item));
  else panel.append(el('p',t.item_id?'Produto indisponível':'Ação geral da loja'));
  panel.append(el('h3','O que fazer'),el('p',t.descricao||t.tipo||t.titulo));
  if(t.concluido_em)panel.append(el('p','Concluída em '+formatTimestamp(t.concluido_em)));
  if(t.resultado)panel.append(el('h3','Último registro'),el('p',t.resultado));
  taskControls(panel,t,state,afterSave);
 }

 function draw(target){
  const [label,test]=(products?queueFilters:taskFilters)[filter.selectedIndex];
  title.textContent=products?'Produtos a conferir':filter.selectedIndex?label:'Por ordem de prazo';
  [...stats.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i+1===filter.selectedIndex)));
  const getItem=r=>products?r.item:byId.get(r.item_id);
  const term=fold(search.value);
  const list=(products?queue:tasks).filter(test).filter(r=>{
   if(!term)return true;
   const item=getItem(r);
   return fold([r.titulo,item?.produto_nome,item?.lote_fisico,item?.localizacao,products?'':owner(r)].join(' ')).includes(term);
  });
  count.textContent=list.length+(products?(list.length===1?' produto':' produtos'):(list.length===1?' ação':' ações'));
  rows.replaceChildren();nav.replaceChildren();right.replaceChildren();
  right.hidden=!list.length;
  if(!list.length){
   rows.append(el('p',term?'Nenhum resultado para esta busca.':products?'Nenhum produto neste filtro.':'Nenhuma ação neste filtro.','action-intro'));
   if(!products&&queue.length)rows.append(btn('Conferir produtos',()=>switchTab(1)));
   return;
  }
  for(const r of list.slice(page*pageSize,(page+1)*pageSize)){
   const item=getItem(r),card=btn('',()=>select(true));
   card.className='action-row';
   const line=el('span',undefined,'follow-toolbar');
   const color=products?(r.days<=0?'red':'blue'):!isOpen(r)?'green':r.prazo<today?'red':r.prazo===today?'gold':'blue';
   const date=products?'Validade '+formatDate(item.data_vencimento):!isOpen(r)?'Prazo '+formatDate(r.prazo):
    r.prazo===today?'Prazo hoje':(r.prazo<today?'Atrasada · ':'Prazo ')+formatDate(r.prazo);
   line.append(el('b',date,color),el('small',products?(r.taskOpen?'Ação aberta':'Sem ação aberta'):
    (mine(r)?'':owner(r)+' · ')+statusLabel(r.estado)));
   card.append(line,el('strong',products?item.produto_nome:r.titulo));
   if(item){
    card.append(el('span',(products?item.quantidade+' un.':item.produto_nome)+' · Lote '+(item.lote_fisico||'não informado')),
     el('small',item.localizacao||'Local não informado'));
   }else card.append(el('span',r.item_id?'Produto indisponível':'Ação geral da loja'));
   if(products)card.append(el('small',r.reason));
   rows.append(card);
   function select(clicked){
    for(const b of rows.children)b.setAttribute('aria-pressed',String(b===card));
    details(right,r,item);
    if(clicked&&window.matchMedia?.('(max-width: 900px)').matches){
     const d=modal(products?'Conferir produto':'Acompanhar ação');
     const panel=el('div',undefined,'action-detail');
     d.append(panel);details(panel,r,item);
    }
   }
   if(target===r)select(true);
   else if(!target&&rows.children.length===1)select(false);
   else card.setAttribute('aria-pressed','false');
  }
  if(list.length>pageSize){
   const prev=btn('Anterior',()=>{page--;draw();heading.scrollIntoView?.();});
   const next=btn('Próxima',()=>{page++;draw();heading.scrollIntoView?.();});
   prev.disabled=!page;next.disabled=(page+1)*pageSize>=list.length;
   nav.append(prev,el('small','Página '+(page+1)+' de '+Math.ceil(list.length/pageSize)),next);
  }
 }
 function reset(){page=0;draw();}
 search.oninput=filter.onchange=reset;
 switchTab(0);
}
