
const form = document.getElementById('formProduto');
const mensagem = document.getElementById('mensagem');
const lista = document.getElementById('listaProdutos');
const botao = document.getElementById('btnSalvar');
const campoFoto = document.getElementById('foto');
let produtoEditando = null;

function mostrarProdutos(produtos) {
  lista.replaceChildren();

  if (!produtos.length) {
    lista.textContent = 'Nenhum produto cadastrado ainda.';
    return;
  }

  for (const produto of produtos) {
    const item = document.createElement('article');
    item.className = 'produto';

    if (produto.foto) {
      const imagem = document.createElement('img');
      imagem.src = produto.foto;
      imagem.alt = 'Foto de ' + produto.nome;
      item.append(imagem);
    }

    const nome = document.createElement('strong');
    nome.textContent = produto.nome;

    const descricao = document.createElement('p');
    descricao.textContent = produto.descricao || 'Sem descrição';

    const preco = document.createElement('p');
    preco.className = 'preco';
    preco.textContent = (produto.preco_centavos / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });

    const estoque = document.createElement('p');
    estoque.textContent = 'Estoque: ' + produto.estoque;

    const editar = document.createElement('button');
    editar.type = 'button';
    editar.textContent = '✏️ Editar';
    editar.onclick = () => {
      produtoEditando = produto.id;
      form.elements.nome.value = produto.nome;
      form.elements.descricao.value = produto.descricao || '';
      form.elements.preco.value = (produto.preco_centavos / 100).toFixed(2).replace('.', ',');
      form.elements.estoque.value = produto.estoque;
      botao.textContent = 'Atualizar produto';
      mensagem.textContent = 'Editando: ' + produto.nome;
      form.scrollIntoView({behavior: 'smooth'});
    };

    const excluir = document.createElement('button');
    excluir.type = 'button';
    excluir.textContent = '🗑️ Excluir';
    excluir.style.background = '#a83250';
    excluir.onclick = () => excluirProduto(produto.id, produto.nome);

    item.append(nome, descricao, preco, estoque, editar, excluir);
    lista.append(item);
  }
}

async function carregarProdutos() {
  try {
    const resposta = await fetch('/api/produtos');
    if (resposta.status === 401) {
      location.href = 'login.html';
      return;
    }
    if (!resposta.ok) throw new Error();
    const dados = await resposta.json();
    mostrarProdutos(dados.produtos || []);
  } catch {
    lista.textContent = 'Não foi possível carregar os produtos.';
  }
}

async function excluirProduto(id, nome) {
  if (!confirm('Deseja realmente excluir o produto ' + nome + '?')) return;

  try {
    const resposta = await fetch('/api/produtos/' + encodeURIComponent(id), {
      method: 'DELETE'
    });
    const resultado = await resposta.json();

    if (resposta.status === 401) {
      location.href = 'login.html';
      return;
    }
    if (!resposta.ok) throw new Error(resultado.erro || 'Erro ao excluir.');

    mensagem.textContent = 'Produto excluído com sucesso!';
    await carregarProdutos();
  } catch (erro) {
    mensagem.textContent = erro.message || 'Não foi possível excluir.';
  }
}

form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  mensagem.textContent = '';
  botao.disabled = true;
  botao.textContent = produtoEditando ? 'Atualizando...' : 'Salvando...';

  const dados = {
    nome: form.elements.nome.value.trim(),
    descricao: form.elements.descricao.value.trim(),
    preco: form.elements.preco.value.trim(),
    estoque: Number(form.elements.estoque.value)
  };

  try {
    const resposta = await fetch(
      produtoEditando
        ? '/api/produtos/' + encodeURIComponent(produtoEditando)
        : '/api/produtos',
      {
        method: produtoEditando ? 'PUT' : 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(dados)
      }
    );

    const resultado = await resposta.json();

    if (resposta.status === 401) {
      location.href = 'login.html';
      return;
    }
    if (!resposta.ok) throw new Error(resultado.erro || 'Erro ao salvar.');

    const idProduto = produtoEditando || resultado.id;
    const arquivoFoto = campoFoto.files[0];

    if (arquivoFoto) {
      const dadosFoto = new FormData();
      dadosFoto.append('foto', arquivoFoto);

      const respostaFoto = await fetch(
        '/api/produtos/' + encodeURIComponent(idProduto) + '/foto',
        { method: 'POST', body: dadosFoto }
      );

      if (respostaFoto.status === 401) {
        location.href = 'login.html';
        return;
      }

      const resultadoFoto = await respostaFoto.json();

      if (!respostaFoto.ok) {
        produtoEditando = null;
        form.reset();
        mensagem.textContent = 'Produto salvo, mas a foto não foi enviada: ' +
          (resultadoFoto.erro || 'Tente novamente editando o produto.');
        await carregarProdutos();
        return;
      }
    }

    mensagem.textContent = produtoEditando
      ? 'Produto atualizado com sucesso!'
      : 'Produto cadastrado com sucesso!';

    produtoEditando = null;
    form.reset();
    await carregarProdutos();
  } catch (erro) {
    mensagem.textContent = erro.message || 'Não foi possível salvar.';
  } finally {
    botao.disabled = false;
    botao.textContent = 'Salvar produto';
  }
});

carregarProdutos();
