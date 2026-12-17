// services/userService.js
const { User, Vacation, Delegacia } = require('../models');
const { Op } = require('sequelize');
const classificationService = require('./classificationService');
const { diffInDays, parseDateToUTC } = require('../utils/dateUtils');
const { normalizarLotacao } = require('./lotacaoService');
const {
  getActiveCategories,
  getDefaultLotacao,
  getLotacoes,
  isSeccional
} = require('./delegaciaService');

async function resolveDelegacia(delegaciaOrId) {
  if (delegaciaOrId && typeof delegaciaOrId === 'object' && delegaciaOrId.id) {
    return delegaciaOrId;
  }
  const id = Number(delegaciaOrId) || 1;
  return Delegacia.findByPk(id);
}

function lotacaoInformada(valor, delegacia) {
  if (!isSeccional(delegacia)) {
    return getDefaultLotacao(delegacia);
  }
  const lista = getLotacoes(delegacia);
  const padrao = getDefaultLotacao(delegacia);
  const lotacao = normalizarLotacao(valor || padrao, lista);
  if (!lotacao) throw new Error('Selecione uma lotação válida da lista.');
  return lotacao;
}

const constants = require('../config/constants');

function validarCategoria(categoria, delegacia, categoriaAtual = null) {
  const normalizada = constants.LEGACY_CATEGORY_MAP[categoria] || categoria;
  const atualNormalizada = categoriaAtual ? (constants.LEGACY_CATEGORY_MAP[categoriaAtual] || categoriaAtual) : null;
  const permitidas = getActiveCategories(delegacia);
  if (permitidas.includes(normalizada)) return normalizada;
  if (atualNormalizada && normalizada === atualNormalizada) return normalizada;
  throw new Error('O cargo selecionado não está habilitado para esta delegacia.');
}

async function createUser(userData, delegaciaOrId = 1) {
  const delegacia = await resolveDelegacia(delegaciaOrId);
  const delegaciaId = delegacia ? delegacia.id : (Number(delegaciaOrId) || 1);
  const { matricula, ano_referencia } = userData;

  const existingUser = await User.findOne({
    where: { delegacia_id: delegaciaId, matricula, ano_referencia }
  });
  if (existingUser) {
    throw new Error('Usuário já cadastrado para este ano de referência.');
  }

  const categoriaValidada = validarCategoria(userData.categoria, delegacia);

  const preparedData = {
    ...userData,
    delegacia_id: delegaciaId,
    categoria: categoriaValidada,
    gestante: userData.gestante === 'on' || userData.gestante === true,
    estudante: userData.estudante === 'on' || userData.estudante === true,
    doisvinculos: userData.doisvinculos === 'on' || userData.doisvinculos === true,
    possui_conjuge: userData.possui_conjuge === 'on' || userData.possui_conjuge === true,
    qtd_filhos: parseInt(userData.qtd_filhos, 10) || 0,
  };

  if (User.rawAttributes.lotacao) {
    preparedData.lotacao = lotacaoInformada(userData.lotacao, delegacia);
  }

  if (preparedData.data_ingresso && preparedData.data_nascimento && preparedData.ano_referencia) {
    const referenceDate = new Date(preparedData.ano_referencia, 11, 31);
    const dataIngresso = parseDateToUTC(preparedData.data_ingresso);
    const dataNascimento = parseDateToUTC(preparedData.data_nascimento);
    preparedData.data_ingresso_dias = diffInDays(dataIngresso, referenceDate);
    preparedData.data_nascimento_dias = diffInDays(dataNascimento, referenceDate);
  } else {
    throw new Error('Dados essenciais (datas ou ano de referência) estão faltando para o cálculo.');
  }

  const newUser = await User.create(preparedData);
  await classificationService.updateUserClassification(delegaciaId);
  return newUser;
}

async function updateUser(matricula, ano, updateData, delegaciaOrId = 1) {
  const delegacia = await resolveDelegacia(delegaciaOrId);
  const delegaciaId = delegacia ? delegacia.id : (Number(delegaciaOrId) || 1);

  const user = await User.findOne({
    where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano }
  });
  if (!user) {
    throw new Error('Usuário não encontrado para atualização.');
  }

  const categoriaValidada = validarCategoria(updateData.categoria || user.categoria, delegacia, user.categoria);

  const preparedData = {
    ...updateData,
    delegacia_id: delegaciaId,
    categoria: categoriaValidada,
    gestante: updateData.gestante === 'on' || updateData.gestante === true,
    estudante: updateData.estudante === 'on' || updateData.estudante === true,
    doisvinculos: updateData.doisvinculos === 'on' || updateData.doisvinculos === true,
    possui_conjuge: updateData.possui_conjuge === 'on' || updateData.possui_conjuge === true,
    qtd_filhos: parseInt(updateData.qtd_filhos, 10) || 0,
  };

  if (User.rawAttributes.lotacao) {
    preparedData.lotacao = lotacaoInformada(updateData.lotacao, delegacia);
  }

  const dataForCalc = { ...user.toJSON(), ...preparedData };
  if (dataForCalc.data_ingresso && dataForCalc.data_nascimento && dataForCalc.ano_referencia) {
    const referenceDate = new Date(dataForCalc.ano_referencia, 11, 31);
    const dataIngresso = parseDateToUTC(dataForCalc.data_ingresso);
    const dataNascimento = parseDateToUTC(dataForCalc.data_nascimento);
    preparedData.data_ingresso_dias = diffInDays(dataIngresso, referenceDate);
    preparedData.data_nascimento_dias = diffInDays(dataNascimento, referenceDate);
  }

  await user.update(preparedData);
  await classificationService.updateUserClassification(delegaciaId);
  return user;
}

async function deleteUser(matricula, anos_referencia, delegaciaId = 1) {
  const dId = Number(delegaciaId) || 1;
  const years = Array.isArray(anos_referencia) ? anos_referencia : [anos_referencia];

  await Vacation.destroy({
    where: { delegacia_id: dId, matricula, ano_referencia: { [Op.in]: years } }
  });
  const deletedCount = await User.destroy({
    where: { delegacia_id: dId, matricula, ano_referencia: { [Op.in]: years } }
  });

  if (deletedCount > 0) {
    await classificationService.updateUserClassification(dId);
  }
  return deletedCount;
}

async function resetUserVacations(matricula, anos_referencia, delegaciaId = 1) {
  const dId = Number(delegaciaId) || 1;
  const years = Array.isArray(anos_referencia) ? anos_referencia : [anos_referencia];

  const deletedCount = await Vacation.destroy({
    where: { delegacia_id: dId, matricula, ano_referencia: { [Op.in]: years } }
  });
  return deletedCount;
}

module.exports = {
  createUser,
  updateUser,
  deleteUser,
  resetUserVacations
};