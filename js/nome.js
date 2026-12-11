document.addEventListener('DOMContentLoaded', () => {
  function configurarTitulo(config) {
    const titulo = document.querySelector(config.seletor);
    const abrir = document.getElementById(config.abrir);
    const painel = document.getElementById(config.painel);
    const nome = document.getElementById(config.nome);
    const cor = document.getElementById(config.cor);
    const fonte = document.getElementById(config.fonte);
    const efeito = document.getElementById(config.efeito);
    const restaurar = document.getElementById(config.restaurar);

    if (!titulo || !abrir || !painel || !nome || !cor || !fonte || !efeito || !restaurar) return;

    function aplicar() {
      const dados = {
        nome: nome.value.trim().slice(0, 32),
        cor: cor.value,
        fonte: fonte.value,
        efeito: efeito.value
      };

      titulo.textContent = dados.nome || config.original;

      [...titulo.classList].forEach(classe => {
        if (/^nome-(cor|fonte|efeito)-/.test(classe)) {
          titulo.classList.remove(classe);
        }
      });

      titulo.classList.add('nome-cor-' + dados.cor);
      titulo.classList.add('nome-fonte-' + dados.fonte);
      titulo.classList.add('nome-efeito-' + dados.efeito);

      try {
        localStorage.setItem(config.chave, JSON.stringify(dados));
      } catch (erro) {
        console.warn('Não foi possível salvar esta personalização.');
      }
    }

    abrir.addEventListener('click', () => {
      painel.hidden = !painel.hidden;
      abrir.setAttribute('aria-expanded', String(!painel.hidden));
    });

    [nome, cor, fonte, efeito].forEach(controle => {
      controle.addEventListener('input', aplicar);
      controle.addEventListener('change', aplicar);
    });

    restaurar.addEventListener('click', () => {
      nome.value = '';
      cor.value = 'dourado';
      fonte.value = 'classica';
      efeito.value = 'nenhum';
      aplicar();
    });

    try {
      const salvo = JSON.parse(localStorage.getItem(config.chave) || 'null');

      if (salvo) {
        nome.value = typeof salvo.nome === 'string' ? salvo.nome.slice(0, 32) : '';

        [cor, fonte, efeito].forEach((controle, indice) => {
          const valores = [salvo.cor, salvo.fonte, salvo.efeito];
          if ([...controle.options].some(opcao => opcao.value === valores[indice])) {
            controle.value = valores[indice];
          }
        });
      }
    } catch (erro) {
      console.warn('Não foi possível recuperar esta personalização.');
    }

    aplicar();
  }

  configurarTitulo({
    seletor: '.calculadora-fundo header h1',
    abrir: 'abrirPersonalizacao',
    painel: 'painelPersonalizacao',
    nome: 'nomePersonalizado',
    cor: 'corNome',
    fonte: 'fonteNome',
    efeito: 'efeitoNome',
    restaurar: 'restaurarNome',
    original: 'IMPÉRIO DOS BRASÕES',
    chave: 'personalizacao-titulo-imperio'
  });

  configurarTitulo({
    seletor: '#painelFerramentas .cabecalho-ferramentas h1',
    abrir: 'abrirPersonalizacaoFerramentas',
    painel: 'painelPersonalizacaoFerramentas',
    nome: 'nomePersonalizadoFerramentas',
    cor: 'corNomeFerramentas',
    fonte: 'fonteNomeFerramentas',
    efeito: 'efeitoNomeFerramentas',
    restaurar: 'restaurarNomeFerramentas',
    original: 'FERRAMENTAS IMPERIAIS',
    chave: 'personalizacao-titulo-ferramentas'
  });
});
