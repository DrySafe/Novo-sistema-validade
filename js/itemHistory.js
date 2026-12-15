import { formatDate, formatTimestamp, responsible, roundLabel } from './lifecycleRules.js';

const money=value=>value==null?'Não disponível':Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function node(tag,text,cls){
 const n=document.createElement(tag);
 if(text!=null)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}

function facts(entries){
 const list=node('dl');
 for(const [key,value] of entries)list.append(node('dt',key),node('dd',value??'Não informado'));
 return list;
}

// Os dois registros recebem now() na mesma transação. Preserve os microssegundos.
function findCorrection(events,notice){
 const matches=events.filter(e=>e.tipo==='Correção' && notice.criado_em &&
  e.ocorrido_em===notice.criado_em && (!notice.autor||notice.autor===e.usuario_id));
 if(matches.length===1)return matches[0];
 const sameBalance=matches.filter(e=>notice.mensagem?.includes('saldo '+e.saldo_anterior+' → '+e.saldo_novo+'.'));
 return sameBalance.length===1?sameBalance[0]:null;
}

function eventCard(e,highlight=false){
 const card=node('article',null,'history-event');
 if(highlight)card.classList.add('history-featured');
 const title=highlight?'Correção desta notificação':({ENTRADA:'Entrada',REVISAO:'Revisão',VENCIMENTO:'Vencimento','Correção':'Correção de quantidade'})[e.tipo]||e.tipo;
 card.append(node('h4',title),node('p',formatTimestamp(e.ocorrido_em)+' · '+responsible(e)));
 const balance=node('div',null,'history-balance');
 for(const [label,value] of [['Saldo anterior',e.saldo_anterior],['Novo saldo',e.saldo_novo]]){
  const block=node('div');
  block.append(node('span',label),node('strong',value==null?'—':value+' un.'));
  balance.append(block);
 }
 card.append(balance,node('strong',e.tipo==='Correção'?'Justificativa':'Motivo'),
  node('p',e.motivo||'Não registrado','history-reason'));
 const extra=node('details');
 extra.append(node('summary','Preço, faixa e referência'),facts([
  ['Preço anterior',money(e.preco_anterior)],['Novo preço',money(e.preco_novo)],
  ['Faixa',e.faixa||'Não se aplica'],['Rodada',roundLabel(e)],['TOTVS',e.referencia_totvs||'Não informado']
 ]));
 card.append(extra);
 return card;
}

export function renderItemHistory(container,item,notice){
 const content=node('section',null,'item-history');
 const events=[...item.eventos].reverse();
 const selected=notice&&findCorrection(events,notice);
 content.append(node('h3',item.produto_nome),node('p',[
  notice?.loja_nome,'Lote físico '+(item.lote_fisico||'não informado'),item.localizacao,
  'Saldo atual '+item.quantidade+' un.'
 ].filter(Boolean).join(' · ')));
 if(selected)content.append(eventCard(selected,true));
 else if(notice)content.append(node('p','Não foi possível identificar a correção exata. Confira os registros abaixo pela data e pelo saldo.','history-warning'));
 const info=node('details');
 const fields=[['Lote de origem',item.origem_codigo],['Entrada',formatDate(item.entrada_em)],
  ['Dias até vencer na entrada',item.dias_entrada],['Quantidade inicial',item.quantidade_inicial],['Preço inicial',money(item.preco_inicial)]];
 if(item.vencido_em)fields.push(['Lote de vencidos',item.lote_vencidos],['Transferência',formatDate(item.vencido_em)],['Saldo transferido',item.saldo_vencimento]);
 info.append(node('summary','Dados da entrada e do lote'),facts(fields));
 if(item.legado)info.append(node('p','Registro antigo. Dados ausentes não foram reconstruídos.'));
 content.append(info);
 const others=events.filter(e=>e!==selected);
 if(others.length){
  content.append(node('h3',selected?'Outros registros':'Histórico do item'),node('p','Mais recentes primeiro'));
  for(const e of others)content.append(eventCard(e));
 }else if(!selected)content.append(node('p','Nenhum registro disponível.'));
 container.append(content);
}
