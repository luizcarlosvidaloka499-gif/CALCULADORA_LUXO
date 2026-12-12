let atual = '0';
let anterior = null;
let operador = null;
let novoNumero = false;
let resultadoCalculado = null;

const visor = document.getElementById('resultado');
const historico = document.getElementById('historico');

function simbolo(op) {
  return {'*':'×','/':'÷','+':'+','-':'−'}[op] || op;
}

function atualizarConta() {
  if (operador !== null) {
    historico.textContent = anterior + ' ' + simbolo(operador) + ' ' + (novoNumero ? '' : atual);
  } else {
    historico.textContent = atual;
  }
}

function falarDigito(n) {
  if (!('speechSynthesis' in window)) return;

  const nomes = {
    '0': 'zero', '1': 'um', '2': 'dois',
    '3': 'três', '4': 'quatro', '5': 'cinco',
    '6': 'seis', '7': 'sete', '8': 'oito',
    '9': 'nove', '.': 'vírgula'
  };

  const fala = new SpeechSynthesisUtterance(nomes[n] || n);
  fala.lang = 'pt-BR';
  fala.rate = 1;
  fala.volume = 1;
  speechSynthesis.resume();
  speechSynthesis.speak(fala);
}

function numero(n) {
  falarDigito(n);
  if (novoNumero) {
    atual = n === '.' ? '0.' : n;
    novoNumero = false;
  } else if (n === '.') {
    if (!atual.includes('.')) atual += '.';
  } else {
    atual = atual === '0' ? n : atual + n;
  }
  resultadoCalculado = null;
  visor.textContent = '';
  atualizarConta();
}

function operar(op) {
  if (operador !== null && !novoNumero) calcular();
  anterior = Number(atual);
  operador = op;
  novoNumero = true;
  resultadoCalculado = null;
  visor.textContent = '';
  atualizarConta();
}

function calcular() {
  if (anterior === null || operador === null || novoNumero) return;

  const a = anterior;
  const b = Number(atual);
  let r;

  switch (operador) {
    case '+': r = a + b; break;
    case '-': r = a - b; break;
    case '*': r = a * b; break;
    case '/':
      if (b === 0) {
        historico.textContent = 'Não é possível dividir por zero';
        return;
      }
      r = a / b;
      break;
  }

  if (!Number.isFinite(r)) return;

  historico.textContent = a + ' ' + simbolo(operador) + ' ' + b;
  atual = String(Number(r.toPrecision(12)));
  registrarConta(`${a} ${simbolo(operador)} ${b} = ${atual}`);
  resultadoCalculado = atual;
  visor.textContent = atual.replace('.', ',');
  historico.textContent += ' =';
  anterior = null;
  operador = null;
  novoNumero = true;
  setTimeout(() => falarResultado(), 300);
}

function limpar() {
  atual = '0';
  anterior = null;
  operador = null;
  novoNumero = false;
  resultadoCalculado = null;
  historico.textContent = 'Sua experiência premium';
  visor.textContent = '';
}

function apagar() {
  if (novoNumero) return;
  atual = atual.length > 1 ? atual.slice(0, -1) : '0';
  resultadoCalculado = null;
  visor.textContent = '';
  atualizarConta();
}

function porcentagem() {
  atual = String(Number(atual) / 100);
  resultadoCalculado = null;
  visor.textContent = '';
  atualizarConta();
}

function falarResultado() {
  if (resultadoCalculado === null) {
    historico.textContent = 'Faça uma conta primeiro';
    return;
  }
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const fala = new SpeechSynthesisUtterance(
    'O resultado é ' + resultadoCalculado.replace('.', ' vírgula ')
  );
  fala.lang = 'pt-BR';
  fala.rate = 0.9;
  fala.volume = 1;
  setTimeout(() => {
    speechSynthesis.resume();
    speechSynthesis.speak(fala);
  }, 100);
}

function ouvirComando() {
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!Reconhecimento) {
    historico.textContent = 'Reconhecimento de voz indisponível neste navegador';
    return;
  }

  let reconhecimento;
  try {
    reconhecimento = new Reconhecimento();
  } catch (erro) {
    historico.textContent = 'Não foi possível iniciar o reconhecimento de voz';
    return;
  }

  reconhecimento.lang = 'pt-BR';
  historico.textContent = 'Estou ouvindo...';

  let recebeuResultado = false;

  reconhecimento.onresult = function(event) {
    recebeuResultado = true;

    const fala = event.results[0][0].transcript.toLowerCase();
    historico.textContent = 'Ouvi: ' + fala;

    const numeros = fala.match(/\d+(?:[.,]\d+)?/g);

    if (!numeros || numeros.length < 2) {
      historico.textContent = 'Não identifiquei a conta';
      return;
    }

    const a = Number(numeros[0].replace(',', '.'));
    const b = Number(numeros[1].replace(',', '.'));
    let op;
    let r;

    if (fala.includes('mais')) {
      op = '+';
      r = a + b;
    } else if (fala.includes('menos')) {
      op = '-';
      r = a - b;
    } else if (fala.includes('vezes')) {
      op = '*';
      r = a * b;
    } else if (fala.includes('dividido')) {
      op = '/';
      r = b === 0 ? NaN : a / b;
    } else {
      historico.textContent = 'Operação não reconhecida';
      return;
    }

    if (!Number.isFinite(r)) {
      historico.textContent = 'Não foi possível calcular essa conta';
      return;
    }

    atual = String(Number(r.toPrecision(12)));
    historico.textContent = a + ' ' + simbolo(op) + ' ' + b + ' =';
    registrarConta(a + ' ' + simbolo(op) + ' ' + b + ' = ' + atual);
    resultadoCalculado = atual;
    anterior = null;
    operador = null;
    novoNumero = true;
    visor.textContent = atual.replace('.', ',');
    falarResultado();
  };

  reconhecimento.onnomatch = function() {
    historico.textContent = 'Não consegui entender a conta. Tente novamente.';
  };

  reconhecimento.onend = function() {
    if (!recebeuResultado && historico.textContent === 'Estou ouvindo...') {
      historico.textContent = 'Não recebi a fala. Tente novamente.';
    }
  };

  reconhecimento.onerror = function(event) {
    historico.textContent = 'Erro no microfone: ' + event.error;
  };

  try {
    reconhecimento.start();
  } catch (erro) {
    historico.textContent = 'Não foi possível iniciar o microfone';
  }
}

function cientifica(tipo) {
  const n = Number(atual);
  let r;
  let expressao;

  switch (tipo) {
    case 'raiz':
      if (n < 0) {
        historico.textContent = 'Não existe raiz real para número negativo';
        return;
      }
      r = Math.sqrt(n);
      expressao = '√(' + n + ')';
      break;
    case 'quadrado':
      r = n ** 2;
      expressao = n + '²';
      break;
    case 'cubo':
      r = n ** 3;
      expressao = n + '³';
      break;
    case 'inverso':
      if (n === 0) {
        historico.textContent = 'Não é possível dividir por zero';
        return;
      }
      r = 1 / n;
      expressao = '1 ÷ ' + n;
      break;
  }

  if (!Number.isFinite(r)) return;

  atual = String(Number(r.toPrecision(12)));
  resultadoCalculado = atual;
  visor.textContent = atual.replace('.', ',');
  historico.textContent = expressao + ' =';
  anterior = null;
  operador = null;
  novoNumero = true;
  registrarConta(expressao + ' = ' + atual);
  setTimeout(() => falarResultado(), 300);
}

window.cientifica = cientifica;
window.numero = numero;
window.operar = operar;
window.calcular = calcular;
window.limpar = limpar;
window.apagar = apagar;
window.porcentagem = porcentagem;
window.falarResultado = falarResultado;
window.ouvirComando = ouvirComando;

visor.textContent = '';
historico.textContent = 'Sua experiência premium';


function testarVoz() {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    historico.textContent = 'Áudio de voz não disponível neste navegador';
    return;
  }

  try {
    const fala = new SpeechSynthesisUtterance('Teste de voz. Um, dois, três.');
    fala.lang = 'pt-BR';
    fala.volume = 1;
    fala.rate = 0.9;

    fala.onstart = function() {
      historico.textContent = 'Teste de áudio em andamento...';
    };

    fala.onend = function() {
      historico.textContent = 'Teste de áudio concluído';
    };

    fala.onerror = function(event) {
      historico.textContent = 'Erro no áudio: ' + event.error;
    };

    speechSynthesis.cancel();
    speechSynthesis.speak(fala);
  } catch (erro) {
    historico.textContent = 'Não foi possível reproduzir o teste de áudio';
  }
}

const abrirHistorico = document.getElementById('abrirHistorico');
const painelHistorico = document.getElementById('painelHistorico');
const listaContas = document.getElementById('listaContas');
const limparHistorico = document.getElementById('limparHistorico');

let contasSalvas = JSON.parse(localStorage.getItem('imperioHistorico') || '[]');

function mostrarHistorico() {
  listaContas.replaceChildren();

  contasSalvas.forEach(conta => {
    const item = document.createElement('li');
    const botao = document.createElement('button');

    botao.type = 'button';
    botao.textContent = conta;
    botao.addEventListener('click', () => {
      const resultado = conta.split('=').pop().trim();
      atual = resultado;
      resultadoCalculado = resultado;
      visor.textContent = resultado.replace('.', ',');
      anterior = null;
      operador = null;
      novoNumero = true;
      historico.textContent = 'Conta recuperada: ' + conta;
    });

    item.appendChild(botao);
    listaContas.appendChild(item);
  });
}

function registrarConta(conta) {
  contasSalvas.unshift(conta);
  contasSalvas = contasSalvas.slice(0, 20);
  localStorage.setItem('imperioHistorico', JSON.stringify(contasSalvas));
  mostrarHistorico();
}

abrirHistorico.addEventListener('click', () => {
  painelHistorico.hidden = !painelHistorico.hidden;
});

limparHistorico.addEventListener('click', () => {
  contasSalvas = [];
  localStorage.removeItem('imperioHistorico');
  mostrarHistorico();
});

mostrarHistorico();
