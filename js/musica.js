
const escolherMusica = document.getElementById('escolherMusica');
const arquivoMusica = document.getElementById('arquivoMusica');
const playerMusica = document.getElementById('playerMusica');
const volumeMusica = document.getElementById('volumeMusica');

let musicaURL = null;
playerMusica.volume = 0.25;

const bancoMusica = indexedDB.open('ImperioCalculadora', 1);

bancoMusica.onupgradeneeded = () => {
  const db = bancoMusica.result;
  if (!db.objectStoreNames.contains('temas')) {
    db.createObjectStore('temas');
  }
};

bancoMusica.onsuccess = () => {
  const db = bancoMusica.result;
  const busca = db.transaction('temas', 'readonly')
    .objectStore('temas').get('musica');

  busca.onsuccess = () => {
    if (busca.result) carregarMusica(busca.result);
  };
};

escolherMusica.addEventListener('click', () => {
  arquivoMusica.click();
});

arquivoMusica.addEventListener('change', () => {
  const arquivo = arquivoMusica.files[0];
  if (!arquivo || !arquivo.type.startsWith('audio/')) return;

  const db = bancoMusica.result;
  const salvar = db.transaction('temas', 'readwrite');
  salvar.objectStore('temas').put(arquivo, 'musica');
  salvar.oncomplete = () => carregarMusica(arquivo);
});

function carregarMusica(arquivo) {
  if (musicaURL) URL.revokeObjectURL(musicaURL);
  musicaURL = URL.createObjectURL(arquivo);
  playerMusica.src = musicaURL;
  playerMusica.load();
}

volumeMusica.addEventListener('input', () => {
  playerMusica.volume = Number(volumeMusica.value);
});
