document.addEventListener('DOMContentLoaded', () => {
  const ambientes = [
    document.querySelector('.calculadora-fundo'),
    document.getElementById('painelFerramentas')
  ];

  const opcoes = [
    { nome: 'DESLIGADO', simbolo: '○', classe: '' },
    { nome: 'CORAÇÕES', simbolo: '❤️', classe: 'efeito-coracoes' },
    { nome: 'DOURADO', simbolo: '✨', classe: 'efeito-dourado' },
    { nome: 'ESTRELAS', simbolo: '⭐', classe: 'efeito-estrelas' },
    { nome: 'BOLHAS', simbolo: '🫧', classe: 'efeito-bolhas' },
    { nome: 'BORBOLETAS', simbolo: '🦋', classe: 'efeito-borboletas' },
    { nome: 'VAGALUMES', simbolo: '🌟', classe: 'efeito-vagalumes' },
    { nome: 'PÉTALAS', simbolo: '🌸', classe: 'efeito-petalas' },
    { nome: 'NEVE', simbolo: '❄️', classe: 'efeito-neve' },
    { nome: 'CONFETES', simbolo: '🎉', classe: 'efeito-confetes' }
  ];

  ambientes.forEach((ambiente, indice) => {
    if (!ambiente) return;

    ambiente.classList.add('ambiente-efeitos');

    const camada = document.createElement('div');
    camada.className = 'efeitos-camada';
    camada.setAttribute('aria-hidden', 'true');

    for (let i = 0; i < 12; i++) {
      const particula = document.createElement('span');
      particula.className = 'particula';
      particula.style.setProperty('--posicao', `${(i * 37) % 100}%`);
      particula.style.setProperty('--atraso', `${(i % 6) * -1.8}s`);
      particula.style.setProperty('--duracao', `${7 + (i % 5)}s`);
      camada.appendChild(particula);
    }

    ambiente.prepend(camada);

    let atual = Number(localStorage.getItem(`efeito-painel-${indice}`) || 0);
    if (!Number.isInteger(atual) || atual < 0 || atual > 3) atual = 0;

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'botao-efeitos';

    function atualizar() {
      ambiente.classList.remove(...opcoes.slice(1).map(o => o.classe));
      if (opcoes[atual].classe) {
        ambiente.classList.add(opcoes[atual].classe);
      }
      botao.textContent = `✨ EFEITOS: ${opcoes[atual].nome}`;
      localStorage.setItem(`efeito-painel-${indice}`, atual);
    }

    botao.addEventListener('click', () => {
      atual = (atual + 1) % opcoes.length;
      atualizar();
    });

    ambiente.appendChild(botao);
    atualizar();
  });
});
