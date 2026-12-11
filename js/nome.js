document.addEventListener('DOMContentLoaded', () => {
  const titulo = document.querySelector('.calculadora-fundo header h1');
  const abrir = document.getElementById('abrirPersonalizacao');
  const painel = document.getElementById('painelPersonalizacao');
  const nome = document.getElementById('nomePersonalizado');
  const cor = document.getElementById('corNome');
  const fonte = document.getElementById('fonteNome');
  const efeito = document.getElementById('efeitoNome');
  const restaurar = document.getElementById('restaurarNome');

  if (!titulo || !abrir || !painel || !nome || !cor || !fonte || !efeito || !restaurar) return;

  const original = 'IMPÉRIO DOS BRASÕES';
  const chave = 'personalizacao-titulo-imperio';

  function aplicar() {
    const dados = {
      nome: nome.value.trim().slice(0, 32),
      cor: cor.value,
      fonte: fonte.value,
      efeito: efeito.value
    };

    titulo.textContent = dados.nome || original;
    titulo.className = '';
    titulo.classList.add('nome-cor-' + dados.cor);
    titulo.classList.add('nome-fonte-' + dados.fonte);
    titulo.classList.add('nome-efeito-' + dados.efeito);

    localStorage.setItem(chave, JSON.stringify(dados));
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
    const salvo = JSON.parse(localStorage.getItem(chave) || 'null');
    if (salvo) {
      nome.value = typeof salvo.nome === 'string' ? salvo.nome.slice(0, 32) : '';
      if ([...cor.options].some(o => o.value === salvo.cor)) cor.value = salvo.cor;
      if ([...fonte.options].some(o => o.value === salvo.fonte)) fonte.value = salvo.fonte;
      if ([...efeito.options].some(o => o.value === salvo.efeito)) efeito.value = salvo.efeito;
    }
  } catch (erro) {
    console.warn('Não foi possível recuperar a personalização do título.');
  }

  aplicar();
});
