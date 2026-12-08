
(async () => {
  const nome = document.getElementById('nomeLoja');
  const status = document.getElementById('statusLoja');
  const mensagem = document.getElementById('mensagem');

  try {
    const resposta = await fetch('/api/minha-loja');
    if (!resposta.ok) throw new Error();
    const loja = await resposta.json();
    nome.textContent = loja.nome;
    status.textContent = 'Segmento: ' + loja.segmento;
    document.title = 'Painel - ' + loja.nome;

    const configResposta = await fetch('/api/configuracoes-pagamento');
    if (!configResposta.ok) throw new Error();
    const config = await configResposta.json();

    document.getElementById('pixAtivo').checked = !!config.pix_ativo;
    document.getElementById('pixTipo').value = config.pix_tipo || 'cpf';
    document.getElementById('pixChave').value = config.pix_chave || '';
    document.getElementById('cartaoAtivo').checked = !!config.cartao_ativo;
    document.getElementById('cartaoProvedor').value = config.cartao_provedor || '';
    document.getElementById('cartaoConta').value = config.cartao_conta_id || '';
  } catch {
    nome.textContent = 'Não foi possível carregar os dados da loja.';
    status.textContent = 'Entre novamente na sua conta.';
  }

  document.getElementById('salvarPagamento').addEventListener('click', async () => {
    mensagem.textContent = 'Salvando...';

    const dados = {
      pix_ativo: document.getElementById('pixAtivo').checked,
      pix_tipo: document.getElementById('pixTipo').value,
      pix_chave: document.getElementById('pixChave').value.trim(),
      cartao_ativo: document.getElementById('cartaoAtivo').checked,
      cartao_provedor: document.getElementById('cartaoProvedor').value.trim(),
      cartao_conta_id: document.getElementById('cartaoConta').value.trim()
    };

    try {
      const resposta = await fetch('/api/configuracoes-pagamento', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(dados)
      });
      const resultado = await resposta.json();
      if (!resposta.ok) throw new Error(resultado.erro || 'Não foi possível salvar.');
      mensagem.textContent = 'Configurações salvas com sucesso!';
      mensagem.style.color = 'green';
    } catch (erro) {
      mensagem.textContent = erro.message;
      mensagem.style.color = 'red';
    }
  });
})();
