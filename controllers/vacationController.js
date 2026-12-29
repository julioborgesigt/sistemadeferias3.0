// controllers/vacationController.js
const { User, Vacation } = require('../models');
const { Op } = require('sequelize');
const db = require('../models');
const { parseDateToUTC, formatDateToISO } = require('../utils/dateUtils');
const validationService = require('../services/vacationValidationService');
const { relatorio } = require('../services/lotacaoService');
const { normalizeCategoria } = require('../services/limitsService');
const {
  getActiveCategories,
  getCategoryMeta,
  resolveDelegaciaForPublic
} = require('../services/delegaciaService');

function getDelegaciaId(req) {
  return Number((req.delegacia && req.delegacia.id) || (req.session && req.session.admin && req.session.admin.delegacia_id) || 1);
}

async function showAdminVacationForm(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const allUsers = await User.findAll({
      where: { delegacia_id: delegaciaId },
      include: [{
        model: Vacation,
        required: false,
        where: { delegacia_id: delegaciaId }
      }],
      order: [['nome', 'ASC']]
    });

    const users = allUsers.filter((user) => {
      const feriasDoAno = (user.Vacations || []).filter((v) => Number(v.ano_referencia) === Number(user.ano_referencia));
      return feriasDoAno.length === 0;
    });

    res.render('admin_vacation_form', { users, old: {}, clashes: [] });
  } catch (error) {
    console.error('Erro ao carregar formulário de férias do admin:', error);
    req.flash('error_msg', 'Erro ao carregar a lista de usuários.');
    res.redirect('/users/dashboard');
  }
}

async function adminMarkVacation(req, res) {
  const delegaciaId = getDelegaciaId(req);
  const { matricula, ano_referencia, qtd_periodos: qtd_periodos_str } = req.body;
  try {
    const user = await User.findOne({ where: { delegacia_id: delegaciaId, matricula, ano_referencia } });
    if (!user) {
      req.flash('error_msg', 'Usuário não encontrado para o ano de referência informado.');
      return res.redirect('/vacations/admin-form');
    }

    const periods = [];
    const numPeriods = parseInt(qtd_periodos_str.split('_')[0], 10);
    for (let i = 1; i <= numPeriods; i++) {
      if (req.body[`periodo${i}_inicio`] && req.body[`periodo${i}_fim`]) {
        periods.push({
          inicio: parseDateToUTC(req.body[`periodo${i}_inicio`]),
          fim: parseDateToUTC(req.body[`periodo${i}_fim`])
        });
      }
    }

    const ignorarChoques = req.body.ignorar_choques === '1' || req.body.ignorar_choques === 'on';
    const validationResult = await validationService.validatePeriods({
      user,
      periods,
      qtd_periodos_str,
      ano_referencia,
      ignorarChoques,
      delegacia: req.delegacia
    });

    if (!validationResult.isValid) {
      const mensagens = validationResult.errors.length ? validationResult.errors : validationResult.clashes;
      req.flash('error_msg', mensagens.join(' '));
      const users = await User.findAll({
        where: { delegacia_id: delegaciaId },
        order: [['nome', 'ASC']]
      });
      return res.render('admin_vacation_form', {
        users,
        old: req.body,
        clashes: validationResult.clashes || [],
        error_msg: req.flash('error_msg')
      });
    }

    const aviso = (validationResult.clashes || []).join('\n');
    for (let i = 0; i < periods.length; i++) {
      const registro = {
        delegacia_id: delegaciaId,
        matricula,
        periodo: i + 1,
        data_inicio: periods[i].inicio,
        data_fim: periods[i].fim,
        ano_referencia,
      };
      if (Vacation.rawAttributes.aprovado_com_choque) {
        registro.aprovado_com_choque = ignorarChoques && Boolean(aviso);
        registro.aviso_choque = registro.aprovado_com_choque ? aviso : null;
      }
      await Vacation.create(registro);
    }

    req.flash('success_msg', `Férias para ${user.nome} cadastradas com sucesso!`);
    res.render('admin_vacation_confirmation', { success_msg: req.flash('success_msg') });
  } catch (error) {
    console.error('Erro ao marcar férias (admin):', error);
    req.flash('error_msg', 'Ocorreu um erro inesperado ao processar a solicitação.');
    res.redirect('/vacations/admin-form');
  }
}

async function editVacationForm(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const { matricula, ano } = req.params;
    const user = await User.findOne({ where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano } });
    const ferias = await Vacation.findAll({
      where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano },
      order: [['periodo', 'ASC']]
    });

    if (!user) {
      return res.status(404).send('Usuário não encontrado.');
    }

    const feriasParaView = ferias.map((vac) => ({
      ...vac.toJSON(),
      data_inicio_iso: formatDateToISO(vac.data_inicio),
      data_fim_iso: formatDateToISO(vac.data_fim)
    }));

    res.render('vacation_edit_form', { user, ferias: feriasParaView });
  } catch (error) {
    console.error('ERRO DETALHADO em editVacationForm:', error);
    res.status(500).send('Erro interno ao carregar o formulário de férias.');
  }
}

async function updateVacation(req, res) {
  const delegaciaId = getDelegaciaId(req);
  const { matricula, ano } = req.params;
  const { qtd_periodos: qtd_periodos_str } = req.body;
  const t = await db.sequelize.transaction();

  try {
    const user = await User.findOne({
      where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano },
      transaction: t
    });
    if (!user) {
      await t.rollback();
      return res.status(404).json({ success: false, message: 'Usuário não encontrado.' });
    }

    await Vacation.destroy({
      where: { delegacia_id: delegaciaId, matricula, ano_referencia: ano },
      transaction: t
    });

    const periods = [];
    const numPeriods = parseInt(qtd_periodos_str.split('_')[0], 10);
    for (let i = 1; i <= numPeriods; i++) {
      if (req.body[`periodo${i}_inicio`] && req.body[`periodo${i}_fim`]) {
        periods.push({
          inicio: parseDateToUTC(req.body[`periodo${i}_inicio`]),
          fim: parseDateToUTC(req.body[`periodo${i}_fim`])
        });
      }
    }

    if (periods.length === 0) {
      await t.commit();
      return res.json({ success: true, message: 'Férias removidas com sucesso!' });
    }

    const ignorarChoques = req.body.ignorar_choques === '1' || req.body.ignorar_choques === 'on';
    const validationResult = await validationService.validatePeriods({
      user,
      periods,
      qtd_periodos_str,
      ano_referencia: ano,
      ignorarChoques,
      delegacia: req.delegacia
    });

    if (!validationResult.isValid) {
      await t.rollback();
      if ((validationResult.clashes || []).length && validationResult.errors.length === 0) {
        return res.status(409).json({
          success: false,
          requerAprovacao: true,
          clashes: validationResult.clashes,
          message: validationResult.clashes.join(' ')
        });
      }
      return res.status(400).json({ success: false, message: validationResult.errors.join(' ') });
    }

    const aviso = (validationResult.clashes || []).join('\n');
    for (let i = 0; i < periods.length; i++) {
      const registro = {
        delegacia_id: delegaciaId,
        matricula,
        periodo: i + 1,
        data_inicio: periods[i].inicio,
        data_fim: periods[i].fim,
        ano_referencia: ano,
      };
      if (Vacation.rawAttributes.aprovado_com_choque) {
        registro.aprovado_com_choque = ignorarChoques && Boolean(aviso);
        registro.aviso_choque = registro.aprovado_com_choque ? aviso : null;
      }
      await Vacation.create(registro, { transaction: t });
    }

    await t.commit();
    const complemento = aviso ? ' A aprovação ficou registrada como pendência.' : '';
    return res.json({ success: true, message: `Férias reagendadas com sucesso!${complemento}` });
  } catch (error) {
    await t.rollback();
    console.error('Erro ao atualizar férias:', error);
    return res.status(500).json({ success: false, message: 'Erro interno no servidor ao reagendar férias.' });
  }
}

function buildCalendarGroups(activeCategories) {
  const defs = [
    {
      key: 'OIP-I',
      groupLabel: 'Grupo OIP-I',
      singleLabel: 'OIP-I/E',
      candidates: ['OIP-I/E', 'OIP-I/P'],
      btnClass: 'btn-primary',
      outlineClass: 'btn-outline-primary'
    },
    {
      key: 'OIP-C',
      groupLabel: 'Grupo OIP-C',
      singleLabel: 'OIP-C/E',
      candidates: ['OIP-C/E', 'OIP-C/P'],
      btnClass: 'btn-success',
      outlineClass: 'btn-outline-success'
    },
    {
      key: 'DPC',
      groupLabel: 'Grupo DPC',
      singleLabel: 'DPC-E',
      candidates: ['DPC-E', 'DPC-P'],
      btnClass: 'btn-danger',
      outlineClass: 'btn-outline-danger'
    }
  ];

  return defs
    .map((def) => {
      const categories = def.candidates.filter((cat) => activeCategories.includes(cat));
      if (!categories.length) return null;
      return {
        key: def.key,
        display: categories.length > 1 ? def.groupLabel : def.singleLabel,
        categories,
        btnClass: def.btnClass,
        outlineClass: def.outlineClass
      };
    })
    .filter(Boolean);
}

function buildCalendarFilterState(activeCategories, selectedCategories) {
  const groups = buildCalendarGroups(activeCategories);
  const activeGroup = groups.find((group) => (
    selectedCategories.length > 0 &&
    selectedCategories.every((cat) => group.categories.includes(cat))
  )) || null;
  const isAllSelected = activeCategories.length > 0 &&
    activeCategories.every((cat) => selectedCategories.includes(cat));

  return {
    activeCategories,
    selectedCategories,
    calendarGroups: groups,
    activeGroup,
    isAllSelected
  };
}

async function showYearCalendar(req, res) {
  try {
    const { delegacia, delegacias, lockedToAdmin } = await resolveDelegaciaForPublic(req);
    const delegaciaId = delegacia ? delegacia.id : 1;
    const year = req.query.year ? parseInt(req.query.year, 10) : new Date().getFullYear();
    const rawCategory = req.query.category;
    const activeCategories = getActiveCategories(delegacia);
    const parsedCategories = rawCategory
      ? (Array.isArray(rawCategory) ? rawCategory : [rawCategory])
        .map((cat) => normalizeCategoria(cat) || cat)
        .filter((cat) => activeCategories.includes(cat))
      : activeCategories;
    const categories = parsedCategories.length ? [...new Set(parsedCategories)] : activeCategories;
    const filterState = buildCalendarFilterState(activeCategories, categories);

    const yearStartDate = new Date(Date.UTC(year, 0, 1));
    const yearEndDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59));

    const vacations = await Vacation.findAll({
      where: {
        delegacia_id: delegaciaId,
        data_inicio: { [Op.lte]: yearEndDate },
        data_fim: { [Op.gte]: yearStartDate }
      },
      raw: true
    });

    if (vacations.length === 0) {
      return res.render('year_calendar', {
        calendarData: {},
        year,
        category: categories.join(' / '),
        delegaciaSelecionada: delegacia,
        delegacias,
        lockedToAdmin,
        ...filterState
      });
    }

    const userKeys = new Set(vacations.map((v) => `${v.matricula}::${v.ano_referencia}`));
    const userWhereClauses = Array.from(userKeys).map((key) => {
      const [matricula, ano_referencia] = key.split('::');
      return { matricula, ano_referencia: parseInt(ano_referencia, 10) };
    });

    const targetUsers = await User.findAll({
      attributes: ['matricula', 'nome', 'ano_referencia'],
      where: {
        delegacia_id: delegaciaId,
        [Op.or]: userWhereClauses,
        categoria: { [Op.in]: categories }
      },
      raw: true
    });

    const userMap = new Map(
      targetUsers.map((u) => [`${u.matricula}::${u.ano_referencia}`, u.nome])
    );

    const filteredVacations = vacations.filter((vac) => (
      userMap.has(`${vac.matricula}::${vac.ano_referencia}`)
    ));

    const calendarData = {};
    filteredVacations.forEach((vac) => {
      const userName = userMap.get(`${vac.matricula}::${vac.ano_referencia}`) || 'Desconhecido';
      const currentDate = new Date(vac.data_inicio);
      const endDate = new Date(vac.data_fim);

      while (currentDate <= endDate) {
        if (currentDate.getUTCFullYear() === year) {
          const dateKey = currentDate.toISOString().split('T')[0];
          if (!calendarData[dateKey]) {
            calendarData[dateKey] = [];
          }
          if (!calendarData[dateKey].includes(userName)) {
            calendarData[dateKey].push(userName);
          }
        }
        currentDate.setUTCDate(currentDate.getUTCDate() + 1);
      }
    });

    res.render('year_calendar', {
      calendarData,
      year,
      category: categories.join(' / '),
      delegaciaSelecionada: delegacia,
      delegacias,
      lockedToAdmin,
      ...filterState
    });
  } catch (error) {
    console.error('Erro ao carregar calendário anual:', error);
    res.status(500).send('Ocorreu um erro ao carregar o calendário.');
  }
}

async function showCalendarOptions(req, res) {
  try {
    const { delegacia, delegacias, lockedToAdmin } = await resolveDelegaciaForPublic(req);
    const activeCategories = getActiveCategories(delegacia);
    const calendarGroups = buildCalendarGroups(activeCategories);

    res.render('calendar_options', {
      delegaciaSelecionada: delegacia,
      delegacias,
      lockedToAdmin,
      activeCategories,
      calendarGroups
    });
  } catch (error) {
    console.error('Erro ao carregar opções de calendário:', error);
    res.status(500).send('Ocorreu um erro ao carregar as opções de calendário.');
  }
}

async function showChoques(req, res) {
  try {
    const delegaciaId = getDelegaciaId(req);
    const ano = req.query.year ? parseInt(req.query.year, 10) : new Date().getFullYear();
    const dados = await relatorio(ano, req.delegacia || delegaciaId);
    const anos = await User.findAll({
      attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('ano_referencia')), 'ano_referencia']],
      where: { delegacia_id: delegaciaId },
      order: [['ano_referencia', 'DESC']],
      raw: true
    });
    res.render('choques', {
      ...dados,
      anos: anos.map((item) => item.ano_referencia)
    });
  } catch (error) {
    console.error('Erro ao montar choques:', error);
    req.flash('error_msg', 'Não foi possível montar a tabela de choques.');
    res.redirect('/users/dashboard');
  }
}

module.exports = {
  showAdminVacationForm,
  adminMarkVacation,
  editVacationForm,
  updateVacation,
  showYearCalendar,
  showCalendarOptions,
  showChoques
};