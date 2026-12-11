const temas = {
  azul: 'radial-gradient(circle at top, #315b91, #101b36 65%, #050914)',
  roxo: 'radial-gradient(circle at top, #843bb5, #32104e 65%, #10051c)',
  dourado: 'radial-gradient(circle at top, #b58a35, #49300d 65%, #171006)'
};

const ambientesTema = [
  {
    alvo: document.querySelector('.calculadora-fundo'),
    foto: document.getElementById('fotoTema'),
    original: document.getElementById('temaOriginal'),
    abrir: document.getElementById('abrirGaleria'),
    galeria: document.getElementById('galeriaTemas'),
    botoes: '[data-tema]',
    chaveFoto: 'foto-calculadora',
    chaveTema: 'tema-calculadora'
  },
  {
    alvo: document.getElementById('painelFerramentas'),
    foto: document.getElementById('fotoTemaFerramentas'),
    original: document.getElementById('temaOriginalFerramentas'),
    abrir: document.getElementById('abrirGaleriaFerramentas'),
    galeria: document.getElementById('galeriaTemasFerramentas'),
    botoes: '[data-tema-ferramentas]',
    chaveFoto: 'foto-ferramentas',
    chaveTema: 'tema-ferramentas'
  }
];

const banco = indexedDB.open('ImperioCalculadora', 1);

banco.onsuccess = () => {
  const db = banco.result;

  const leitura = db.transaction('temas', 'readonly');
  const loja = leitura.objectStore('temas');

  const dados = {
    temaCalc: loja.get('tema-calculadora'),
    fotoCalc: loja.get('foto-calculadora'),
    temaFerr: loja.get('tema-ferramentas'),
    fotoFerr: loja.get('foto-ferramentas'),
    temaAntigo: loja.get('tema'),
    fotoAntiga: loja.get('foto')
  };

  leitura.oncomplete = () => {
    const antigos = {};
    const gravar = db.transaction('temas', 'readwrite');
    const destino = gravar.objectStore('temas');

    if (dados.temaCalc.result === undefined && dados.temaAntigo.result) {
      destino.put(dados.temaAntigo.result, 'tema-calculadora');
      antigos.tema = true;
    }

    if (dados.fotoCalc.result === undefined && dados.fotoAntiga.result) {
      destino.put(dados.fotoAntiga.result, 'foto-calculadora');
      antigos.foto = true;
    }

    if (antigos.tema) destino.delete('tema');
    if (antigos.foto) destino.delete('foto');

    gravar.oncomplete = () => {
      ambientesTema.forEach((ambiente, indice) => {
        const tema = indice === 0
          ? (dados.temaCalc.result ?? dados.temaAntigo.result)
          : dados.temaFerr.result;

        const foto = indice === 0
          ? (dados.fotoCalc.result ?? dados.fotoAntiga.result)
          : dados.fotoFerr.result;

        configurarAmbiente(db, ambiente, tema, foto);
      });
    };
  };
};

banco.onerror = () => console.error('Não foi possível abrir os temas.');

function configurarAmbiente(db, config, temaSalvo, fotoSalva) {
  const { alvo, foto, original, abrir, galeria } = config;
  if (!alvo || !foto || !original || !abrir || !galeria) return;

  if (temaSalvo && temas[temaSalvo]) aplicarTema(alvo, temas[temaSalvo]);
  if (fotoSalva) aplicarFoto(alvo, fotoSalva, config.chaveFoto);

  abrir.addEventListener('click', () => {
    galeria.hidden = !galeria.hidden;
    abrir.setAttribute('aria-expanded', String(!galeria.hidden));
  });

  galeria.querySelectorAll(config.botoes).forEach(botao => {
    botao.addEventListener('click', () => {
      const nome = botao.dataset.tema || botao.dataset.temaFerramentas;
      if (!temas[nome]) return;

      const tx = db.transaction('temas', 'readwrite');
      const loja = tx.objectStore('temas');
      loja.delete(config.chaveFoto);
      loja.put(nome, config.chaveTema);

      tx.oncomplete = () => {
        const anterior = config.chaveFoto + '-url';
        if (window[anterior]) URL.revokeObjectURL(window[anterior]);
        window[anterior] = null;
        aplicarTema(alvo, temas[nome]);
        foto.value = '';
      };
    });
  });

  foto.addEventListener('change', () => {
    const arquivo = foto.files[0];
    if (!arquivo || !arquivo.type.startsWith('image/')) return;

    const tx = db.transaction('temas', 'readwrite');
    const loja = tx.objectStore('temas');
    loja.delete(config.chaveTema);
    loja.put(arquivo, config.chaveFoto);

    tx.oncomplete = () => aplicarFoto(alvo, arquivo, config.chaveFoto);
  });

  original.addEventListener('click', () => {
    const tx = db.transaction('temas', 'readwrite');
    const loja = tx.objectStore('temas');
    loja.delete(config.chaveFoto);
    loja.delete(config.chaveTema);

    tx.oncomplete = () => {
      const anterior = config.chaveFoto + '-url';
      if (window[anterior]) URL.revokeObjectURL(window[anterior]);
      window[anterior] = null;
      alvo.style.backgroundImage = '';
      foto.value = '';
    };
  });
}

function aplicarTema(alvo, fundo) {
  alvo.style.backgroundImage = fundo;
  alvo.style.backgroundSize = 'cover';
  alvo.style.backgroundPosition = 'center';
}

function aplicarFoto(alvo, arquivo, chave) {
  const nome = chave + '-url';
  if (window[nome]) URL.revokeObjectURL(window[nome]);
  window[nome] = URL.createObjectURL(arquivo);

  alvo.style.backgroundImage =
    'linear-gradient(rgba(0,0,0,.15),rgba(0,0,0,.15)),url("' + window[nome] + '")';
  alvo.style.backgroundSize = 'cover';
  alvo.style.backgroundPosition = 'center';
}
