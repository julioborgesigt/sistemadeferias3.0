// services/delegaciaService.js
const { Op } = require('sequelize');
const db = require('../models');
const constants = require('../config/constants');

const DEFAULT_LOTACOES = [
  'Seccional',
  'Iguatu',
  'Jucás',
  'Saboeiro',
  'Acopiara',
  'Várzea Alegre',
  'Icó',
  'Orós',
  'Lavras da Mangabeira',
  'Ipaumirim',
  'Cedro'
];

const CATEGORY_METADATA = {
  'OIP-I/E': {
    categoria: 'OIP-I/E',
    key: 'ipc',
    tableId: 'oip_i_eTable',
    downloadId: 'oip_i_e',
    dashboardTitle: 'Férias OIP-I/E',
    classificationTitle: 'Classificação OIP-I/E',
    btnClass: 'btn-primary',
    isPlantao: false
  },
  'OIP-I/P': {
    categoria: 'OIP-I/P',
    key: 'ipc_p',
    tableId: 'oip_i_pTable',
    downloadId: 'oip_i_p',
    dashboardTitle: 'Férias OIP-I/P',
    classificationTitle: 'Classificação OIP-I/P',
    btnClass: 'btn-outline-primary',
    isPlantao: true
  },
  'OIP-C/E': {
    categoria: 'OIP-C/E',
    key: 'epc',
    tableId: 'oip_c_eTable',
    downloadId: 'oip_c_e',
    dashboardTitle: 'Férias OIP-C/E',
    classificationTitle: 'Classificação OIP-C/E',
    btnClass: 'btn-success',
    isPlantao: false
  },
  'OIP-C/P': {
    categoria: 'OIP-C/P',
    key: 'epc_p',
    tableId: 'oip_c_pTable',
    downloadId: 'oip_c_p',
    dashboardTitle: 'Férias OIP-C/P',
    classificationTitle: 'Classificação OIP-C/P',
    btnClass: 'btn-outline-success',
    isPlantao: true
  },
  'DPC-E': {
    categoria: 'DPC-E',
    key: 'dpc',
    tableId: 'dpc_eTable',
    downloadId: 'dpc_e',
    dashboardTitle: 'Férias DPC-E',
    classificationTitle: 'Classificação DPC-E',
    btnClass: 'btn-danger',
    isPlantao: false
  },
  'DPC-P': {
    categoria: 'DPC-P',
    key: 'dpc_p',
    tableId: 'dpc_pTable',
    downloadId: 'dpc_p',
    dashboardTitle: 'Férias DPC-P',
    classificationTitle: 'Classificação DPC-P',
    btnClass: 'btn-outline-danger',
    isPlantao: true
  }
};

function slugify(value) {
  const base = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return base || 'delegacia';
}

async function generateUniqueSlug(nome, transaction = null) {
  const base = slugify(nome);
  let candidate = base;
  let suffix = 2;
  while (await db.Delegacia.findOne({ where: { slug: candidate }, transaction })) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function parseLotacoesInput(rawInput, fallbackName) {
  const items = [];
  const seen = new Set();
  const source = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput || '').split(/[\n,;]+/);

  for (const part of source) {
    const clean = String(part || '').trim().slice(0, 80);
    if (!clean) continue;
    const key = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(clean);
    }
  }

  if (!items.length && fallbackName) {
    items.push(String(fallbackName).trim().slice(0, 80));
  }
  return items;
}

function isSeccional(delegacia) {
  return Boolean(delegacia && delegacia.tipo === constants.DELEGACIA_TIPOS.SECCIONAL);
}

function getActiveCategories(delegacia) {
  if (!delegacia || delegacia.possui_plantao) {
    return [...constants.ALL_CATEGORIES];
  }
  return [...constants.BASE_CATEGORIES];
}

function getCategoriesForDisplay(delegacia, users = []) {
  const active = getActiveCategories(delegacia);
  const existingSet = new Set(active);
  for (const user of users) {
    if (!user || !user.categoria) continue;
    const mapped = constants.LEGACY_CATEGORY_MAP[user.categoria] || user.categoria;
    if (CATEGORY_METADATA[mapped] && !existingSet.has(mapped)) {
      existingSet.add(mapped);
    }
  }
  return constants.ALL_CATEGORIES.filter((cat) => existingSet.has(cat));
}

function getCategoryMeta(categoria) {
  const mapped = constants.LEGACY_CATEGORY_MAP[categoria] || categoria;
  return CATEGORY_METADATA[mapped] || null;
}

function getLotacoes(delegacia) {
  if (!delegacia) return [...DEFAULT_LOTACOES];
  if (!isSeccional(delegacia)) {
    return [String(delegacia.nome || 'Delegacia').trim().slice(0, 80)];
  }
  if (delegacia.lotacoes_json) {
    try {
      const parsed = JSON.parse(delegacia.lotacoes_json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
      }
    } catch (_) {
      // Fallback below
    }
  }
  if (delegacia.principal || Number(delegacia.id) === 1) {
    return [...DEFAULT_LOTACOES];
  }
  return [String(delegacia.nome || 'Seccional').trim().slice(0, 80)];
}

function getDefaultLotacao(delegacia) {
  const list = getLotacoes(delegacia);
  if (delegacia && delegacia.principal && list.includes('Iguatu')) {
    return 'Iguatu';
  }
  return list[0] || (delegacia ? delegacia.nome : 'Iguatu');
}

function buildDefaultSettingsPayload(delegaciaId, pctPadrao = 15) {
  const pct = Number.isInteger(Number(pctPadrao)) ? Math.min(100, Math.max(0, Number(pctPadrao))) : 15;
  return {
    delegacia_id: delegaciaId,
    max_ipc: 2,
    max_epc: 2,
    max_dpc: 2,
    max_ipc_p: 2,
    max_epc_p: 2,
    max_dpc_p: 2,
    max_ipc_t: 3,
    max_epc_t: 3,
    max_dpc_t: 3,
    pct_primeiro_ipc: pct,
    pct_primeiro_ipc_p: pct,
    pct_primeiro_epc: pct,
    pct_primeiro_epc_p: pct,
    pct_primeiro_dpc: pct,
    pct_primeiro_dpc_p: pct,
    pct_primeiro_geral: pct,
    max_seguintes_ipc: null,
    max_seguintes_ipc_p: null,
    max_seguintes_epc: null,
    max_seguintes_epc_p: null,
    max_seguintes_dpc: null,
    max_seguintes_dpc_p: null,
    max_seguintes_geral: null,
    tolerancia_dias_ipc: 0,
    tolerancia_dias_ipc_p: 0,
    tolerancia_dias_epc: 0,
    tolerancia_dias_epc_p: 0,
    tolerancia_dias_dpc: 0,
    tolerancia_dias_dpc_p: 0,
    tolerancia_dias_geral: 0
  };
}

async function getOrCreateSettings(delegaciaId, transaction = null) {
  const id = Number(delegaciaId) || 1;
  let settings = await db.Settings.findOne({ where: { delegacia_id: id }, transaction });
  if (!settings && id === 1) {
    settings = await db.Settings.findOne({ where: { id: 1 }, transaction });
    if (settings && Number(settings.delegacia_id) !== 1 && db.Settings.rawAttributes.delegacia_id) {
      await settings.update({ delegacia_id: 1 }, { transaction });
    }
  }
  if (!settings) {
    settings = await db.Settings.create(buildDefaultSettingsPayload(id, 15), { transaction });
  }
  return settings;
}

async function ensureDefaultDelegacia() {
  let principal = await db.Delegacia.findOne({ where: { principal: true } });
  if (!principal) {
    principal = await db.Delegacia.findByPk(1);
    if (principal) {
      await principal.update({ principal: true });
    }
  }
  if (!principal) {
    principal = await db.Delegacia.create({
      id: 1,
      nome: 'Delegacia Seccional de Iguatu',
      slug: 'seccional-de-iguatu',
      tipo: constants.DELEGACIA_TIPOS.SECCIONAL,
      possui_plantao: true,
      lotacoes_json: JSON.stringify(DEFAULT_LOTACOES),
      principal: true
    });
  }

  // Garante que existe ao menos um super-admin (promove administradores existentes da delegacia principal)
  if (db.Admin.rawAttributes.is_super_admin) {
    const superAdminCount = await db.Admin.count({ where: { is_super_admin: true } });
    if (superAdminCount === 0) {
      await db.Admin.update(
        { is_super_admin: true },
        { where: { delegacia_id: principal.id } }
      );
    }
  }

  // Garante Settings da delegacia principal
  await getOrCreateSettings(principal.id);

  return principal;
}

async function createDelegacia(input) {
  const nome = String(input.nome || '').trim();
  const tipo = String(input.tipo || '').trim().toLowerCase();
  const possuiPlantao = input.possui_plantao === true || input.possui_plantao === 'true' || input.possui_plantao === 'on' || input.possui_plantao === '1';
  const adminNome = String(input.admin_nome || '').trim();
  const adminEmail = String(input.admin_email || '').trim().toLowerCase();
  const adminPassword = String(input.admin_password || '');
  const adminPasswordConfirm = input.admin_password_confirm !== undefined ? String(input.admin_password_confirm) : adminPassword;
  const pctRaw = input.pct_padrao !== undefined && input.pct_padrao !== '' ? Number(input.pct_padrao) : 15;

  if (!nome || nome.length < 3) {
    throw new Error('Informe o nome da delegacia (mínimo de 3 caracteres).');
  }
  if (![constants.DELEGACIA_TIPOS.SECCIONAL, constants.DELEGACIA_TIPOS.MUNICIPAL].includes(tipo)) {
    throw new Error('Selecione se a delegacia é Seccional ou Municipal.');
  }
  if (!adminNome || adminNome.length < 2) {
    throw new Error('Informe o nome do administrador da nova delegacia.');
  }
  if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error('Informe um e-mail válido para o administrador.');
  }
  if (adminPassword.length < constants.SECURITY.PASSWORD_MIN_LENGTH) {
    throw new Error(`A senha deve ter pelo menos ${constants.SECURITY.PASSWORD_MIN_LENGTH} caracteres.`);
  }
  if (adminPassword !== adminPasswordConfirm) {
    throw new Error('A confirmação de senha não confere.');
  }
  if (!Number.isInteger(pctRaw) || pctRaw < 0 || pctRaw > 100) {
    throw new Error('O percentual padrão de férias deve ser um número inteiro entre 0 e 100.');
  }

  const existingAdmin = await db.Admin.findOne({ where: { email: adminEmail } });
  if (existingAdmin) {
    throw new Error('Já existe um administrador cadastrado com este e-mail.');
  }

  const lotacoes = tipo === constants.DELEGACIA_TIPOS.SECCIONAL
    ? parseLotacoesInput(input.lotacoes_texto, nome)
    : [nome.slice(0, 80)];

  const transaction = await db.sequelize.transaction();
  try {
    const slug = await generateUniqueSlug(nome, transaction);
    const delegacia = await db.Delegacia.create({
      nome: nome.slice(0, 120),
      slug,
      tipo,
      possui_plantao: possuiPlantao,
      lotacoes_json: JSON.stringify(lotacoes),
      principal: false
    }, { transaction });

    await db.Settings.create(buildDefaultSettingsPayload(delegacia.id, pctRaw), { transaction });

    const admin = await db.Admin.create({
      nome: adminNome,
      email: adminEmail,
      password: adminPassword,
      delegacia_id: delegacia.id,
      is_super_admin: false
    }, { transaction });

    await transaction.commit();
    return { delegacia, admin };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function listDelegacias() {
  const delegacias = await db.Delegacia.findAll({
    order: [['principal', 'DESC'], ['nome', 'ASC']],
    include: [{
      model: db.Admin,
      attributes: ['id', 'nome', 'email', 'is_super_admin'],
      required: false
    }]
  });

  const userCountsRaw = await db.User.findAll({
    attributes: [
      'delegacia_id',
      [db.sequelize.fn('COUNT', db.sequelize.fn('DISTINCT', db.sequelize.col('matricula'))), 'total_servidores']
    ],
    group: ['delegacia_id'],
    raw: true
  });
  const countsMap = new Map(userCountsRaw.map((row) => [Number(row.delegacia_id), Number(row.total_servidores || 0)]));

  return delegacias.map((delegacia) => ({
    ...delegacia.toJSON(),
    lotacoes: getLotacoes(delegacia),
    categoriasAtivas: getActiveCategories(delegacia),
    totalServidores: countsMap.get(Number(delegacia.id)) || 0
  }));
}

async function addLotacaoToDelegacia(delegaciaId, novaLotacao) {
  const delegacia = await db.Delegacia.findByPk(delegaciaId);
  if (!delegacia) throw new Error('Delegacia não encontrada.');
  if (!isSeccional(delegacia)) throw new Error('Apenas delegacias seccionais possuem múltiplas lotações.');

  const limpa = String(novaLotacao || '').trim().slice(0, 80);
  if (!limpa) throw new Error('Informe o nome da delegacia/lotação.');

  const atuais = getLotacoes(delegacia);
  const existe = atuais.some((item) => item.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === limpa.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  if (existe) throw new Error(`A lotação "${limpa}" já está cadastrada nesta seccional.`);

  atuais.push(limpa);
  await delegacia.update({ lotacoes_json: JSON.stringify(atuais) });
  return atuais;
}

async function removeLotacaoFromDelegacia(delegaciaId, nomeLotacao) {
  const delegacia = await db.Delegacia.findByPk(delegaciaId);
  if (!delegacia) throw new Error('Delegacia não encontrada.');
  if (!isSeccional(delegacia)) throw new Error('Apenas delegacias seccionais possuem múltiplas lotações.');

  const alvo = String(nomeLotacao || '').trim();
  const atuais = getLotacoes(delegacia);
  if (atuais.length <= 1) {
    throw new Error('A delegacia seccional deve manter pelo menos uma lotação cadastrada.');
  }

  const emUso = await db.User.count({ where: { delegacia_id: delegacia.id, lotacao: alvo } });
  if (emUso > 0) {
    throw new Error(`Não é possível remover "${alvo}" porque há ${emUso} cadastro(s) de servidor vinculado(s) a esta lotação.`);
  }

  const filtradas = atuais.filter((item) => item !== alvo);
  if (filtradas.length === atuais.length) {
    throw new Error('Lotação não encontrada.');
  }

  await db.Cobertura.destroy({
    where: {
      delegacia_id: delegacia.id,
      [Op.or]: [{ lotacao_a: alvo }, { lotacao_b: alvo }]
    }
  });

  await delegacia.update({ lotacoes_json: JSON.stringify(filtradas) });
  return filtradas;
}

async function resolveDelegaciaForPublic(req) {
  const todas = await db.Delegacia.findAll({
    order: [['principal', 'DESC'], ['nome', 'ASC']]
  });

  // Se o administrador estiver logado, sempre foca na própria delegacia
  if (req.session && req.session.admin && req.session.admin.delegacia_id) {
    const own = todas.find((d) => Number(d.id) === Number(req.session.admin.delegacia_id));
    if (own) return { delegacia: own, delegacias: todas, lockedToAdmin: true };
  }

  const queryParam = String((req.query && req.query.delegacia) || '').trim();
  let selected = null;
  if (queryParam) {
    selected = todas.find((d) => d.slug === queryParam || String(d.id) === queryParam) || null;
  }
  if (!selected) {
    selected = todas.find((d) => d.principal) || todas[0] || null;
  }
  return { delegacia: selected, delegacias: todas, lockedToAdmin: false };
}

module.exports = {
  CATEGORY_METADATA,
  DEFAULT_LOTACOES,
  addLotacaoToDelegacia,
  buildDefaultSettingsPayload,
  createDelegacia,
  ensureDefaultDelegacia,
  generateUniqueSlug,
  getActiveCategories,
  getCategoriesForDisplay,
  getCategoryMeta,
  getDefaultLotacao,
  getLotacoes,
  getOrCreateSettings,
  isSeccional,
  listDelegacias,
  parseLotacoesInput,
  removeLotacaoFromDelegacia,
  resolveDelegaciaForPublic,
  slugify
};
