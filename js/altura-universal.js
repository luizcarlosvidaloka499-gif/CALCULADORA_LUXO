(() => {
  const limparEscalaAntiga = () => {
    const coluna = document.querySelector('.coluna-calculadora');
    const fundo = coluna?.querySelector('.calculadora-fundo');
    for (const elemento of [coluna, fundo]) {
      if (!elemento) continue;
      elemento.style.removeProperty('transform');
      elemento.style.removeProperty('transform-origin');
      elemento.style.removeProperty('height');
    }
  };
  window.addEventListener('DOMContentLoaded', limparEscalaAntiga);
  window.addEventListener('load', limparEscalaAntiga);
  window.addEventListener('resize', limparEscalaAntiga);
})();
