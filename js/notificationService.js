import {supabase} from './supabaseClient.js';
async function rpc(name,args){const {data,error}=await supabase.rpc(name,args);if(error)throw new Error(error.message);return data;}
export const notificationService={
 count:()=>rpc('vs_contar_notificacoes'),
 load:state=>rpc('vs_notificacoes_dados',{p_loja:state.loja||null,p_tipo:state.tipo||null,p_papel:state.papel||null,p_nao_lidas:state.unread,p_antes:state.cursor?.date||null,p_antes_id:state.cursor?.id||null}),
 mark:ids=>rpc('vs_ler_notificacoes',{p_ids:ids}),
 decide:(request,approved,reason)=>rpc('vs_decidir_loja',{p_id:request.id,p_aprovar:approved,p_motivo:reason,p_versao:request.versao}),
 send:payload=>rpc('vs_enviar_aviso',payload)
};

// Leitura limitada ao item da notificação. Não executa a sincronização do painel.
export async function loadCorrectionHistory(notice){
 const {loja_id:store,referencia:id}=notice;
 if(!store||!id||notice.tipo!=='CORRECAO'||notice.referencia_tipo!=='item')throw new Error('Referência indisponível.');
 const {data:item,error}=await supabase.from('vs_itens')
  .select('item_id,nome_entrada,lote_fisico,origem_codigo,entrada_em,dias_entrada,quantidade_inicial,preco_inicial,vencido_em,lote_vencidos,saldo_vencimento,legado,lotes_validade!inner(quantidade,localizacao)')
  .eq('loja_id',store).eq('item_id',id).single();
 if(error||!item?.lotes_validade)throw new Error('Item indisponível para esta loja.');
 const eventos=[];
 const limit=250;
 while(true){
  const {data,error}=await supabase.from('vs_eventos')
   .select('id,tipo,usuario_id,usuario_nome,ocorrido_em,saldo_anterior,saldo_novo,motivo,preco_anterior,preco_novo,faixa,rodada_id,referencia_totvs,vs_rodadas(inicio,fim)')
   .eq('loja_id',store).eq('item_id',id).order('id').range(eventos.length,eventos.length+limit-1);
  if(error||!data)throw new Error('Histórico indisponível.');
  for(const e of data)eventos.push({...e,rodada_inicio:e.vs_rodadas?.inicio,rodada_fim:e.vs_rodadas?.fim});
  if(data.length<limit)break;
 }
 return {...item,...item.lotes_validade,produto_nome:item.nome_entrada||'Produto do lote '+item.origem_codigo,eventos};
}
