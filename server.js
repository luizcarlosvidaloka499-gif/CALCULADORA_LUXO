require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./database/banco');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '100kb' }));

app.post('/api/webhooks/mercado-pago', async (req, res) => {
  const segredo = process.env.MP_WEBHOOK_SECRET;
  const dataId = req.query['data.id'];

  if (!segredo) return res.sendStatus(503);
  if (!dataId) return res.sendStatus(400);

  try {
    const { WebhookSignatureValidator } = require('mercadopago');
    WebhookSignatureValidator.validate({
      xSignature: req.headers['x-signature'],
      xRequestId: req.headers['x-request-id'],
      dataId,
      secret: segredo
    });
  } catch (erro) {
    if (erro.name === 'InvalidWebhookSignatureError') return res.sendStatus(401);
    console.error('Erro na validação do webhook:', erro.message);
    return res.sendStatus(500);
  }

  try {
    const resposta = await fetch(
      'https://api.mercadopago.com/v1/orders/' + encodeURIComponent(dataId),
      { headers: { Authorization: 'Bearer ' + process.env.MERCADO_PAGO_ACCESS_TOKEN },
        signal: AbortSignal.timeout(15000) }
    );

    if (!resposta.ok) {
      console.error('Consulta da Order falhou:', resposta.status);
      return res.sendStatus(502);
    }

    const order = await resposta.json();
    const pagamento = order.transactions?.payments?.[0];

    if (order.status !== 'processed' ||
        pagamento?.status !== 'processed' ||
        pagamento?.payment_method?.id !== 'pix' ||
        Number(order.total_amount) !== 30 ||
        Number(pagamento.amount) !== 30) {
      return res.sendStatus(200);
    }

    const assinatura = db.prepare(`
      SELECT id, lojista_id FROM assinaturas WHERE cobranca_id = ?
    `).get(String(dataId));

    if (!assinatura ||
        order.external_reference !==
        `assinatura_${assinatura.id}_${assinatura.lojista_id}`) {
      return res.sendStatus(200);
    }

    const historico = db.prepare(`
      SELECT status FROM historico_assinaturas WHERE cobranca_id = ?
    `).get(String(dataId));

    if (!historico || historico.status === 'pago') {
      return res.sendStatus(200);
    }

    const atualizar = db.transaction(() => {
      db.prepare(`
        UPDATE assinaturas
        SET status = 'ativa',
            vencimento_em = date('now', '+1 month'),
            proxima_cobranca_em = date('now', '+1 month'),
            atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(assinatura.id);
      db.prepare("UPDATE lojas SET status = 'ativa' WHERE lojista_id = ?").run(assinatura.lojista_id);

      db.prepare(`
        UPDATE historico_assinaturas
        SET status = 'pago', pago_em = CURRENT_TIMESTAMP
        WHERE cobranca_id = ? AND status = 'pendente'
      `).run(String(dataId));
    });

    atualizar();
    console.log('Assinatura ativada após confirmação:', assinatura.id);
    return res.sendStatus(200);
  } catch (erro) {
    console.error('Erro ao processar webhook:', erro.message);
    return res.sendStatus(500);
  }
});


const pastaFotos = process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'uploads', 'produtos') : path.join(__dirname, 'uploads', 'produtos');
fs.mkdirSync(pastaFotos, { recursive: true });

const tiposFoto = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const uploadFoto = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, pastaFotos),
    filename: (req, file, cb) => {
      const nome = crypto.randomBytes(16).toString('hex');
      cb(null, nome + tiposFoto[file.mimetype]);
    }
  }),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!tiposFoto[file.mimetype]) {
      return cb(new Error('Envie uma imagem JPEG, PNG ou WebP.'));
    }
    cb(null, true);
  }
});


const DURACAO_SESSAO = 7 * 24 * 60 * 60 * 1000;
const tentativasLogin = new Map();
const tentativasLoginAdmin = new Map();

app.use((req, res, next) => {
  const bloqueados = [
    '/database', '/node_modules', '/server.js',
    '/package.json', '/package-lock.json'
  ];

  if (bloqueados.some(p =>
    req.path === p || req.path.startsWith(p + '/')
  )) {
    return res.sendStatus(404);
  }

  next();
});

function lerToken(req) {
  const cookies = (req.headers.cookie || '').split(';');

  for (const cookie of cookies) {
    const partes = cookie.trim().split('=');
    if (partes[0] === 'imperio_sessao') return partes.slice(1).join('=');
  }

  return '';
}

function buscarSessao(req) {
  const token = lerToken(req);

  if (!/^[a-f0-9]{64}$/.test(token)) return null;

  const hash = crypto.createHash('sha256').update(token).digest('hex');

  const sessao = db.prepare(`
    SELECT s.lojista_id, s.expira_em,
           l.id AS loja_id, l.nome AS nome_loja, l.slug, l.segmento
    FROM sessoes s
    JOIN lojas l ON l.lojista_id = s.lojista_id
    WHERE s.token_hash = ?
  `).get(hash);

  if (!sessao || Date.parse(sessao.expira_em) <= Date.now()) {
    db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hash);
    return null;
  }

  return sessao;
}

function exigirLogin(req, res, next) {
  try {
    req.sessao = buscarSessao(req);

    if (!req.sessao) {
      return res.status(401).json({ erro: 'Faça login para continuar.' });
    }

    next();
  } catch (erro) {
    console.error('Erro ao validar sessão:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível validar o acesso.' });
  }
}
function lerTokenAdmin(req) { const cookies = (req.headers.cookie || "").split(";"); for (const cookie of cookies) { const partes = cookie.trim().split("="); if (partes[0] === "imperio_admin") return partes.slice(1).join("="); } return ""; }

function exigirAdmin(req, res, next) { try { const token = lerTokenAdmin(req); if (!/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ erro: "Acesso administrativo necessário." }); const hash = crypto.createHash("sha256").update(token).digest("hex"); const sessao = db.prepare("SELECT expira_em FROM sessoes_admin WHERE token_hash = ?").get(hash); if (!sessao || Date.parse(sessao.expira_em) <= Date.now()) { db.prepare("DELETE FROM sessoes_admin WHERE token_hash = ?").run(hash); return res.status(401).json({ erro: "Sessão administrativa expirada." }); } next(); } catch (erro) { console.error("Erro ao validar administrador:", erro.message); return res.status(500).json({ erro: "Falha na validação administrativa." }); } }


app.post('/api/cadastro', (req, res) => {
  try {
    const {
      nomeResponsavel, nomeLoja, segmento,
      whatsapp, email, senha, aceitouTermos
    } = req.body || {};

    if (aceitouTermos !== true) {
      return res.status(400).json({ erro: 'Você precisa aceitar os Termos de Uso.' });
    }

    if (
      typeof nomeResponsavel !== 'string' ||
      typeof nomeLoja !== 'string' ||
      typeof segmento !== 'string' ||
      typeof email !== 'string' ||
      typeof senha !== 'string'
    ) {
      return res.status(400).json({ erro: 'Preencha os campos obrigatórios.' });
    }

    const nome = nomeResponsavel.trim();
    const loja = nomeLoja.trim();
    const categoria = segmento.trim();
    const enderecoEmail = email.trim().toLowerCase();

    if (
      nome.length < 2 || nome.length > 100 ||
      loja.length < 2 || loja.length > 100 ||
      categoria.length < 2 || categoria.length > 60 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enderecoEmail) ||
      enderecoEmail.length > 254 ||
      senha.length < 8 || senha.length > 72
    ) {
      return res.status(400).json({ erro: 'Confira os dados informados.' });
    }

    const existente = db.prepare(
      'SELECT id FROM lojistas WHERE email = ?'
    ).get(enderecoEmail);

    if (existente) {
      return res.status(409).json({ erro: 'Este e-mail já possui cadastro.' });
    }

    const senhaHash = bcrypt.hashSync(senha, 12);

    const slugBase = loja.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'loja';

    const slug = slugBase + '-' + crypto.randomBytes(4).toString('hex');

    db.exec('BEGIN');

    try {
      const lojista = db.prepare(
        'INSERT INTO lojistas (nome, email, senha_hash) VALUES (?, ?, ?)'
      ).run(nome, enderecoEmail, senhaHash);

      db.prepare(`
        INSERT INTO lojas (lojista_id, nome, segmento, whatsapp, slug, status)
        VALUES (?, ?, ?, ?, ?, 'aguardando_pagamento')
      `).run(
        Number(lojista.lastInsertRowid),
        loja,
        categoria,
        typeof whatsapp === 'string' ? whatsapp.trim().slice(0, 25) : '',
        slug
      );

      db.prepare(`
        INSERT INTO assinaturas (lojista_id, valor_centavos, forma_pagamento, status)
        VALUES (?, 3000, 'pix', 'pendente')
      `).run(Number(lojista.lastInsertRowid));

      db.prepare(`
        INSERT INTO aceite_termos (lojista_id, versao)
        VALUES (?, '1.0')
      `).run(Number(lojista.lastInsertRowid));

      db.exec('COMMIT');
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }

    return res.status(201).json({
      sucesso: true,
      mensagem: 'Cadastro realizado com sucesso!',
      loja: slug
    });
  } catch (erro) {
    console.error('Erro ao cadastrar lojista:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível concluir o cadastro.' });
  }
});

const atributoSecure = process.env.NODE_ENV === 'production' ? '; Secure' : '';



app.post("/api/admin/login", (req, res) => {
  try {
    const ip = req.ip || 'desconhecido';
    const agora = Date.now();
    let controle = tentativasLoginAdmin.get(ip);

    if (!controle || agora - controle.inicio > 15 * 60 * 1000) {
      controle = { inicio: agora, quantidade: 0 };
      tentativasLoginAdmin.set(ip, controle);
    }

    if (controle.quantidade >= 5) {
      return res.status(429).json({ erro: "Muitas tentativas. Aguarde 15 minutos." });
    }

    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_SENHA_HASH) {
      return res.status(503).json({ erro: "Acesso administrativo não configurado." });
    }

    const { email, senha } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof senha !== "string" ||
      email.trim().toLowerCase() !== process.env.ADMIN_EMAIL.trim().toLowerCase() ||
      !bcrypt.compareSync(senha, process.env.ADMIN_SENHA_HASH)
    ) {
      controle.quantidade++;
      return res.status(401).json({ erro: "E-mail ou senha inválidos." });
    }

    tentativasLoginAdmin.delete(ip);

    const token = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const expiracao = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    db.prepare("DELETE FROM sessoes_admin WHERE expira_em <= ?").run(new Date().toISOString());
    db.prepare("INSERT INTO sessoes_admin (token_hash, expira_em) VALUES (?, ?)").run(hash, expiracao);

    res.setHeader("Set-Cookie", "imperio_admin=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800" + atributoSecure);
    return res.json({ sucesso: true });
  } catch (erro) {
    console.error("Erro no login administrativo:", erro.message);
    return res.status(500).json({ erro: "Não foi possível entrar." });
  }
});

app.post('/api/login', (req, res) => {
  try {
    const ip = req.ip || 'desconhecido';
    const agora = Date.now();
    let controle = tentativasLogin.get(ip);

    if (!controle || agora - controle.inicio > 15 * 60 * 1000) {
      controle = { inicio: agora, quantidade: 0 };
      tentativasLogin.set(ip, controle);
    }

    if (controle.quantidade >= 5) {
      return res.status(429).json({
        erro: 'Muitas tentativas. Aguarde 15 minutos.'
      });
    }

    const { email, senha } = req.body || {};

    if (
      typeof email !== 'string' ||
      typeof senha !== 'string' ||
      email.length > 254 ||
      senha.length > 72
    ) {
      controle.quantidade++;
      return res.status(400).json({ erro: 'E-mail ou senha inválidos.' });
    }

    const lojista = db.prepare(`
      SELECT l.id, l.senha_hash, lj.slug
      FROM lojistas l
      JOIN lojas lj ON lj.lojista_id = l.id
      WHERE l.email = ?
    `).get(email.trim().toLowerCase());

    if (!lojista || !bcrypt.compareSync(senha, lojista.senha_hash)) {
      controle.quantidade++;
      return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });
    }

    tentativasLogin.delete(ip);

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiracao = new Date(Date.now() + DURACAO_SESSAO).toISOString();

    db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').run(
      new Date().toISOString()
    );

    db.prepare(`
      INSERT INTO sessoes (lojista_id, token_hash, expira_em)
      VALUES (?, ?, ?)
    `).run(lojista.id, tokenHash, expiracao);

    res.setHeader(
      'Set-Cookie',
      `imperio_sessao=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${atributoSecure}`
    );

    return res.json({
      sucesso: true,
      loja: lojista.slug
    });
  } catch (erro) {
    console.error('Erro no login:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível entrar.' });
  }
});

app.post('/api/logout', exigirLogin, (req, res) => {
  const token = lerToken(req);
  const hash = crypto.createHash('sha256').update(token).digest('hex');

  db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hash);

  res.setHeader(
    'Set-Cookie',
    'imperio_sessao=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
  );

  return res.json({ sucesso: true });
});

app.get('/api/minha-loja', exigirLogin, (req, res) => {
  return res.json({
    nome: req.sessao.nome_loja,
    segmento: req.sessao.segmento,
    slug: req.sessao.slug
  });
});




app.post('/api/assinatura/pix', exigirLogin, async (req, res) => {
  try {
    const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!token) {
      return res.status(503).json({ erro: 'Integração de pagamento não configurada.' });
    }

    const assinatura = db.prepare(`
      SELECT a.id, a.valor_centavos, a.status, a.cobranca_id,
             a.pix_copia_cola, a.provedor, l.email
      FROM assinaturas a
      JOIN lojistas l ON l.id = a.lojista_id
      WHERE a.lojista_id = ?
    `).get(req.sessao.lojista_id);

    if (!assinatura) {
      return res.status(404).json({ erro: 'Assinatura não encontrada.' });
    }
    if (assinatura.status === 'ativa') {
      return res.status(409).json({ erro: 'Esta assinatura já está ativa.' });
    }
    if (assinatura.status !== 'inadimplente' &&
        assinatura.provedor === 'mercado_pago' &&
        assinatura.cobranca_id && assinatura.pix_copia_cola) {
      return res.json({
        cobranca_id: assinatura.cobranca_id,
        pix_copia_cola: assinatura.pix_copia_cola
      });
    }
    if (!assinatura.email) {
      return res.status(400).json({ erro: 'O cadastro precisa ter um e-mail válido.' });
    }

    const valor = '30.00';
    const resposta = await fetch('https://api.mercadopago.com/v1/orders', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': crypto.randomUUID()
      },
      body: JSON.stringify({
        type: 'online',
        total_amount: valor,
        external_reference: `assinatura_${assinatura.id}_${req.sessao.lojista_id}`,
        processing_mode: 'automatic',
        description: 'Assinatura mensal da plataforma CALCULADORA_LUXO',
        transactions: {
          payments: [{
            amount: valor,
            payment_method: { id: 'pix', type: 'bank_transfer' }
          }]
        },
        payer: { email: assinatura.email }
      }),
      signal: AbortSignal.timeout(20000)
    });

    const dados = await resposta.json();
    if (!resposta.ok) {
      console.error('Mercado Pago:', resposta.status, dados);
      return res.status(502).json({ erro: 'Não foi possível gerar a cobrança PIX.' });
    }

    const pagamento = dados.transactions?.payments?.[0];
    const metodo = pagamento?.payment_method || {};
    const codigoPix = metodo.qr_code;

    if (!dados.id || !codigoPix) {
      console.error('Resposta PIX sem código ou identificador da cobrança.');
      return res.status(502).json({ erro: 'O Mercado Pago não retornou o código PIX.' });
    }

    db.prepare(`
      UPDATE assinaturas
      SET cobranca_id = ?, pix_copia_cola = ?,
          provedor = 'mercado_pago', status = 'pendente',
          atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(dados.id, codigoPix, assinatura.id);

    db.prepare(`
      INSERT INTO historico_assinaturas
        (assinatura_id, valor_centavos, status, cobranca_id)
      VALUES (?, 3000, 'pendente', ?)
    `).run(assinatura.id, dados.id);

    return res.json({
      cobranca_id: dados.id,
      pix_copia_cola: codigoPix,
      qr_code_base64: metodo.qr_code_base64 || null,
      ticket_url: metodo.ticket_url || null
    });
  } catch (erro) {
    console.error('Erro ao gerar PIX da assinatura:', erro.message);
    return res.status(500).json({ erro: 'Erro interno ao gerar a cobrança PIX.' });
  }
});

app.post('/api/assinatura/verificar', exigirLogin, async (req, res) => {
  try {
    const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!token) return res.status(503).json({ erro: 'Integração não configurada.' });

    const assinatura = db.prepare(`
      SELECT id, lojista_id, valor_centavos, status, cobranca_id
      FROM assinaturas
      WHERE lojista_id = ?
    `).get(req.sessao.lojista_id);

    if (!assinatura) return res.status(404).json({ erro: 'Assinatura não encontrada.' });
    if (assinatura.status === 'ativa') return res.json({ status: 'ativa' });
    if (!assinatura.cobranca_id) {
      return res.status(400).json({ erro: 'Nenhuma cobrança PIX encontrada.' });
    }

    const resposta = await fetch(
      'https://api.mercadopago.com/v1/orders/' + encodeURIComponent(assinatura.cobranca_id),
      {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!resposta.ok) {
      console.error('Consulta da cobrança falhou:', resposta.status);
      return res.status(502).json({ erro: 'Não foi possível consultar o pagamento.' });
    }

    const order = await resposta.json();
    const pagamento = order.transactions?.payments?.[0];
    const valor = assinatura.valor_centavos / 100;

    if (
      order.status !== 'processed' ||
      pagamento?.status !== 'processed' ||
      pagamento?.payment_method?.id !== 'pix' ||
      Number(order.total_amount) !== valor ||
      Number(pagamento.amount) !== valor ||
      order.external_reference !==
        `assinatura_${assinatura.id}_${assinatura.lojista_id}`
    ) {
      return res.json({ status: 'pendente' });
    }

    const historico = db.prepare(`
      SELECT status FROM historico_assinaturas
      WHERE assinatura_id = ? AND cobranca_id = ?
    `).get(assinatura.id, String(assinatura.cobranca_id));

    if (!historico) {
      return res.status(409).json({ erro: 'Histórico da cobrança não encontrado.' });
    }

    const atualizar = db.transaction(() => {
      db.prepare(`
        UPDATE assinaturas
        SET status = 'ativa',
            vencimento_em = date('now', '+1 month'),
            proxima_cobranca_em = date('now', '+1 month'),
            atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(assinatura.id);
      db.prepare("UPDATE lojas SET status = 'ativa' WHERE lojista_id = ?").run(assinatura.lojista_id);

      db.prepare(`
        UPDATE historico_assinaturas
        SET status = 'pago', pago_em = CURRENT_TIMESTAMP
        WHERE assinatura_id = ? AND cobranca_id = ?
      `).run(assinatura.id, String(assinatura.cobranca_id));
    });

    atualizar();
    console.log('Assinatura confirmada por consulta:', assinatura.id);
    return res.json({ status: 'ativa' });
  } catch (erro) {
    console.error('Erro ao verificar PIX:', erro.message);
    return res.status(500).json({ erro: 'Erro ao verificar o pagamento.' });
  }
});

app.get('/api/minha-assinatura', exigirLogin, (req, res) => {
  try {
    const assinatura = db.prepare(`
      SELECT valor_centavos, forma_pagamento, status,
             vencimento_em, proxima_cobranca_em
      FROM assinaturas
      WHERE lojista_id = ?
    `).get(req.sessao.lojista_id);

    if (!assinatura) {
      return res.status(404).json({ erro: 'Assinatura não encontrada.' });
    }

    return res.json(assinatura);
  } catch (erro) {
    console.error('Erro ao consultar assinatura:', erro.message);
    return res.status(500).json({
      erro: 'Não foi possível consultar a assinatura.'
    });
  }
});

app.get('/api/configuracoes-pagamento', exigirLogin, (req, res) => {
  try {
    const config = db.prepare(`
      SELECT pix_ativo, pix_tipo, pix_chave,
             cartao_ativo, cartao_provedor, cartao_conta_id
      FROM configuracoes_pagamento
      WHERE loja_id = ?
    `).get(req.sessao.loja_id);

    return res.json(config || {
      pix_ativo: 0, pix_tipo: '', pix_chave: '',
      cartao_ativo: 0, cartao_provedor: '', cartao_conta_id: ''
    });
  } catch (erro) {
    console.error('Erro ao consultar pagamentos:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível carregar as configurações.' });
  }
});

app.put('/api/configuracoes-pagamento', exigirLogin, (req, res) => {
  try {
    const dados = req.body || {};
    const pixAtivo = dados.pix_ativo ? 1 : 0;
    const cartaoAtivo = dados.cartao_ativo ? 1 : 0;
    const tiposPix = ['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'];
    const pixTipo = String(dados.pix_tipo || '').trim().toLowerCase();
    const pixChave = String(dados.pix_chave || '').trim();
    const provedor = String(dados.cartao_provedor || '').trim();
    const contaId = String(dados.cartao_conta_id || '').trim();

    if (pixAtivo && (!tiposPix.includes(pixTipo) || !pixChave || pixChave.length > 200)) {
      return res.status(400).json({ erro: 'Informe um tipo e uma chave PIX válidos.' });
    }

    if (cartaoAtivo && (!provedor || !contaId || provedor.length > 80 || contaId.length > 150)) {
      return res.status(400).json({ erro: 'Informe o provedor e o identificador da conta de pagamento.' });
    }

    db.prepare(`
      INSERT INTO configuracoes_pagamento
      (loja_id, pix_ativo, pix_tipo, pix_chave, cartao_ativo, cartao_provedor, cartao_conta_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(loja_id) DO UPDATE SET
        pix_ativo = excluded.pix_ativo,
        pix_tipo = excluded.pix_tipo,
        pix_chave = excluded.pix_chave,
        cartao_ativo = excluded.cartao_ativo,
        cartao_provedor = excluded.cartao_provedor,
        cartao_conta_id = excluded.cartao_conta_id
    `).run(req.sessao.loja_id, pixAtivo, pixTipo, pixChave, cartaoAtivo, provedor, contaId);

    return res.json({ sucesso: true });
  } catch (erro) {
    console.error('Erro ao salvar pagamentos:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível salvar as configurações.' });
  }
});

app.get('/api/produtos', exigirLogin, (req, res) => {
  try {
    const produtos = db.prepare(`
      SELECT id, nome, descricao, preco_centavos, estoque, foto, foto_credito, foto_licenca, foto_fonte
      FROM produtos
      WHERE loja_id = ? AND ativo = 1
      ORDER BY id DESC
    `).all(req.sessao.loja_id);

    return res.json({ sucesso: true, produtos });
  } catch (erro) {
    return res.status(500).json({ erro: 'Não foi possível listar os produtos.' });
  }
});

app.post('/api/produtos', exigirLogin, (req, res) => {
  try {
    const { nome, descricao = '', preco, estoque = 0 } = req.body;

    if (typeof nome !== 'string' || nome.trim().length < 2 || nome.trim().length > 100) {
      return res.status(400).json({ erro: 'Informe um nome válido.' });
    }

    if (typeof descricao !== 'string' || descricao.length > 1000) {
      return res.status(400).json({ erro: 'Descrição inválida.' });
    }

    const valor = String(preco ?? '').trim().replace(',', '.');
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(valor)) {
      return res.status(400).json({ erro: 'Informe um preço válido.' });
    }

    const quantidade = Number(estoque);
    if (!Number.isSafeInteger(quantidade) || quantidade < 0 || quantidade > 9999999) {
      return res.status(400).json({ erro: 'Estoque inválido.' });
    }

    const precoCentavos = Math.round(Number(valor) * 100);

    const resultado = db.prepare(`
      INSERT INTO produtos (loja_id, nome, descricao, preco_centavos, estoque)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      req.sessao.loja_id,
      nome.trim(),
      descricao.trim(),
      precoCentavos,
      quantidade
    );

    return res.status(201).json({
      sucesso: true,
      id: Number(resultado.lastInsertRowid)
    });
  } catch (erro) {
    return res.status(500).json({ erro: 'Não foi possível cadastrar o produto.' });
  }
});


app.put('/api/produtos/:id', exigirLogin, (req, res) => {
  try {
    const id = Number(req.params.id);
    const { nome, descricao = '', preco, estoque } = req.body;

    if (!Number.isSafeInteger(id) || id < 1 ||
        typeof nome !== 'string' || nome.trim().length < 2 ||
        nome.trim().length > 100 ||
        typeof descricao !== 'string' || descricao.length > 1000) {
      return res.status(400).json({ erro: 'Dados inválidos.' });
    }

    const valor = String(preco ?? '').trim().replace(',', '.');
    const quantidade = Number(estoque);

    if (!/^\d{1,8}(\.\d{1,2})?$/.test(valor) ||
        !Number.isSafeInteger(quantidade) ||
        quantidade < 0 || quantidade > 9999999) {
      return res.status(400).json({ erro: 'Preço ou estoque inválido.' });
    }

    const resultado = db.prepare(`
      UPDATE produtos
      SET nome = ?, descricao = ?, preco_centavos = ?, estoque = ?
      WHERE id = ? AND loja_id = ? AND ativo = 1
    `).run(nome.trim(), descricao.trim(), Math.round(Number(valor) * 100),
      quantidade, id, req.sessao.loja_id);

    if (!resultado.changes) {
      return res.status(404).json({ erro: 'Produto não encontrado.' });
    }

    return res.json({ sucesso: true });
  } catch (erro) {
    return res.status(500).json({ erro: 'Não foi possível editar o produto.' });
  }
});

app.delete('/api/produtos/:id', exigirLogin, (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ erro: 'Identificador inválido.' });
    }

    const resultado = db.prepare(`
      UPDATE produtos SET ativo = 0
      WHERE id = ? AND loja_id = ? AND ativo = 1
    `).run(id, req.sessao.loja_id);

    if (!resultado.changes) {
      return res.status(404).json({ erro: 'Produto não encontrado.' });
    }

    return res.json({ sucesso: true });
  } catch (erro) {
    return res.status(500).json({ erro: 'Não foi possível excluir o produto.' });
  }
});

app.post('/api/produtos/:id/foto', exigirLogin, (req, res) => {
  uploadFoto.single('foto')(req, res, (erroUpload) => {
    if (erroUpload) {
      const mensagem = erroUpload.code === 'LIMIT_FILE_SIZE'
        ? 'A imagem deve ter no máximo 3 MB.'
        : erroUpload.message || 'Não foi possível receber a imagem.';
      return res.status(400).json({ erro: mensagem });
    }

    try {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id < 1) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(400).json({ erro: 'Identificador inválido.' });
      }

      if (!req.file) {
        return res.status(400).json({ erro: 'Selecione uma imagem.' });
      }

      const produto = db.prepare(`
        SELECT id, foto FROM produtos
        WHERE id = ? AND loja_id = ? AND ativo = 1
      `).get(id, req.sessao.loja_id);

      if (!produto) {
        fs.unlinkSync(req.file.path);
        return res.status(404).json({ erro: 'Produto não encontrado.' });
      }

      const caminhoFoto = '/uploads/produtos/' + req.file.filename;

      const credito = String(req.body.foto_credito || '').trim().slice(0, 500);
      const licenca = String(req.body.foto_licenca || '').trim().toLowerCase();
      const fonteInformada = String(req.body.foto_fonte || '').trim().slice(0, 1000);
      const permitidas = ['by', 'by-sa', 'cc0', 'pdm'];

      if (licenca && !permitidas.includes(licenca)) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ erro: 'Licença de imagem não permitida.' });
      }

      let fonte = '';
      if (fonteInformada) {
        try {
          const endereco = new URL(fonteInformada);
          if (endereco.protocol !== 'https:') throw new Error();
          fonte = endereco.href;
        } catch {
          fs.unlinkSync(req.file.path);
          return res.status(400).json({ erro: 'Link da fonte inválido.' });
        }
      }

      db.prepare(`
        UPDATE produtos
        SET foto = ?, foto_credito = ?, foto_licenca = ?, foto_fonte = ?
        WHERE id = ? AND loja_id = ?
      `).run(caminhoFoto, credito, licenca, fonte, id, req.sessao.loja_id);

      if (produto.foto) {
        const nomeAntigo = path.basename(produto.foto);
        const caminhoAntigo = path.join(pastaFotos, nomeAntigo);
        if (fs.existsSync(caminhoAntigo)) fs.unlinkSync(caminhoAntigo);
      }

      return res.json({ sucesso: true, foto: caminhoFoto });
    } catch (erro) {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(500).json({ erro: 'Não foi possível salvar a foto.' });
    }
  });
});


app.post('/api/pedidos', (req, res) => {
  let transacao = false;

  try {
    const { slug, cliente_nome, cliente_whatsapp, forma_pagamento, itens } = req.body;

    const nome = String(cliente_nome || '').trim();
    const whatsapp = String(cliente_whatsapp || '').replace(/\D/g, '');

    if (nome.length < 2 || nome.length > 100) {
      return res.status(400).json({ erro: 'Informe o nome do cliente.' });
    }

    if (whatsapp.length < 10 || whatsapp.length > 13) {
      return res.status(400).json({ erro: 'WhatsApp inválido.' });
    }

    if (!['pix', 'cartao'].includes(forma_pagamento)) {
      return res.status(400).json({ erro: 'Escolha PIX ou cartão.' });
    }

    if (!slug || !Array.isArray(itens) || itens.length < 1 || itens.length > 20) {
      return res.status(400).json({ erro: 'Produtos do pedido inválidos.' });
    }

    const ids = itens.map(item => Number(item.produto_id));
    if (ids.some(id => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(ids).size !== ids.length) {
      return res.status(400).json({ erro: 'Há produtos inválidos ou repetidos.' });
    }

    if (itens.some(item => !Number.isSafeInteger(Number(item.quantidade)) ||
        Number(item.quantidade) < 1 || Number(item.quantidade) > 999)) {
      return res.status(400).json({ erro: 'Quantidade inválida.' });
    }

    const loja = db.prepare(
      "SELECT id FROM lojas WHERE slug = ? AND status = 'ativa'"
    ).get(String(slug));

    if (!loja) {
      return res.status(404).json({ erro: 'Loja não encontrada.' });
    }

    db.exec('BEGIN IMMEDIATE');
    transacao = true;

    let total = 0;
    const produtosPedido = [];

    for (const item of itens) {
      const produto = db.prepare(`
        SELECT id, nome, preco_centavos, estoque
        FROM produtos
        WHERE id = ? AND loja_id = ? AND ativo = 1
      `).get(Number(item.produto_id), loja.id);

      const quantidade = Number(item.quantidade);

      if (!produto) {
        throw new Error('Um produto não foi encontrado nesta loja.');
      }

      if (quantidade > produto.estoque) {
        throw new Error('Estoque insuficiente para: ' + produto.nome);
      }

      total += produto.preco_centavos * quantidade;

      produtosPedido.push({
        ...produto,
        quantidade
      });
    }

    const pedido = db.prepare(`
      INSERT INTO pedidos
      (loja_id, cliente_nome, cliente_whatsapp, total_centavos, status, forma_pagamento, pagamento_status)
      VALUES (?, ?, ?, ?, 'aguardando_pagamento', ?, 'pendente')
    `).run(loja.id, nome, whatsapp, total, forma_pagamento);

    const inserirItem = db.prepare(`
      INSERT INTO pedido_itens
      (pedido_id, produto_id, produto_nome, quantidade, preco_unitario_centavos)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (const produto of produtosPedido) {
      inserirItem.run(
        Number(pedido.lastInsertRowid),
        produto.id,
        produto.nome,
        produto.quantidade,
        produto.preco_centavos
      );
    }

    db.exec('COMMIT');
    transacao = false;

    return res.status(201).json({
      sucesso: true,
      pedido_id: Number(pedido.lastInsertRowid),
      total_centavos: total,
      status: 'aguardando_pagamento'
    });

  } catch (erro) {
    if (transacao) db.exec('ROLLBACK');

    const mensagem = erro.message || '';
    if (mensagem.startsWith('Estoque insuficiente') ||
        mensagem.includes('não foi encontrado')) {
      return res.status(400).json({ erro: mensagem });
    }

    console.error('Erro ao criar pedido:', mensagem);
    return res.status(500).json({ erro: 'Não foi possível registrar o pedido.' });
  }
});

app.get('/api/meus-pedidos', exigirLogin, (req, res) => {
  try {
    const pedidos = db.prepare(`
      SELECT id, cliente_nome, cliente_whatsapp, total_centavos,
             status, forma_pagamento, pagamento_status, criado_em
      FROM pedidos
      WHERE loja_id = ?
      ORDER BY id DESC
    `).all(req.sessao.loja_id);

    const buscarItens = db.prepare(`
      SELECT produto_nome, quantidade, preco_unitario_centavos
      FROM pedido_itens
      WHERE pedido_id = ?
    `);

    const resultado = pedidos.map(pedido => ({
      ...pedido,
      itens: buscarItens.all(pedido.id)
    }));

    return res.json({ sucesso: true, pedidos: resultado });
  } catch (erro) {
    console.error('Erro ao consultar pedidos:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível carregar os pedidos.' });
  }
});

app.get('/api/loja/:slug/produtos', (req, res) => {
  try {
    const loja = db.prepare(
      "SELECT id FROM lojas WHERE slug = ? AND status = 'ativa'"
    ).get(req.params.slug);

    if (!loja) {
      return res.status(404).json({ erro: 'Loja não encontrada.' });
    }

    const produtos = db.prepare(`
      SELECT id, nome, descricao, preco_centavos, estoque, foto,
             foto_credito, foto_licenca, foto_fonte
      FROM produtos
      WHERE loja_id = ? AND ativo = 1
      ORDER BY id DESC
    `).all(loja.id);

    return res.json({ sucesso: true, produtos });
  } catch (erro) {
    return res.status(500).json({ erro: 'Não foi possível carregar os produtos.' });
  }
});

app.get('/api/loja/:slug', (req, res) => {
  try {
    const loja = db.prepare(`
      SELECT nome, segmento, whatsapp, slug
      FROM lojas
      WHERE slug = ? AND status = 'ativa'
    `).get(req.params.slug);

    if (!loja) {
      return res.status(404).json({ erro: 'Loja não encontrada.' });
    }

    return res.json(loja);
  } catch (erro) {
    console.error('Erro ao buscar loja:', erro.message);
    return res.status(500).json({ erro: 'Não foi possível carregar a loja.' });
  }
});

app.get('/painel.html', (req, res) => {
  try {
    if (!buscarSessao(req)) {
      return res.redirect('/login.html');
    }

    return res.sendFile(path.join(__dirname, 'painel.html'));
  } catch (erro) {
    console.error('Erro ao abrir painel:', erro.message);
    return res.redirect('/login.html');
  }
});

app.use('/database', (req, res) => res.sendStatus(404));


app.use((req, res, next) => {
  let caminho;
  try {
    caminho = decodeURIComponent(req.path).toLowerCase();
  } catch {
    return res.sendStatus(404);
  }

  const partes = caminho.split('/').filter(Boolean);
  const nome = partes[partes.length - 1] || '';
  const pastas = ['database', 'node_modules', 'android', '.git'];
  const arquivos = ['server.js', 'package.json', 'package-lock.json', 'render.yaml'];

  if (
    partes.some(p => pastas.includes(p)) ||
    nome.startsWith('.env') ||
    arquivos.includes(nome) ||
    /(backup|\.bak|check)/i.test(nome)
  ) {
    return res.sendStatus(404);
  }

  next();
});

app.use('/uploads', express.static(process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'uploads') : path.join(__dirname, 'uploads')));
app.use(express.static(__dirname));

app.get('/api/status', (req, res) => {
  res.json({
    online: true,
    plataforma: 'Calculadora Premium Império dos Brasões',
    etapa: 'Desenvolvimento'
  });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get("/api/admin/lojistas", exigirAdmin, (req, res) => {
  try {
    const lojistas = db.prepare(`
      SELECT l.id AS lojista_id, l.nome AS responsavel, l.email,
             lj.nome AS loja, lj.segmento, lj.slug, lj.status AS status_loja,
             a.valor_centavos, a.forma_pagamento,
             a.status AS status_assinatura, a.vencimento_em
      FROM lojistas l
      LEFT JOIN lojas lj ON lj.lojista_id = l.id
      LEFT JOIN assinaturas a ON a.lojista_id = l.id
      ORDER BY l.id DESC
    `).all();
    return res.json({ lojistas });
  } catch (erro) {
    console.error("Erro ao listar lojistas:", erro.message);
    return res.status(500).json({ erro: "Não foi possível listar os lojistas." });
  }
});

app.post("/api/admin/logout", exigirAdmin, (req, res) => {
  const token = lerTokenAdmin(req);
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  db.prepare("DELETE FROM sessoes_admin WHERE token_hash = ?").run(hash);
  res.setHeader("Set-Cookie", "imperio_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  return res.json({ sucesso: true });
});


function aplicarSuspensoesPorAtraso() {
  try {
    db.exec('BEGIN IMMEDIATE');

    const resultado = db.prepare(`
      UPDATE assinaturas
      SET status = 'inadimplente',
          atualizado_em = CURRENT_TIMESTAMP
      WHERE status = 'ativa'
        AND vencimento_em IS NOT NULL
        AND date(vencimento_em, '+2 days') < date('now')
    `).run();

    db.prepare(`
      UPDATE lojas
      SET status = 'suspensa'
      WHERE status = 'ativa'
        AND lojista_id IN (
          SELECT lojista_id
          FROM assinaturas
          WHERE status = 'inadimplente'
            AND vencimento_em IS NOT NULL
            AND date(vencimento_em, '+2 days') < date('now')
        )
    `).run();

    db.exec('COMMIT');

    if (resultado.changes > 0) {
      console.log('Assinaturas suspensas por atraso:', resultado.changes);
    }
  } catch (erro) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    console.error('Erro na rotina de suspensão:', erro.message);
  }
}
try {
  aplicarSuspensoesPorAtraso();
  setInterval(aplicarSuspensoesPorAtraso, 60 * 60 * 1000);
} catch (erro) {
  console.error('Erro na rotina de suspensão:', erro.message);
}


app.get('/api/imagens/openverse/:id', exigirLogin, async (req, res) => {
  const id = req.params.id;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ erro: 'Identificador de imagem inválido.' });
  }

  try {
    const sinal = AbortSignal.timeout(15000);
    const metaResposta = await fetch(
      'https://api.openverse.org/v1/images/' + encodeURIComponent(id) + '/',
      { signal: sinal }
    );

    if (!metaResposta.ok) {
      return res.status(404).json({ erro: 'Imagem não encontrada.' });
    }

    const imagem = await metaResposta.json();
    const licencasPermitidas = ['by', 'by-sa', 'cc0', 'pdm'];

    if (!licencasPermitidas.includes(imagem.license)) {
      return res.status(403).json({ erro: 'Licença de imagem não permitida.' });
    }

    const origem = new URL(imagem.url);

    if (origem.protocol !== 'https:' || origem.hostname !== 'live.staticflickr.com') {
      return res.status(403).json({ erro: 'Origem da imagem não autorizada.' });
    }

    const resposta = await fetch(origem, {
      signal: AbortSignal.timeout(20000),
      redirect: 'follow'
    });

    const destino = new URL(resposta.url);
    if (!resposta.ok || destino.protocol !== 'https:' ||
        destino.hostname !== 'live.staticflickr.com') {
      return res.status(502).json({ erro: 'Não foi possível obter a imagem.' });
    }

    const tipo = (resposta.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(tipo)) {
      return res.status(415).json({ erro: 'Formato de imagem não permitido.' });
    }

    const limite = 10 * 1024 * 1024;
    const tamanho = Number(resposta.headers.get('content-length') || 0);
    if (tamanho > limite) {
      return res.status(413).json({ erro: 'Imagem muito grande.' });
    }

    const leitor = resposta.body.getReader();
    const partes = [];
    let total = 0;

    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;

      if (total > limite) {
        await leitor.cancel();
        return res.status(413).json({ erro: 'Imagem muito grande.' });
      }

      partes.push(Buffer.from(value));
    }

    res.set('Content-Type', tipo);
    res.set('Content-Length', String(total));
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.concat(partes, total));
  } catch (erro) {
    console.error('Erro ao obter imagem Openverse:', erro.message);
    return res.status(502).json({ erro: 'Falha ao preparar a imagem escolhida.' });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
  console.log('Servidor iniciado na porta ' + PORT);
});
