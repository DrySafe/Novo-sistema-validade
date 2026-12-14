import test from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';
test('ação preventiva exige resultado, mantém saldo e oferece indicadores e filtros sem HTML injetado',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://app.test'});globalThis.window=dom.window;globalThis.document=dom.window.document;
 window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};window.HTMLDialogElement.prototype.close=function(){this.dispatchEvent(new window.Event('close'));};
 const calls=[];const state={versao:1,usuario_id:'operador',gestor:false,pode_criar:true,config:{dias_alerta:15,cadencia_dias:1},participantes:[{id:'operador',nome:'Ana'}],posicoes:[],custos:[],custos_eventos:[],eventos:[],tarefas:[{id:'acao',item_id:'i',tipo:'Exposição',titulo:'Revisar <img src=x>',prazo:'2026-01-01',estado:'aberta',responsavel_id:'operador',versao:1}]};
 window.supabase={createClient:()=>({rpc:async(name,args)=>{calls.push([name,args]);return {data:name==='vs_acomp_dados'?state:null,error:null};}})};
 const {renderFollowup}=await import('../js/followupUI.js');const container=document.querySelector('main');let refreshed=0;
 const item={id:'i',loja_id:'loja',produto_nome:'Leite',tipo:'VAL',quantidade:10,status:'ativo',lote_fisico:'F1',localizacao:'Gôndola',data_vencimento:'2026-10-21',eventos:[],pendencias:[]};
 await renderFollowup({itens:[item]},container,{funcao:'operador'},async()=>{refreshed++;},'loja');assert.equal(container.querySelector('img'),null);const tabs=container.querySelectorAll('.action-tabs button');
 tabs[2].click();assert.match(container.textContent,/Valores de custo restritos/);
 tabs[0].click();assert.equal([...container.querySelectorAll('button')].some(b=>b.textContent==='Posições e rotina'),false);
 [...container.querySelectorAll('button')].find(b=>b.textContent==='Registrar conclusão').click();const form=document.querySelector('dialog form');assert.equal(form.querySelector('select').value,'concluida');form.querySelector('textarea').value='Conferência realizada na ponta';await form.onsubmit(new window.Event('submit',{cancelable:true}));
 assert.deepEqual(calls.find(c=>c[0]==='vs_atualizar_tarefa')[1],{p_id:'acao',p_estado:'concluida',p_resultado:'Conferência realizada na ponta',p_versao:1});assert.equal(calls.some(c=>c[0]==='vs_registrar'),false);assert.equal(refreshed,1);assert.equal(item.quantidade,10);dom.window.close();
});

test('fila por prazo, filtros pessoais, permissões da equipe e produtos com ação aberta',async t=>{
 const dom=new JSDOM('<main></main>',{url:'https://app.test'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;
 t.after(()=>dom.window.close());
 const {followupService}=await import('../js/followupService.js');
 const {renderFollowup}=await import('../js/followupUI.js');
 const {hojeBrasil}=await import('../js/lifecycleRules.js');
 const today=hojeBrasil();
 const base={id:'a',item_id:'i',titulo:'Verificar',prazo:today,estado:'aberta',responsavel_id:'eu'};
 const state={usuario_id:'eu',participantes:[],eventos:[],tarefas:[
  base,{...base,id:'b',item_id:null,titulo:'Conferir pão',prazo:'2020-01-01'},
  {...base,id:'c',item_id:null,titulo:'Outra pessoa',responsavel_id:'outro',estado:'impedida'},
  {...base,id:'d',item_id:null,titulo:'Pronta',estado:'concluida',concluido_em:new Date().toISOString()}
 ]};
 t.mock.method(followupService,'load',async()=>state);
 const item={id:'i',produto_nome:'Maçã',lote_fisico:'A73',quantidade:8,tipo:'VAL',status:'ativo',data_vencimento:today,eventos:[]};
 const main=document.querySelector('main');
 const render=()=>renderFollowup({itens:[item]},main,{},async()=>{},'loja');
 await render();
 const rows=()=>main.querySelectorAll('.action-row');
 const tabs=main.querySelectorAll('.action-tabs button');
 assert.equal(rows().length,2);assert.match(rows()[0].textContent,/Conferir pão/);
 main.querySelectorAll('.action-stats button')[1].click();assert.equal(rows().length,1);
 const search=main.querySelector('[type=search]');
 search.value='maca';search.oninput();assert.equal(rows().length,1);
 search.value='x';search.oninput();assert.equal(rows().length,0);
 tabs[1].click();assert.match(main.textContent,/Ver ação existente/);
 assert.doesNotMatch(main.textContent,/Planejar ação/);
 main.querySelector('aside button').click();assert.match(main.querySelector('aside').textContent,/Verificar/);
 const filter=main.querySelector('.action-tools select');
 filter.selectedIndex=7;filter.onchange();assert.equal(rows().length,1);
 assert.equal(main.querySelector('aside button'),null);
 tabs[2].click();assert.equal(main.querySelector('progress').value,1);
 const from=main.querySelector('[type=date]');from.value='';from.onchange();
 assert.match(main.textContent,/período válido/);
 state.gestor=true;state.tarefas=Array.from({length:26},(_,i)=>({...base,id:String(i)}));
 await render();assert.equal(rows().length,25);
 assert.match(main.textContent,/Posições e rotina/);
 [...main.querySelectorAll('button')].find(b=>b.textContent==='Próxima').click();
 assert.equal(rows().length,1);
});
