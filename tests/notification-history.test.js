import test from 'node:test';
import assert from 'node:assert/strict';
import { marketDB } from './helpers/market-db.js';

test('aviso de correção identifica o evento original mesmo após nova correção',async t=>{
 const {db,ids,create,op,panel,q,as}=await marketDB();
 t.after(()=>db.close());
 await create({lojaId:ids.store,setor:'validade',ean:'7890000000001',produtoNome:'Pir',lote:'FAB-1',quantidade:8,precoAtual:5.9,dataVencimento:'2026-12-31',localizacao:'Depósito'});
 const id=(await panel()).itens[0].id;
 await op(id,'Correção',4);
 await op(id,'Correção',3);
 const [notice]=(await q("select vs_notificacoes_dados($1,'CORRECAO') as n",[ids.store]))[0].n.itens.filter(n=>n.mensagem.includes('8 → 4'));
 assert.equal(notice.referencia,id);
 assert.equal(notice.referencia_tipo,'item');
 const sql=`select i.nome_entrada,l.quantidade,e.saldo_novo,e.usuario_id,e.motivo,
   to_jsonb(e.ocorrido_em) as momento from vs_itens i join lotes_validade l on l.id=i.item_id
   join vs_eventos e on e.item_id=i.item_id left join vs_rodadas r on r.id=e.rodada_id
   where i.item_id=$1 and i.loja_id=$2 and e.loja_id=$2 and e.tipo='Correção' order by e.id`;
 const events=await q(sql,[id,notice.loja_id]);
 assert.equal(events.length,2);
 assert.equal(events[0].quantidade,3);
 assert.equal(events[0].saldo_novo,4);
 assert.equal(events[0].momento,notice.criado_em);
 assert.equal(events[0].usuario_id,notice.autor);
 assert.equal(events[0].motivo,'Conferência física comprovada');
 await db.exec("reset role; delete from usuario_lojas where usuario_id='"+ids.operator+"'; update perfis set loja_id=null where id='"+ids.operator+"'");
 await as('operator');
 assert.equal((await q(sql,[id,notice.loja_id])).length,0);
});

test('aviso lido ou não abre a justificativa correta sem marcar leitura nem mudar de loja',async t=>{
 const {JSDOM}=await import('jsdom');
 const dom=new JSDOM('<main></main>',{url:'https://app.test'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;
 t.after(()=>dom.window.close());
 window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 window.HTMLDialogElement.prototype.close=function(){this.remove();};
 const notice={id:'n',tipo:'CORRECAO',titulo:'Quantidade corrigida',loja_nome:'Loja B',loja_id:'b',autor:'u',
  referencia_tipo:'item',referencia:'id',criado_em:'2026-12-08T12:09:48.123456+00:00',mensagem:'Pir: saldo 8 → 4.'};
 const event={tipo:'Correção',usuario_id:'u',usuario_nome:'Rita',saldo_anterior:8,saldo_novo:4,motivo:'Contagem <img> confirmada',ocorrido_em:notice.criado_em};
 const events=[event,{...event,saldo_anterior:4,saldo_novo:3,motivo:'Outra correção',ocorrido_em:'2026-12-08T12:09:48.123457+00:00'}];
 let fail=false;
 const calls=[];
 const from=table=>{
  const filters={};
  const result=data=>{calls.push([table,filters]);return fail?{error:{message:'erro'}}:{data};};
  return {select(){return this;},eq(k,v){filters[k]=v;return this;},order(){return this;},
   single(){return result({nome_entrada:'Pir',lote_fisico:'A',lotes_validade:{quantidade:3,localizacao:'Loja'}});},
   range(){return result(events);}};
 };
 window.supabase={createClient:()=>({from})};
 const {notificationService:api}=await import('../js/notificationService.js');
 const {renderNotifications}=await import('../js/notificationsUI.js');
 t.mock.method(api,'load',async()=>({itens:[notice,{...notice,tipo:'AVISO'}]}));
 const mark=t.mock.method(api,'mark',async()=>{});
 const main=document.querySelector('main');
 const open=async()=>{
  await renderNotifications(main,{usuario_id:'eu',lojas:[{id:'b',nome:'Loja B'}],loja_ativa:'a'});
  const buttons=main.querySelectorAll('.notification-actions .btn-primary');
  assert.equal(buttons.length,1);
  await buttons[0].onclick();
  return document.querySelector('dialog');
 };
 let d=await open();
 assert.deepEqual(calls,[['vs_itens',{loja_id:'b',item_id:'id'}],['vs_eventos',{loja_id:'b',item_id:'id'}]]);
 assert.match(d.querySelector('.history-featured').textContent,/Rita.*8 un.*4 un.*Contagem <img>/);
 assert.match(d.textContent,/Saldo atual 3 un/);
 assert.equal(d.querySelector('img'),null);
 d.close();notice.lida=true;notice.criado_em='2026-12-01T14:00:00Z';d=await open();
 assert.equal(d.querySelector('.history-featured'),null);
 assert.match(d.textContent,/Não foi possível identificar/);
 d.close();fail=true;d=await open();
 assert.match(d.textContent,/Tentar novamente/);
 assert.equal(mark.mock.callCount(),0);
});
