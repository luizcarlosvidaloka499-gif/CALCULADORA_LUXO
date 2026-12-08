
const seletorTema = document.getElementById('fotoTema');
const botaoOriginal = document.getElementById('temaOriginal');
const calculadora = document.querySelector('.calculadora');
const abrirGaleria = document.getElementById('abrirGaleria');
const galeriaTemas = document.getElementById('galeriaTemas');

abrirGaleria.addEventListener('click', () => {
  galeriaTemas.hidden = !galeriaTemas.hidden;
  abrirGaleria.setAttribute('aria-expanded', String(!galeriaTemas.hidden));
});

const temas = {
  azul: 'radial-gradient(circle at top, #315b91, #101b36 65%, #050914)',
  roxo: 'radial-gradient(circle at top, #843bb5, #32104e 65%, #10051c)',
  dourado: 'radial-gradient(circle at top, #b58a35, #49300d 65%, #171006)'
};

const banco = indexedDB.open('ImperioCalculadora', 1);

banco.onupgradeneeded = () => {
  banco.result.createObjectStore('temas');
};

banco.onsuccess = () => {
  const db = banco.result;

  const tx = db.transaction('temas', 'readonly');
  const loja = tx.objectStore('temas');
  const buscaTema = loja.get('tema');
  const buscaFoto = loja.get('foto');

  buscaTema.onsuccess = () => {
    if (buscaTema.result && temas[buscaTema.result]) {
      aplicarTemaPronto(buscaTema.result);
    }
  };

  buscaFoto.onsuccess = () => {
    if (buscaFoto.result && !buscaTema.result) {
      aplicarFoto(buscaFoto.result);
    }
  };

  document.querySelectorAll('[data-tema]').forEach(botao => {
    botao.addEventListener('click', () => {
      const nome = botao.dataset.tema;
      const salvar = db.transaction('temas', 'readwrite');
      const loja = salvar.objectStore('temas');
      loja.delete('foto');
      loja.put(nome, 'tema');
      salvar.oncomplete = () => aplicarTemaPronto(nome);
    });
  });

  seletorTema.addEventListener('change', () => {
    const foto = seletorTema.files[0];
    if (!foto || !foto.type.startsWith('image/')) return;

    const salvar = db.transaction('temas', 'readwrite');
    const loja = salvar.objectStore('temas');
    loja.delete('tema');
    loja.put(foto, 'foto');
    salvar.oncomplete = () => aplicarFoto(foto);
  });

  botaoOriginal.addEventListener('click', () => {
    calculadora.style.backgroundImage = '';
    const salvar = db.transaction('temas', 'readwrite');
    const loja = salvar.objectStore('temas');
    loja.delete('foto');
    loja.delete('tema');
    seletorTema.value = '';
  });
};

function aplicarTemaPronto(nome) {
  calculadora.style.backgroundImage = temas[nome];
  calculadora.style.backgroundSize = '100% 100%';
  calculadora.style.backgroundPosition = 'center';
}

function aplicarFoto(arquivo) {
  if (window.fotoTemaURL) URL.revokeObjectURL(window.fotoTemaURL);
  window.fotoTemaURL = URL.createObjectURL(arquivo);
  calculadora.style.backgroundImage =
    'linear-gradient(rgba(0,0,0,.15),rgba(0,0,0,.15)),url("' + window.fotoTemaURL + '")';
  calculadora.style.backgroundSize = '100% 100%';
  calculadora.style.backgroundPosition = 'center';
}
