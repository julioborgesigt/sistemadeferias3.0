// controllers/userController.js
const { User, Vacation } = require('../models');
const { formatDateToBR, formatDateToISO } = require('../utils/dateUtils');

const userService = require('../services/userService');
const migrationService = require('../services/migrationService');
const { buildLimitPayload, summarizeLimits } = require('../services/limitsService');
const { listarPares, adicionarPar, removerPar } = require('../services/lotacaoService');
const {
  addLotacaoToDelegacia,
  getActiveCategories,
  getCategoriesForDisplay,
  getCategoryMeta,
  getLotacoes,
  getOrCreateSettings,
  removeLotacaoFromDelegacia,
  resolveDelegaciaForPublic
} = require('../services/delegaciaService');
const db = require('../models');

function getDelegaciaId(req) {
  return Number((req.delegacia && req.delegacia.id) || (req.session && req.session.admin && req.session.admin.delegacia_id) || 1);
}

async function dashboard(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const delegacia = req.delegacia;

    const users = await User.findAll({
      where: { delegacia_id: delegaciaId },
      include: [{
        model: Vacation,
        required: false,
        where: { delegacia_id: delegaciaId }
      }],
      order: [['classificacao', 'ASC']],
    });
    users.forEach((user) => {
      if (user.Vacations) {
        user.Vacations = user.Vacations.filter((vac) => Number(vac.ano_referencia) === Number(user.ano_referencia));
      }
    });

    const settings = await getOrCreateSettings(delegaciaId);
    const displayCategories = getCategoriesForDisplay(delegacia, users);

    const distinctYearsRaw = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('ano_referencia')), 'ano_referencia']],
      where: { delegacia_id: delegaciaId },
      order: [['ano_referencia', 'DESC']],
      raw: true
    });
    const distinctYears = distinctYearsRaw.map((item) => item.ano_referencia);

    const dashboardTables = displayCategories.map((categoria) => {
      const meta = getCategoryMeta(categoria);
      return {
        categoria,
        title: meta.dashboardTitle,
        id: meta.tableId,
        downloadId: meta.downloadId,
        users: users.filter((u) => u.categoria === categoria)
      };
    });

    res.render('admin_dashboard', {
      admin: req.session.admin,
      users,
      settings,
      limitSnapshot: summarizeLimits(users, settings, { activeCategories: displayCategories }),
      dashboardTables,
      distinctYears,
      formatDate: formatDateToBR,
      formatDateISO: formatDateToISO,
    });
  } catch (error) {
    console.error('Erro ao carregar o dashboard:', error);
    if (req.session && req.session.admin) {
      return res.status(500).render('partials/error', {
        title: 'Erro ao carregar o painel',
        message: 'Não foi possível carregar o dashboard. O detalhe ficou registrado no log do servidor.',
        statusCode: 500
      });
    }
    req.flash('error_msg', 'Erro ao carregar os dados do dashboard.');
    res.redirect('/auth/login');
  }
}

async function showRegistrationForm(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const distinctDates = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('data_ingresso')), 'data_ingresso']],
      where: { delegacia_id: delegaciaId },
      raw: true
    });
    res.render('user_registration', { distinctDates, old: req.body || {} });
  } catch (error) {
    console.error('Erro ao carregar formulário de registro:', error);
    req.flash('error_msg', 'Erro ao carregar o formulário.');
    res.redirect('/users/dashboard');
  }
}

async function registerUser(req, res) {
  const delegaciaId = getDelegaciaId(req);
  try {
    await userService.createUser(req.body, req.delegacia || delegaciaId);
    req.flash('success_msg', 'Usuário cadastrado com sucesso!');
    res.render('user_registration_confirmation', { success_msg: req.flash('success_msg') });
  } catch (error) {
    console.error('Erro ao registrar usuário:', error);
    req.flash('error_msg', error.message);
    const distinctDates = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('data_ingresso')), 'data_ingresso']],
      where: { delegacia_id: delegaciaId },
      raw: true
    });
    res.render('user_registration', {
      distinctDates,
      old: req.body,
      error_msg: req.flash('error_msg'),
    });
  }
}

async function editUserForm(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula, ano } = req.params;
    const user = await User.findOne({ where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano } });
    if (!user) {
      return res.status(404).send('Usuário não encontrado');
    }

    const userParaView = {
      ...user.toJSON(),
      data_nascimento_iso: formatDateToISO(user.data_nascimento),
      data_ingresso_iso: formatDateToISO(user.data_ingresso)
    };

    const categoriesForSelect = getCategoriesForDisplay(req.delegacia, [user]);
    res.render('user_edit_form', { user: userParaView, categoriesForSelect });
  } catch (error) {
    console.error('ERRO DETALHADO em editUserForm:', error);
    res.status(500).send('Erro interno ao carregar o formulário de usuário.');
  }
}

async function updateUser(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula, ano } = req.params;
    await userService.updateUser(matricula, ano, req.body, req.delegacia || delegaciaId);
    req.flash('success_msg', 'Usuário atualizado com sucesso!');
  } catch (error) {
    console.error('Erro ao atualizar usuário:', error);
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/dashboard');
}

async function getUserYears(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula } = req.params;
    const userYears = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('ano_referencia')), 'ano_referencia']],
      where: { delegacia_id: delegaciaId, matricula },
      order: [['ano_referencia', 'DESC']],
      raw: true
    });
    const years = userYears.map((u) => u.ano_referencia);
    res.json({ success: true, years });
  } catch (error) {
    console.error('Erro ao buscar anos do usuário:', error);
    res.status(500).json({ success: false, message: 'Erro ao buscar dados.' });
  }
}

async function deleteUser(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula, anos_referencia } = req.body;
    const yearsToDelete = Array.isArray(anos_referencia) ? anos_referencia : [anos_referencia];

    if (!matricula || !yearsToDelete || yearsToDelete.length === 0) {
      req.flash('error_msg', 'Matrícula ou anos de referência inválidos.');
      return res.redirect('/users/dashboard');
    }

    const deletedCount = await userService.deleteUser(matricula, yearsToDelete, delegaciaId);

    if (deletedCount > 0) {
      req.flash('success_msg', `Registros para a matrícula ${matricula} nos anos [${yearsToDelete.join(', ')}] foram apagados.`);
    } else {
      req.flash('error_msg', `Nenhum registro encontrado para a matrícula ${matricula} nos anos selecionados.`);
    }
  } catch (error) {
    console.error('Erro ao apagar matrícula:', error);
    req.flash('error_msg', 'Erro ao apagar matrícula.');
  }
  res.redirect('/users/dashboard');
}

async function resetVacations(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula, anos_referencia } = req.body;
    const yearsToReset = Array.isArray(anos_referencia) ? anos_referencia : [anos_referencia];

    if (!matricula || !yearsToReset || yearsToReset.length === 0) {
      req.flash('error_msg', 'Matrícula ou anos de referência inválidos.');
      return res.redirect('/users/dashboard');
    }

    const deletedCount = await userService.resetUserVacations(matricula, yearsToReset, delegaciaId);
    req.flash('success_msg', `${deletedCount} registro(s) de férias para a matrícula ${matricula} nos anos [${yearsToReset.join(', ')}] foram removidos.`);
  } catch (error) {
    console.error('Erro ao resetar férias:', error);
    req.flash('error_msg', 'Erro ao resetar férias.');
  }
  res.redirect('/users/dashboard');
}

async function migrateUsers(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { sourceYear, targetYear } = req.body;
    if (sourceYear === targetYear) {
      req.flash('error_msg', 'O ano de origem e o de destino não podem ser iguais.');
      return res.redirect('/users/dashboard');
    }
    const count = await migrationService.migrateData(Number(sourceYear), Number(targetYear), delegaciaId);
    req.flash('success_msg', `${count} usuários migrados de ${sourceYear} para ${targetYear} com sucesso.`);
  } catch (error) {
    console.error('Erro na migração:', error);
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/dashboard');
}

async function updateLimits(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const activeCategories = getActiveCategories(req.delegacia);
    const payload = buildLimitPayload(req.body, activeCategories);
    const settings = await getOrCreateSettings(delegaciaId);
    await settings.update(payload);
    req.flash('success_msg', 'Limites atualizados com sucesso!');
  } catch (error) {
    console.error('Erro ao atualizar limites:', error);
    req.flash('error_msg', error.message || 'Erro ao atualizar os limites.');
  }
  res.redirect('/users/dashboard');
}

async function showClassification(req, res) {
  try {
    const { delegacia, delegacias, lockedToAdmin } = await resolveDelegaciaForPublic(req);
    const delegaciaId = delegacia ? delegacia.id : 1;
    const selectedYear = req.query.year ? parseInt(req.query.year, 10) : new Date().getFullYear();

    const distinctYearsRaw = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('ano_referencia')), 'ano_referencia']],
      where: { delegacia_id: delegaciaId },
      order: [['ano_referencia', 'DESC']],
      raw: true
    });
    const distinctYears = distinctYearsRaw.map((item) => item.ano_referencia);

    const users = await User.findAll({
      where: { delegacia_id: delegaciaId, ano_referencia: selectedYear },
      include: [{
        model: Vacation,
        required: false,
        where: { delegacia_id: delegaciaId }
      }],
      order: [['classificacao', 'ASC']]
    });

    const displayCategories = getCategoriesForDisplay(delegacia, users);
    const classificationTables = displayCategories.map((categoria) => {
      const meta = getCategoryMeta(categoria);
      return {
        categoria,
        title: meta.classificationTitle,
        users: users.filter((u) => u.categoria === categoria)
      };
    });

    res.render('classification', {
      classificationTables,
      delegaciaSelecionada: delegacia,
      delegacias,
      lockedToAdmin,
      formatDate: formatDateToBR,
      distinctYears,
      selectedYear
    });
  } catch (error) {
    console.error('Erro ao carregar a classificação:', error);
    req.flash('error_msg', 'Erro ao carregar a página de classificação.');
    res.redirect('/');
  }
}

async function showCoberturas(req, res) {
  try {
    const delegacia = req.delegacia;
    const delegaciaId = getDelegaciaId(req);
    const pares = await listarPares(delegaciaId);
    const lotacoes = getLotacoes(delegacia);
    res.render('coberturas', { pares, lotacoes });
  } catch (error) {
    console.error('Erro ao carregar coberturas:', error);
    req.flash('error_msg', 'Não foi possível carregar as coberturas.');
    res.redirect('/users/dashboard');
  }
}

async function createCobertura(req, res) {
  try {
    await adicionarPar(req.body.lotacao_a, req.body.lotacao_b, req.delegacia);
    req.flash('success_msg', 'Cobertura recíproca salva.');
  } catch (error) {
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/coberturas');
}

async function deleteCobertura(req, res) {
  try {
    await removerPar(req.body.id, getDelegaciaId(req));
    req.flash('success_msg', 'Cobertura removida.');
  } catch (error) {
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/coberturas');
}

async function addLotacao(req, res) {
  try {
    await addLotacaoToDelegacia(getDelegaciaId(req), req.body.nome_lotacao);
    req.flash('success_msg', 'Lotação adicionada à delegacia seccional.');
  } catch (error) {
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/coberturas');
}

async function removeLotacao(req, res) {
  try {
    await removeLotacaoFromDelegacia(getDelegaciaId(req), req.body.nome_lotacao);
    req.flash('success_msg', 'Lotação removida da delegacia seccional.');
  } catch (error) {
    req.flash('error_msg', error.message);
  }
  res.redirect('/users/coberturas');
}

module.exports = {
  dashboard,
  showRegistrationForm,
  registerUser,
  editUserForm,
  updateUser,
  deleteUser,
  resetVacations,
  migrateUsers,
  updateLimits,
  showClassification,
  getUserYears,
  showCoberturas,
  createCobertura,
  deleteCobertura,
  addLotacao,
  removeLotacao
};