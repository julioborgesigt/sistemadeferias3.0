// services/limitsService.js
const { Op } = require('sequelize');
const { Vacation, User } = require('../models');
const { getOrCreateSettings } = require('./delegaciaService');

const constants = require('../config/constants');

const BASE_CARGOS = [...constants.BASE_CATEGORIES];
const ALL_CARGOS = [...constants.ALL_CATEGORIES];
const CARGOS = ALL_CARGOS;
const GERAL_KEY = 'GERAL';

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];

const SUFFIX_MAP = {
  'OIP-I/E': 'ipc',
  'OIP-I/P': 'ipc_p',
  'OIP-C/E': 'epc',
  'OIP-C/P': 'epc_p',
  'DPC-E': 'dpc',
  'DPC-P': 'dpc_p',
  'IPC': 'ipc',
  'IPC-P': 'ipc_p',
  'EPC': 'epc',
  'EPC-P': 'epc_p',
  'DPC': 'dpc',
  'GERAL': 'geral'
};

function normalizeCategoria(categoria) {
  const value = String(categoria || '').trim().toUpperCase();
  const mapped = constants.LEGACY_CATEGORY_MAP[value] || value;
  return ALL_CARGOS.includes(mapped) ? mapped : null;
}

function cargoFromCategoria(categoria) {
  const value = normalizeCategoria(categoria) || String(categoria || '').trim().toUpperCase();
  if (value.startsWith('OIP-I') || value.startsWith('IPC')) return 'OIP-I';
  if (value.startsWith('OIP-C') || value.startsWith('EPC')) return 'OIP-C';
  if (value.startsWith('DPC')) return 'DPC';
  return null;
}

function suffixForKey(key) {
  const normalized = String(key || '').trim().toUpperCase();
  return SUFFIX_MAP[normalized] || null;
}

function floorPercent(percent, total) {
  const pct = Number(percent);
  const amount = Number(total);
  if (!Number.isFinite(pct) || !Number.isFinite(amount) || pct <= 0 || amount <= 0) return 0;
  return Math.floor((pct * amount) / 100);
}

function utcDateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function brazilToday(refDate = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(refDate);
  const read = (type) => Number(parts.find((part) => part.type === type).value);
  const year = read('year');
  const month = read('month');
  const day = read('day');
  return {
    year,
    month,
    day,
    date: new Date(Date.UTC(year, month - 1, day)),
    monthLabel: `${MESES[month - 1]} de ${year}`
  };
}

function countBusinessDays(start, end) {
  if (!start || !end || start > end) return 0;
  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

function readNumber(settings, key, fallback) {
  if (!settings) return fallback;
  const value = settings[key];
  if (value === null || value === undefined || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function ruleForCargo(settings, key, efetivo) {
  const rawKey = String(key || '').trim().toUpperCase();
  const normalizedKey = rawKey === GERAL_KEY ? GERAL_KEY : (normalizeCategoria(rawKey) || rawKey);
  const suffix = suffixForKey(normalizedKey);
  if (!suffix) {
    throw new Error(`Chave de limite inválida: ${key}`);
  }
  const pctPrimeiro = readNumber(settings, `pct_primeiro_${suffix}`, 15);
  const rawMax = settings ? settings[`max_seguintes_${suffix}`] : null;
  const maxInformado = rawMax === null || rawMax === undefined || rawMax === '' ? null : Number(rawMax);
  const sugestao20 = floorPercent(20, efetivo);
  const maxSeguintes = maxInformado === null || !Number.isFinite(maxInformado) ? sugestao20 : maxInformado;
  return {
    cargo: normalizedKey,
    label: normalizedKey === GERAL_KEY ? 'Geral' : normalizedKey,
    suffix,
    efetivo,
    pctPrimeiro,
    limiteInicios: floorPercent(pctPrimeiro, efetivo),
    maxSeguintes,
    maxSeguintesInformado: Number.isFinite(maxInformado) ? maxInformado : null,
    sugestao20,
    toleranciaDias: readNumber(settings, `tolerancia_dias_${suffix}`, 0)
  };
}

function countEfetivo(pessoas) {
  const totals = {
    'OIP-I/E': 0,
    'OIP-I/P': 0,
    'OIP-C/E': 0,
    'OIP-C/P': 0,
    'DPC-E': 0,
    'DPC-P': 0,
    'GERAL': 0
  };
  for (const pessoa of pessoas || []) {
    const cat = normalizeCategoria(pessoa.categoria);
    if (cat) {
      totals[cat] += 1;
      totals.GERAL += 1;
    }
  }
  return totals;
}

function businessOverlapDays(inicio, fim, periodos) {
  const days = new Set();
  for (const periodo of periodos) {
    const start = inicio > periodo.inicio ? inicio : periodo.inicio;
    const end = fim < periodo.fim ? fim : periodo.fim;
    if (!start || !end || start > end) continue;
    const cursor = new Date(start.getTime());
    while (cursor <= end) {
      const weekday = cursor.getUTCDay();
      if (weekday !== 0 && weekday !== 6) days.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  return days.size;
}

function quantidade(amount, singular, plural) {
  return `${amount} ${Number(amount) === 1 ? singular : plural}`;
}

function listarNomes(matriculas, ferias) {
  return matriculas.map((matricula) => {
    const item = ferias.find((feriasItem) => String(feriasItem.matricula) === String(matricula));
    return item && item.nome ? item.nome : matricula;
  });
}

function sujeitoDaRegra(regra) {
  return regra.cargo === GERAL_KEY
    ? 'O limite geral da delegacia'
    : `O cargo ${regra.cargo}`;
}

function evaluatePeriodLimit({ regra, periodoNumero, inicio, fim, outrasFerias }) {
  const start = utcDateOnly(inicio);
  const end = utcDateOnly(fim);
  if (!start || !end) {
    return { allowed: false, message: 'Datas do período inválidas para a verificação de limites.' };
  }

  const sujeito = sujeitoDaRegra(regra);

  if (Number(periodoNumero) === 1) {
    const year = start.getUTCFullYear();
    const month = start.getUTCMonth();
    const matriculas = new Set();
    for (const ferias of outrasFerias) {
      if (Number(ferias.periodo) !== 1) continue;
      const existente = utcDateOnly(ferias.inicio);
      if (!existente) continue;
      if (existente.getUTCFullYear() === year && existente.getUTCMonth() === month) {
        matriculas.add(String(ferias.matricula));
      }
    }
    if (matriculas.size + 1 > regra.limiteInicios) {
      const nomes = listarNomes([...matriculas], outrasFerias);
      const ocupacao = nomes.length ? ` Já iniciam neste mês: ${nomes.join(', ')}.` : '';
      return {
        allowed: false,
        message: `${sujeito} permite ${quantidade(regra.limiteInicios, 'início', 'inícios')} de 1º período ou período único em ${MESES[month]} de ${year} (${regra.pctPrimeiro}% de ${quantidade(regra.efetivo, 'servidor', 'servidores')}, arredondado para baixo).${ocupacao}`
      };
    }
    return { allowed: true };
  }

  const porServidor = new Map();
  for (const ferias of outrasFerias) {
    if (Number(ferias.periodo) < 2) continue;
    const inicioExistente = utcDateOnly(ferias.inicio);
    const fimExistente = utcDateOnly(ferias.fim);
    if (!inicioExistente || !fimExistente) continue;
    const matricula = String(ferias.matricula);
    if (!porServidor.has(matricula)) {
      porServidor.set(matricula, { nome: ferias.nome || matricula, periodos: [] });
    }
    porServidor.get(matricula).periodos.push({ inicio: inicioExistente, fim: fimExistente });
  }

  const conflitos = [];
  for (const info of porServidor.values()) {
    const dias = businessOverlapDays(start, end, info.periodos);
    if (dias > regra.toleranciaDias) conflitos.push({ nome: info.nome, dias });
  }

  if (conflitos.length + 1 > regra.maxSeguintes) {
    const origem = regra.maxSeguintesInformado === null
      ? `${quantidade(regra.maxSeguintes, 'servidor', 'servidores')}, correspondente a 20% de ${quantidade(regra.efetivo, 'servidor', 'servidores')}, arredondado para baixo`
      : quantidade(regra.maxSeguintes, 'servidor', 'servidores');
    const lista = conflitos.length
      ? ` O período informado ultrapassa o limite com: ${conflitos.map((item) => `${item.nome} (${quantidade(item.dias, 'dia útil', 'dias úteis')})`).join(', ')}.`
      : ' Não há vaga para mais um servidor em 2º ou 3º período.';
    return {
      allowed: false,
      message: `${sujeito} permite ${origem} em 2º ou 3º período ao mesmo tempo. Choques de até ${quantidade(regra.toleranciaDias, 'dia útil', 'dias úteis')} são ignorados.${lista}`
    };
  }

  return { allowed: true };
}

function summarizeGroup(listaUsuarios, settings, key, hoje) {
  const regra = ruleForCargo(settings, key, listaUsuarios.length);
  const inicios = new Set();
  const seguintesHoje = new Set();
  for (const user of listaUsuarios) {
    for (const ferias of user.Vacations || []) {
      const inicio = utcDateOnly(ferias.data_inicio);
      const fim = utcDateOnly(ferias.data_fim);
      if (Number(ferias.periodo) === 1 && inicio && inicio.getUTCFullYear() === hoje.year && inicio.getUTCMonth() === hoje.month - 1) {
        inicios.add(user.matricula);
      }
      if (Number(ferias.periodo) >= 2 && inicio && fim && inicio <= hoje.date && fim >= hoje.date) {
        seguintesHoje.add(user.matricula);
      }
    }
  }
  return {
    ...regra,
    iniciosNoMes: inicios.size,
    emSeguintesHoje: seguintesHoje.size
  };
}

function summarizeLimits(users, settings, options = {}) {
  const refDate = options instanceof Date ? options : (options.refDate || new Date());
  const activeCategories = Array.isArray(options.activeCategories) && options.activeCategories.length
    ? options.activeCategories
    : ALL_CARGOS;
  const hoje = brazilToday(refDate);
  const usuariosDoAno = (users || []).filter((user) => Number(user.ano_referencia) === hoje.year);
  const cargos = {};

  for (const cargo of activeCategories) {
    const doCargo = usuariosDoAno.filter((user) => normalizeCategoria(user.categoria) === cargo);
    cargos[cargo] = summarizeGroup(doCargo, settings, cargo, hoje);
  }
  cargos[GERAL_KEY] = summarizeGroup(usuariosDoAno, settings, GERAL_KEY, hoje);

  const columns = [...activeCategories, GERAL_KEY];
  return {
    year: hoje.year,
    monthLabel: hoje.monthLabel,
    activeCategories,
    columns,
    cargos
  };
}

function parseBounded(value, min, max) {
  const number = Number(String(value).trim());
  if (!Number.isInteger(number) || number < min || number > max) return null;
  return number;
}

function buildLimitPayload(body, activeCategories = ALL_CARGOS) {
  const payload = {};
  const keys = [...activeCategories, GERAL_KEY];

  for (const key of keys) {
    const suffix = suffixForKey(key);
    if (!suffix) continue;

    const percent = parseBounded(body[`pct_primeiro_${suffix}`], 0, 100);
    if (percent === null) {
      throw new Error('A porcentagem de inícios do 1º período deve ser um inteiro entre 0 e 100.');
    }
    payload[`pct_primeiro_${suffix}`] = percent;

    const rawMax = body[`max_seguintes_${suffix}`];
    if (rawMax === undefined || rawMax === null || String(rawMax).trim() === '') {
      payload[`max_seguintes_${suffix}`] = null;
    } else {
      const max = parseBounded(rawMax, 0, 10000);
      if (max === null) {
        throw new Error('O limite de servidores em 2º ou 3º período deve ser um inteiro a partir de zero, ou ficar em branco para usar 20% do efetivo.');
      }
      payload[`max_seguintes_${suffix}`] = max;
    }

    const tolerance = parseBounded(body[`tolerancia_dias_${suffix}`], 0, 366);
    if (tolerance === null) {
      throw new Error('A tolerância de choque deve ser um inteiro entre 0 e 366 dias úteis.');
    }
    payload[`tolerancia_dias_${suffix}`] = tolerance;
  }

  return payload;
}

async function checkVacationPeriods({ user, periods, ano_referencia, delegaciaId = null, matriculaToExclude = null }) {
  const categoriaExata = normalizeCategoria(user.categoria);
  if (!categoriaExata) return ['A categoria informada não pertence a um cargo com limite configurável.'];

  const dId = Number(delegaciaId || user.delegacia_id || 1);
  const anoNum = Number(ano_referencia);
  const settings = await getOrCreateSettings(dId);

  // Busca todo o efetivo da delegacia no ano para aplicar tanto a trava individual do cargo quanto a trava geral
  const todasPessoas = await User.findAll({
    attributes: ['matricula', 'nome', 'categoria'],
    where: {
      delegacia_id: dId,
      ano_referencia: anoNum
    },
    raw: true
  });

  const nomesGeral = new Map();
  const nomesCargo = new Map();
  for (const pessoa of todasPessoas) {
    const mat = String(pessoa.matricula);
    nomesGeral.set(mat, pessoa.nome);
    if (normalizeCategoria(pessoa.categoria) === categoriaExata) {
      nomesCargo.set(mat, pessoa.nome);
    }
  }

  const matriculasGeral = [...nomesGeral.keys()];
  const todasFerias = matriculasGeral.length
    ? await Vacation.findAll({
      where: {
        delegacia_id: dId,
        ano_referencia: anoNum,
        matricula: { [Op.in]: matriculasGeral }
      },
      raw: true
    })
    : [];

  const excluir = matriculaToExclude === null || matriculaToExclude === undefined ? null : String(matriculaToExclude);

  const outrasFeriasGeral = todasFerias
    .filter((item) => String(item.matricula) !== excluir)
    .map((item) => ({
      matricula: String(item.matricula),
      nome: nomesGeral.get(String(item.matricula)) || String(item.matricula),
      periodo: item.periodo,
      inicio: item.data_inicio,
      fim: item.data_fim
    }));

  const outrasFeriasCargo = outrasFeriasGeral.filter((item) => nomesCargo.has(item.matricula));

  const regraCargo = ruleForCargo(settings, categoriaExata, nomesCargo.size);
  const regraGeral = ruleForCargo(settings, GERAL_KEY, nomesGeral.size);

  const errors = [];
  periods.forEach((period, index) => {
    const periodoNumero = index + 1;

    const resultCargo = evaluatePeriodLimit({
      regra: regraCargo,
      periodoNumero,
      inicio: period.inicio,
      fim: period.fim,
      outrasFerias: outrasFeriasCargo
    });
    if (!resultCargo.allowed) errors.push(resultCargo.message);

    const resultGeral = evaluatePeriodLimit({
      regra: regraGeral,
      periodoNumero,
      inicio: period.inicio,
      fim: period.fim,
      outrasFerias: outrasFeriasGeral
    });
    if (!resultGeral.allowed) errors.push(resultGeral.message);
  });

  return [...new Set(errors)];
}

module.exports = {
  ALL_CARGOS,
  BASE_CARGOS,
  CARGOS,
  GERAL_KEY,
  brazilToday,
  buildLimitPayload,
  businessOverlapDays,
  cargoFromCategoria,
  checkVacationPeriods,
  countBusinessDays,
  countEfetivo,
  evaluatePeriodLimit,
  floorPercent,
  normalizeCategoria,
  ruleForCargo,
  suffixForKey,
  summarizeLimits,
  utcDateOnly
};
