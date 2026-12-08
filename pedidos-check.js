
let audioContext = null;
let somAtivo = false;
let primeiroCarregamento = true;
const pedidosConhecidos = new Map();

function tocarSom(tipo) {
  if (!somAtivo || !audioContext) return;
  const notas = tipo === 'pago' ? [660, 880, 1100] : [880, 660];
  notas.forEach((frequencia, i) => {
    const inicio = audioContext.currentTime + i * 0.18;
    const oscilador = audioContext.createOscillator();
    const volume = audioContext.createGain();
    oscilador.frequency.value = frequencia;
    volume.gain.setValueAtTime(0.0001, inicio);
    volume.gain.exponentialRampToValueAtTime(0.18, inicio + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.16);
    oscilador.connect(volume);
    volume.connect(audioContext.destination);
    oscilador.start(inicio);
    oscilador.stop(inicio + 0.17);
  });
}

document.getElementById('som').addEventListener('click', async () => {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error();
    if (!audioContext) audioContext = new Audio();
    await audioContext.resume();
    somAtivo = !somAtivo;
    document.getElementById('som').textContent = somAtivo
      ? '🔕 Silenciar notificações'
      : '🔔 Ativar som das notificações';
    if (somAtivo) tocarSom('novo');
  } catch {
    document.getElementById('mensagem').textContent =
      'Não foi possível ativar o som neste navegador.';
  }
});

function escapar(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);
}

function dinheiro(centavos) {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR',
    {style:'currency',currency:'BRL'});
}

function statusPagamento(valor) {
  const s = String(valor || 'pendente').toLowerCase();
  if (['pago','aprovado','approved','paid','confirmado'].includes(s))
    return 'Pagamento confirmado';
  return 'Aguardando pagamento';
}

async function carregarPedidos() {
  try {
    const resposta = await fetch('/api/meus-pedidos');
    if (resposta.status === 401) {
      document.getElementById('mensagem').textContent =
        'Sua sessão terminou. Entre novamente na sua conta.';
      return;
    }
    if (!resposta.ok) throw new Error();
    const dados = await resposta.json();
    const pedidos = dados.pedidos || [];
    const lista = document.getElementById('lista');

    for (const pedido of pedidos) {
      const anterior = pedidosConhecidos.get(pedido.id);
      const atual = String(pedido.pagamento_status || 'pendente').toLowerCase();
      if (!primeiroCarregamento && anterior === undefined) tocarSom('novo');
      if (anterior && !['pago','aprovado','approved','paid','confirmado'].includes(anterior)
          && ['pago','aprovado','approved','paid','confirmado'].includes(atual)) {
        tocarSom('pago');
      }
      pedidosConhecidos.set(pedido.id, atual);
    }
    primeiroCarregamento = false;

    document.getElementById('mensagem').textContent =
      pedidos.length ? pedidos.length + ' pedido(s) encontrado(s).' :
      'Ainda não há pedidos para esta loja.';

    if (!pedidos.length) {
      lista.innerHTML = '<p>Nenhum pedido recebido ainda.</p>';
      return;
    }

    lista.innerHTML = pedidos.map(p => {
      const itens = (p.itens || []).map(i =>
        '<div>• ' + escapar(i.produto_nome) + ' — ' +
        escapar(i.quantidade) + ' un. × ' +
        dinheiro(i.preco_unitario_centavos) + '</div>'
      ).join('');
      return '<article class="pedido">' +
        '<h3>Pedido #' + escapar(p.id) + '</h3>' +
        '<div class="detalhe"><b>Cliente:</b> ' + escapar(p.cliente_nome) +
        '<br><b>WhatsApp:</b> ' + escapar(p.cliente_whatsapp) +
        '<br><b>Produtos:</b><br>' + itens +
        '<br><b>Total:</b> ' + dinheiro(p.total_centavos) +
        '<br><b>Forma:</b> ' + (p.forma_pagamento === 'pix' ? 'PIX' : 'Cartão') +
        '<br><b>Pagamento:</b> <span class="status">' +
        statusPagamento(p.pagamento_status) + '</span>' +
        '<br><b>Pedido:</b> ' + escapar(p.status) +
        '</div></article>';
    }).join('');
  } catch {
    document.getElementById('mensagem').textContent =
      'Não foi possível carregar os pedidos. Atualize a página.';
  }
}

carregarPedidos();
setInterval(carregarPedidos, 15000);
