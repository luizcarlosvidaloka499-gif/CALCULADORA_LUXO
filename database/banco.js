const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const pastaDados = process.env.DATA_DIR || __dirname;
require('node:fs').mkdirSync(pastaDados, { recursive: true });
const db = new DatabaseSync(path.join(pastaDados, 'imperio.db'));

db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS lojistas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    senha_hash TEXT NOT NULL,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS lojas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lojista_id INTEGER NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    segmento TEXT NOT NULL,
    whatsapp TEXT,
    slug TEXT NOT NULL UNIQUE,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (lojista_id) REFERENCES lojistas(id)
      ON DELETE CASCADE
  );
`);


db.exec(`
  CREATE TABLE IF NOT EXISTS produtos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL,
    nome TEXT NOT NULL,
    descricao TEXT DEFAULT '',
    preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
    estoque INTEGER NOT NULL DEFAULT 0 CHECK (estoque >= 0),
    foto TEXT DEFAULT '',
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (loja_id) REFERENCES lojas(id)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_produtos_loja
  ON produtos(loja_id);
`);


db.exec(`
  CREATE TABLE IF NOT EXISTS sessoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lojista_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    expira_em TEXT NOT NULL,
    FOREIGN KEY (lojista_id) REFERENCES lojistas(id)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessoes_lojista
  ON sessoes(lojista_id);
`);


db.exec(`
  CREATE TABLE IF NOT EXISTS pedidos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL,
    cliente_nome TEXT NOT NULL,
    cliente_whatsapp TEXT NOT NULL,
    total_centavos INTEGER NOT NULL CHECK (total_centavos >= 0),
    status TEXT NOT NULL DEFAULT 'aguardando_pagamento',
    forma_pagamento TEXT,
    pagamento_status TEXT NOT NULL DEFAULT 'pendente',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (loja_id) REFERENCES lojas(id)
  );

  CREATE TABLE IF NOT EXISTS pedido_itens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL,
    produto_id INTEGER NOT NULL,
    produto_nome TEXT NOT NULL,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0),
    FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
    FOREIGN KEY (produto_id) REFERENCES produtos(id)
  );
`);


db.exec(`
  CREATE TABLE IF NOT EXISTS configuracoes_pagamento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL UNIQUE,
    pix_ativo INTEGER NOT NULL DEFAULT 0,
    pix_tipo TEXT DEFAULT '',
    pix_chave TEXT DEFAULT '',
    cartao_ativo INTEGER NOT NULL DEFAULT 0,
    cartao_provedor TEXT DEFAULT '',
    cartao_conta_id TEXT DEFAULT '',
    FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE CASCADE
  );
`);


const colunasFoto = [
  ['foto_credito', "TEXT DEFAULT ''"],
  ['foto_licenca', "TEXT DEFAULT ''"],
  ['foto_fonte', "TEXT DEFAULT ''"]
];
const colunasExistentes = db.prepare('PRAGMA table_info(produtos)').all().map(c => c.name);
for (const [nome, tipo] of colunasFoto) {
  if (!colunasExistentes.includes(nome)) {
    db.exec(`ALTER TABLE produtos ADD COLUMN ${nome} ${tipo}`);
  }
}

console.log('Estrutura do banco criada com sucesso.');

db.exec("CREATE TABLE IF NOT EXISTS sessoes_admin (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, expira_em TEXT NOT NULL, criado_em TEXT DEFAULT CURRENT_TIMESTAMP)");

module.exports = db;

db.exec(`
  CREATE TABLE IF NOT EXISTS assinaturas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lojista_id INTEGER NOT NULL UNIQUE,
    valor_centavos INTEGER NOT NULL DEFAULT 3000,
    forma_pagamento TEXT NOT NULL DEFAULT 'pix',
    status TEXT NOT NULL DEFAULT 'pendente',
    vencimento_em TEXT,
    proxima_cobranca_em TEXT,
    provedor TEXT DEFAULT '',
    cobranca_id TEXT DEFAULT '',
    pix_copia_cola TEXT DEFAULT '',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (lojista_id) REFERENCES lojistas(id)
      ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS historico_assinaturas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assinatura_id INTEGER NOT NULL,
    valor_centavos INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendente',
    cobranca_id TEXT DEFAULT '',
    pago_em TEXT,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (assinatura_id) REFERENCES assinaturas(id)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_assinaturas_status
  ON assinaturas(status);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS aceite_termos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lojista_id INTEGER NOT NULL,
    versao TEXT NOT NULL,
    aceito_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (lojista_id) REFERENCES lojistas(id)
      ON DELETE CASCADE
  );
`);

(() => {
  const colunas = db.prepare('PRAGMA table_info(lojas)').all();

  if (!colunas.some(coluna => coluna.name === 'status')) {
    db.exec("ALTER TABLE lojas ADD COLUMN status TEXT NOT NULL DEFAULT 'ativa'");
  }
})();
