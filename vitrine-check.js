
(async function() {
  const slug = new URLSearchParams(location.search).get('loja');
  if (!slug) return;

  const nome = document.getElementById('nomeLoja');
  const descricao = document.getElementById('descricaoLoja');
  const aviso = document.getElementById('avisoLoja');
  const lista = document.querySelector('.produtos');
  const busca = document.querySelector('.busca');
  const link = document.getElementById('linkCriarLoja');

  link.hidden = true;

  try {
    const respostaLoja = await fetch('/api/loja/' + encodeURIComponent(slug));
    if (!respostaLoja.ok) throw new Error('Loja não encontrada.');

    const loja = await respostaLoja.json();
    nome.textContent = loja.nome;
    descricao.textContent = 'Loja de ' + loja.segmento;
    document.title = loja.nome + ' | Minha Loja';

    const respostaProdutos = await fetch(
      '/api/loja/' + encodeURIComponent(slug) + '/produtos'
    );
    if (!respostaProdutos.ok) throw new Error('Não foi possível carregar os produtos.');

    const dados = await respostaProdutos.json();
    const produtos = dados.produtos || [];
    lista.innerHTML = '';
    lista.hidden = false;

    function mostrarProdutos(filtro = '') {
      lista.innerHTML = '';
      const encontrados = produtos.filter(p =>
        (p.nome + ' ' + (p.descricao || '')).toLowerCase().includes(filtro.toLowerCase())
      );

      encontrados.forEach(p => {
        const card = document.createElement('article');
        card.className = 'produto';

        const foto = document.createElement('div');
        foto.className = 'foto';

        if (p.foto) {
          const img = document.createElement('img');
          img.src = p.foto;
          img.alt = p.nome;
          img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:10px';
          img.onerror = () => { foto.textContent = '📦'; };
          foto.appendChild(img);
        } else {
          foto.textContent = '📦';
        }

        const titulo = document.createElement('h3');
        titulo.textContent = p.nome;

        const detalhe = document.createElement('p');
        detalhe.textContent = p.descricao || '';

        const preco = document.createElement('div');
        preco.className = 'preco';
        preco.textContent = (Number(p.preco_centavos) / 100).toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL'
        });

        const botao = document.createElement('button');
        botao.className = 'comprar';
        botao.type = 'button';
        botao.textContent = 'COMPRAR';

        botao.addEventListener('click', async () => {
          const cliente_nome = prompt('Digite seu nome:');
          if (!cliente_nome) return;

          const cliente_whatsapp = prompt('Digite seu WhatsApp com DDD:');
          if (!cliente_whatsapp) return;

          const quantidade = Number(prompt('Quantidade desejada:', '1'));
          if (!Number.isSafeInteger(quantidade) || quantidade < 1) {
            alert('Quantidade inválida.');
            return;
          }

          const escolha = prompt('Forma de pagamento:\n1 - PIX\n2 - Cartão');
          if (escolha === null) return;

          const forma_pagamento = escolha.trim() === '1' ? 'pix'
            : escolha.trim() === '2' ? 'cartao' : '';

          if (!forma_pagamento) {
            alert('Escolha PIX ou cartão.');
            return;
          }

          botao.disabled = true;
          botao.textContent = 'REGISTRANDO...';

          try {
            const resposta = await fetch('/api/pedidos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                slug,
                cliente_nome,
                cliente_whatsapp,
                forma_pagamento,
                itens: [{ produto_id: p.id, quantidade }]
              })
            });

            const resultado = await resposta.json();

            if (!resposta.ok) {
              throw new Error(resultado.erro || 'Não foi possível registrar o pedido.');
            }

            const total = (resultado.total_centavos / 100).toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL'
            });

            alert('Pedido número ' + resultado.pedido_id +
              ' registrado!\nTotal: ' + total +
              '\nPagamento escolhido: ' +
              (forma_pagamento === 'pix' ? 'PIX' : 'Cartão') +
              '\nAguardando confirmação do pagamento.');
          } catch (erro) {
            alert(erro.message);
          } finally {
            botao.disabled = false;
            botao.textContent = 'COMPRAR';
          }
        });

        card.append(foto, titulo, detalhe, preco, botao);
        lista.appendChild(card);
      });

      aviso.textContent = encontrados.length
        ? encontrados.length + ' produto(s) disponível(is).'
        : 'Nenhum produto encontrado nesta loja.';
    }

    mostrarProdutos();
    busca.addEventListener('input', () => mostrarProdutos(busca.value));

  } catch (erro) {
    nome.textContent = 'Não foi possível carregar a vitrine';
    descricao.textContent = 'Confira o endereço da loja.';
    lista.hidden = true;
    aviso.textContent = erro.message;
  }
})();
