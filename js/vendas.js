const dinheiro = n => n.toLocaleString('pt-BR', {
  style: 'currency',
  currency: 'BRL'
});

function calcularVenda() {
  const numero = id => Number(
    document.getElementById(id).value.replace(',', '.')
  ) || 0;

  const preco = numero('vPreco');
  const quantidade = numero('vQuantidade');
  const custo = numero('vCusto');
  const desconto = numero('vDesconto');
  const comissao = numero('vComissao');

  if (preco <= 0 || quantidade <= 0) {
    alert('Informe o preço e a quantidade corretamente.');
    return;
  }

  const subtotal = preco * quantidade;
  const total = subtotal * (1 - desconto / 100);
  const custoTotal = custo * quantidade;
  const lucro = total - custoTotal;
  const valorComissao = total * comissao / 100;

  document.getElementById('vTotal').textContent = dinheiro(total);
  document.getElementById('vLucro').textContent = dinheiro(lucro);
  document.getElementById('vValorComissao').textContent = dinheiro(valorComissao);
  document.getElementById('vResultado').style.display = 'block';
}

function limparVenda() {
  ['vPreco','vQuantidade','vCusto','vDesconto','vComissao'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('vResultado').style.display = 'none';
}


let produtosVenda = [];
try {
  produtosVenda = JSON.parse(localStorage.getItem('imperioProdutos') || '[]');
} catch (e) {
  produtosVenda = [];
}

function mostrarProdutos() {
  const lista = document.getElementById('produtoSalvo');
  if (!lista) return;
  lista.replaceChildren();
  const inicio = document.createElement('option');
  inicio.value = '';
  inicio.textContent = 'Escolha um produto';
  lista.appendChild(inicio);

  produtosVenda.forEach((produto, indice) => {
    const opcao = document.createElement('option');
    opcao.value = indice;
    opcao.textContent = produto.nome;
    lista.appendChild(opcao);
  });
}

function cadastrarProduto() {
  const nome = document.getElementById('pNome').value.trim();
  const preco = Number(document.getElementById('pPreco').value);
  const custo = Number(document.getElementById('pCusto').value);

  if (!nome || preco <= 0 || custo < 0) {
    alert('Preencha o nome, o preço e o custo corretamente.');
    return;
  }

  produtosVenda.push({ nome, preco, custo });
  localStorage.setItem('imperioProdutos', JSON.stringify(produtosVenda));

  document.getElementById('pNome').value = '';
  document.getElementById('pPreco').value = '';
  document.getElementById('pCusto').value = '';
  mostrarProdutos();
  alert('Produto salvo com sucesso!');
}

function usarProduto() {
  const indice = document.getElementById('produtoSalvo').value;
  if (indice === '') {
    alert('Escolha um produto cadastrado.');
    return;
  }

  const produto = produtosVenda[Number(indice)];
  if (!produto) return;

  document.getElementById('vPreco').value = produto.preco;
  document.getElementById('vCusto').value = produto.custo;
  document.getElementById('vQuantidade').value = 1;
  document.getElementById('vDesconto').value = '';
  document.getElementById('vComissao').value = '';

  document.getElementById('vPreco').dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('vCusto').dispatchEvent(new Event('input', { bubbles: true }));
  alert('Produto ' + produto.nome + ' carregado na venda!');
}

mostrarProdutos();


function toggleFerramentas() {
  const painel = document.getElementById('painelFerramentas');
  const botao = document.getElementById('botaoFerramentas');
  painel.hidden = !painel.hidden;
  document.querySelector('main.calculadora').classList.toggle('ferramentas-abertas', !painel.hidden);
  botao.textContent = painel.hidden
    ? '⚙️ FERRAMENTAS'
    : '✖️ FECHAR FERRAMENTAS';
}

let carrinhoImperial = [];

try {
  carrinhoImperial = JSON.parse(localStorage.getItem('imperioCarrinho') || '[]');
  if (!Array.isArray(carrinhoImperial)) carrinhoImperial = [];
} catch (e) {
  carrinhoImperial = [];
}

function salvarCarrinho() {
  localStorage.setItem('imperioCarrinho', JSON.stringify(carrinhoImperial));
}

function adicionarCarrinho() {
  const indice = document.getElementById('produtoSalvo').value;
  const quantidade = Number(document.getElementById('quantidadeCarrinho').value);

  if (indice === '') {
    alert('Selecione um produto cadastrado primeiro.');
    return;
  }

  if (!Number.isInteger(quantidade) || quantidade < 1) {
    alert('Informe uma quantidade válida.');
    return;
  }

  const produto = produtosVenda[Number(indice)];
  if (!produto) return;

  const existente = carrinhoImperial.find(item => item.nome === produto.nome);

  if (existente) {
    existente.quantidade += quantidade;
  } else {
    carrinhoImperial.push({
      nome: produto.nome,
      preco: produto.preco,
      custo: produto.custo,
      quantidade
    });
  }

  salvarCarrinho();
  mostrarCarrinho();
  document.getElementById('quantidadeCarrinho').value = 1;
}

function removerCarrinho(indice) {
  carrinhoImperial.splice(indice, 1);
  salvarCarrinho();
  mostrarCarrinho();
}

function limparCarrinho() {
  if (!carrinhoImperial.length) return;
  if (!confirm('Deseja esvaziar o carrinho?')) return;
  carrinhoImperial = [];
  salvarCarrinho();
  mostrarCarrinho();
}

function mostrarCarrinho() {
  const lista = document.getElementById('listaCarrinho');
  if (!lista) return;

  lista.replaceChildren();

  let total = 0;
  let custoTotal = 0;

  carrinhoImperial.forEach((item, indice) => {
    total += item.preco * item.quantidade;
    custoTotal += item.custo * item.quantidade;

    const linha = document.createElement('li');
    const texto = document.createElement('span');
    texto.textContent = item.nome + ' — ' + item.quantidade +
      ' un. — ' + dinheiro(item.preco * item.quantidade);

    const remover = document.createElement('button');
    remover.type = 'button';
    remover.textContent = '✖';
    remover.setAttribute('aria-label', 'Remover ' + item.nome);
    remover.addEventListener('click', () => removerCarrinho(indice));

    linha.append(texto, remover);
    lista.appendChild(linha);
  });

  document.getElementById('totalCarrinho').textContent = dinheiro(total);
  document.getElementById('custoCarrinho').textContent = dinheiro(custoTotal);
  document.getElementById('lucroCarrinho').textContent = dinheiro(total - custoTotal);
}

mostrarCarrinho();
