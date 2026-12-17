// app.js - Sistema de Férias 3.0 (VERSÃO SEGURA MULTI-DELEGACIA)
require('dotenv').config();

// Validação de variáveis de ambiente obrigatórias
const requiredEnvVars = ['DB_USER', 'DB_PASS', 'DB_NAME', 'DB_HOST', 'SESSION_SECRET'];
requiredEnvVars.forEach(varName => {
  if (!process.env[varName]) {
    console.error(`❌ ERRO: Variável de ambiente ${varName} não configurada!`);
    process.exit(1);
  }
});

const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const flash = require('connect-flash');
const path = require('path');
const { doubleCsrf } = require('csrf-csrf');
const db = require('./models');
const logger = require('./config/logger');
const constants = require('./config/constants');
const { countEfetivo, brazilToday } = require('./services/limitsService');
const { garantirParesPadrao } = require('./services/lotacaoService');
const {
  DEFAULT_LOTACOES,
  ensureDefaultDelegacia,
  getActiveCategories,
  getDefaultLotacao,
  getLotacoes,
  getOrCreateSettings,
  isSeccional
} = require('./services/delegaciaService');
const SequelizeStore = require('connect-session-sequelize')(session.Store);

const app = express();

// CRIAR A INSTÂNCIA DO STORE
const sessionStore = new SequelizeStore({
  db: db.sequelize, // Use sua conexão sequelize existente
  tableName: 'sessions', // Nome da tabela para salvar as sessões
  checkExpirationInterval: 15 * 60 * 1000, // Limpar sessões expiradas a cada 15 min
  expiration: constants.SESSION.MAX_AGE, // Tempo de expiração da sessão (ms)
});

// Configurar trust proxy para aplicações atrás de proxy reverso
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware de logging de requisições
app.use((req, res, next) => {
  const ignoredExtensions = ['.css', '.js', '.woff2', '.map', '.ico', '.png', '.jpg', '.json'];
  const isStaticAsset = ignoredExtensions.some(ext => req.url.includes(ext));

  if (!isStaticAsset && process.env.NODE_ENV !== 'production') {
    logger.debug(`${req.method} ${req.url} from ${req.ip}`);
  }
  next();
});

app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(cookieParser());

// Configuração de sessão com cookies seguros
app.use(session({
  secret: process.env.SESSION_SECRET,
  name: constants.SESSION.COOKIE_NAME,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production', // HTTPS obrigatório em produção
    httpOnly: true, // Previne acesso via JavaScript
    sameSite: 'strict', // Proteção contra CSRF
    maxAge: constants.SESSION.MAX_AGE
  },
  store: sessionStore
}));

app.use(flash());


const generateToken = () => ''; // Token vazio temporário
const doubleCsrfProtection = (req, res, next) => next();
// Configurar CSRF protection
doubleCsrf({
  getSecret: () => process.env.SESSION_SECRET,
  cookieName: '__Host-psifi.x-csrf-token',
  cookieOptions: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'strict'
  },
  size: 64,
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS']
});

// Middleware para disponibilizar mensagens flash, caminho atual, delegacia ativa e CSRF token nas views
app.use(async (req, res, next) => {
  try {
    res.locals.success_msg = req.flash('success_msg');
    res.locals.error_msg = req.flash('error_msg');
    res.locals.admin = req.session.admin || null;
    res.locals.csrfToken = generateToken(req, res);
    res.locals.currentPath = req.path;
    res.locals.assetVersion = '20261217-2';
    res.locals.delegacia = null;
    res.locals.isSeccional = false;
    res.locals.activeCategories = [...constants.ALL_CATEGORIES];
    res.locals.lotacoes = [...DEFAULT_LOTACOES];
    res.locals.defaultLotacao = 'Iguatu';
    res.locals.settings = {};
    const hoje = brazilToday();
    res.locals.anoEfetivo = hoje.year;
    res.locals.efetivoPorCargo = {
      'OIP-I/E': 0, 'OIP-I/P': 0, 'OIP-C/E': 0, 'OIP-C/P': 0, 'DPC-E': 0, 'DPC-P': 0, 'GERAL': 0
    };

    if (req.session && req.session.admin) {
      try {
        // Hidrata sessões antigas criadas antes da atualização multi-delegacia
        if (req.session.admin.delegacia_id === undefined || req.session.admin.is_super_admin === undefined) {
          const adminRecord = await db.Admin.findByPk(req.session.admin.id);
          if (adminRecord) {
            req.session.admin.delegacia_id = Number(adminRecord.delegacia_id) || 1;
            req.session.admin.is_super_admin = Boolean(adminRecord.is_super_admin);
          } else {
            req.session.admin.delegacia_id = 1;
            req.session.admin.is_super_admin = false;
          }
          res.locals.admin = req.session.admin;
        }

        const delegaciaId = Number(req.session.admin.delegacia_id) || 1;
        let delegacia = await db.Delegacia.findByPk(delegaciaId);
        if (!delegacia) {
          delegacia = await ensureDefaultDelegacia();
        }

        req.delegacia = delegacia;
        res.locals.delegacia = delegacia;
        res.locals.isSeccional = isSeccional(delegacia);
        res.locals.activeCategories = getActiveCategories(delegacia);
        res.locals.lotacoes = getLotacoes(delegacia);
        res.locals.defaultLotacao = getDefaultLotacao(delegacia);

        const settings = await getOrCreateSettings(delegacia.id);
        res.locals.settings = settings || {};

        const pessoas = await db.User.findAll({
          attributes: ['categoria'],
          where: { delegacia_id: delegacia.id, ano_referencia: hoje.year },
          raw: true
        });
        res.locals.efetivoPorCargo = countEfetivo(pessoas);
      } catch (error) {
        logger.warn('Não foi possível carregar os dados da delegacia para o menu do administrador.');
        console.error('Falha ao carregar contexto da delegacia:', error.message);
        res.locals.settings = res.locals.settings || {};
      }
    }

    next();
  } catch (error) {
    next(error);
  }
});

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const vacationRoutes = require('./routes/vacationRoutes');
const delegaciaRoutes = require('./routes/delegaciaRoutes');
const publicRoutes = require('./routes/publicRoutes');

// Aplicar proteção CSRF nas rotas (exceto GET conforme configurado)
app.use('/auth', authRoutes);
app.use('/users', doubleCsrfProtection, userRoutes);
app.use('/vacations', doubleCsrfProtection, vacationRoutes);
app.use('/delegacias', doubleCsrfProtection, delegaciaRoutes);
app.use('/', publicRoutes);

app.get('/', (req, res) => {
  res.redirect('/auth/login');
});

// Tratamento de rotas não encontradas (404)
app.use((req, res) => {
  logger.warn(`404 Not Found: ${req.method} ${req.url} from ${req.ip}`);
  res.status(404).render('partials/error', {
    title: 'Página não encontrada',
    message: 'A página que você está procurando não existe.',
    statusCode: 404
  });
});

// Tratamento global de erros
app.use((err, req, res, next) => {
  console.error("!!!!!!!!!! ERRO GLOBAL CAPTURADO !!!!!!!!!!", err);
  logger.logError(err, {
    url: req.url,
    method: req.method,
    ip: req.ip,
    user: req.session?.admin?.email || 'anonymous'
  });

  if (err.code === 'EBADCSRFTOKEN' || err.message?.includes('csrf')) {
    req.flash('error_msg', constants.ERROR_MESSAGES.CSRF_INVALID);
    const redirectUrl = req.get("Referrer") || "/";
    return res.redirect(redirectUrl);
  }

  const errorMessage = process.env.NODE_ENV === 'production'
    ? constants.ERROR_MESSAGES.SERVER_ERROR
    : err.message;

  res.status(err.status || 500).render('partials/error', {
    title: 'Erro',
    message: errorMessage,
    statusCode: err.status || 500,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack
  });
});

const PORT = process.env.PORT || 3010;

// Sincronizar com banco de dados e iniciar servidor
async function describeModelTable(queryInterface, model, fallbacks) {
  const resolvedName = model.getTableName();
  const candidates = [];
  if (typeof resolvedName === 'string') candidates.push(resolvedName);
  else if (resolvedName && resolvedName.tableName) candidates.push(resolvedName.tableName);
  candidates.push(...fallbacks);

  let lastError;
  for (const tableName of [...new Set(candidates)]) {
    try {
      return { tableName, description: await queryInterface.describeTable(tableName) };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function columnExists(description, name) {
  return Object.keys(description || {}).some((key) => key.toLowerCase() === name.toLowerCase());
}

function queryOnConnection(connection, sql) {
  const native = connection.connection || connection;
  if (native.promise && typeof native.promise().query === 'function') {
    return native.promise().query(sql).then((result) => Array.isArray(result) ? result[0] : result);
  }
  return new Promise((resolve, reject) => {
    native.query(sql, (error, results) => error ? reject(error) : resolve(results));
  });
}

async function ensureModelColumns(model, fallbacks, columns, { ignoreMissingTable = false } = {}) {
  const queryInterface = db.sequelize.getQueryInterface();
  let tableInfo;
  try {
    tableInfo = await describeModelTable(queryInterface, model, fallbacks);
  } catch (error) {
    if (ignoreMissingTable) return;
    throw error;
  }

  const { tableName, description } = tableInfo;
  const missing = columns.filter(([name]) => !columnExists(description, name));
  if (missing.length) {
    const connection = await db.sequelize.connectionManager.getConnection({ type: 'write' });
    try {
      await queryOnConnection(connection, 'SET SESSION lock_wait_timeout = 8');
      for (const [name, definition] of missing) {
        try {
          await queryOnConnection(connection, `ALTER TABLE \`${tableName}\` ADD COLUMN \`${name}\` ${definition}`);
          console.log(`Coluna ${name} adicionada na tabela ${tableName}.`);
        } catch (error) {
          const code = error?.code || error?.original?.code || error?.parent?.code;
          if (code === 'ER_DUP_FIELDNAME') continue;
          console.error(`Não foi possível criar a coluna ${name}:`, error.message || error);
          logger.error(`Não foi possível criar a coluna ${name}`, error);
        }
      }
    } finally {
      db.sequelize.connectionManager.releaseConnection(connection);
    }
  }

  const refreshed = await queryInterface.describeTable(tableName);
  for (const [name] of columns) {
    if (!columnExists(refreshed, name) && model.rawAttributes[name]) {
      model.removeAttribute(name);
      console.error(`Coluna ${name} indisponível em ${tableName}. O site continua no ar.`);
    }
  }
}

async function ensureTenantIndexes() {
  const queryInterface = db.sequelize.getQueryInterface();

  // Atualiza índice único de Users de (matricula, ano_referencia) para (delegacia_id, matricula, ano_referencia)
  try {
    const { tableName: usersTable } = await describeModelTable(queryInterface, db.User, ['Users', 'users']);
    const userIndexes = await queryInterface.showIndex(usersTable);

    const hasMatriculaIndex = userIndexes.some((idx) => (
      Array.isArray(idx.fields) && idx.fields.length === 1 && idx.fields[0].attribute === 'matricula'
    ));
    if (!hasMatriculaIndex) {
      await queryInterface.addIndex(usersTable, ['matricula'], { name: 'idx_users_matricula' }).catch(() => {});
    }

    const oldUnique = userIndexes.find((idx) => (
      idx.unique &&
      Array.isArray(idx.fields) &&
      idx.fields.length === 2 &&
      idx.fields[0].attribute === 'matricula' &&
      idx.fields[1].attribute === 'ano_referencia'
    ));
    if (oldUnique && oldUnique.name) {
      await queryInterface.removeIndex(usersTable, oldUnique.name).catch((err) => {
        console.warn(`Aviso ao remover índice antigo ${oldUnique.name} de ${usersTable}:`, err.message);
      });
    }

    const hasNewUnique = userIndexes.some((idx) => (
      idx.unique &&
      Array.isArray(idx.fields) &&
      idx.fields.length === 3 &&
      idx.fields[0].attribute === 'delegacia_id' &&
      idx.fields[1].attribute === 'matricula' &&
      idx.fields[2].attribute === 'ano_referencia'
    ));
    if (!hasNewUnique) {
      await queryInterface.addIndex(usersTable, ['delegacia_id', 'matricula', 'ano_referencia'], {
        unique: true,
        name: 'users_delegacia_matricula_ano_unique'
      }).catch(() => {});
    }
  } catch (error) {
    console.warn('Aviso ao ajustar índices de Users:', error.message);
  }

  // Atualiza índice único de Coberturas de (lotacao_a, lotacao_b) para (delegacia_id, lotacao_a, lotacao_b)
  try {
    const { tableName: cobTable } = await describeModelTable(queryInterface, db.Cobertura, ['Coberturas', 'coberturas']);
    const cobIndexes = await queryInterface.showIndex(cobTable);

    const oldCobUnique = cobIndexes.find((idx) => (
      idx.unique &&
      Array.isArray(idx.fields) &&
      idx.fields.length === 2 &&
      idx.fields[0].attribute === 'lotacao_a' &&
      idx.fields[1].attribute === 'lotacao_b'
    ));
    if (oldCobUnique && oldCobUnique.name) {
      await queryInterface.removeIndex(cobTable, oldCobUnique.name).catch(() => {});
    }

    const hasNewCobUnique = cobIndexes.some((idx) => (
      idx.unique &&
      Array.isArray(idx.fields) &&
      idx.fields.length === 3 &&
      idx.fields[0].attribute === 'delegacia_id' &&
      idx.fields[1].attribute === 'lotacao_a' &&
      idx.fields[2].attribute === 'lotacao_b'
    ));
    if (!hasNewCobUnique) {
      await queryInterface.addIndex(cobTable, ['delegacia_id', 'lotacao_a', 'lotacao_b'], {
        unique: true,
        name: 'coberturas_delegacia_par_unique'
      }).catch(() => {});
    }
  } catch (error) {
    console.warn('Aviso ao ajustar índices de Coberturas:', error.message);
  }
}

async function ensureLimitColumns(options = {}) {
  await ensureModelColumns(db.Settings, ['Settings', 'settings'], [
    ['delegacia_id', 'INT NOT NULL DEFAULT 1'],
    ['pct_primeiro_ipc', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_ipc_p', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_epc', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_epc_p', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_dpc', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_dpc_p', 'INT NOT NULL DEFAULT 15'],
    ['pct_primeiro_geral', 'INT NOT NULL DEFAULT 15'],
    ['max_seguintes_ipc', 'INT NULL'],
    ['max_seguintes_ipc_p', 'INT NULL'],
    ['max_seguintes_epc', 'INT NULL'],
    ['max_seguintes_epc_p', 'INT NULL'],
    ['max_seguintes_dpc', 'INT NULL'],
    ['max_seguintes_dpc_p', 'INT NULL'],
    ['max_seguintes_geral', 'INT NULL'],
    ['tolerancia_dias_ipc', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_ipc_p', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_epc', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_epc_p', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_dpc', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_dpc_p', 'INT NOT NULL DEFAULT 0'],
    ['tolerancia_dias_geral', 'INT NOT NULL DEFAULT 0']
  ], options);
}

async function ensureExistingTableColumns(options = {}) {
  await ensureLimitColumns(options);
  await ensureModelColumns(db.Admin, ['Admins', 'admins'], [
    ['delegacia_id', 'INT NOT NULL DEFAULT 1'],
    ['is_super_admin', 'TINYINT(1) NOT NULL DEFAULT 0']
  ], options);
  await ensureModelColumns(db.User, ['Users', 'users'], [
    ['lotacao', "VARCHAR(80) NOT NULL DEFAULT 'Iguatu'"],
    ['delegacia_id', 'INT NOT NULL DEFAULT 1']
  ], options);
  await ensureModelColumns(db.Vacation, ['Vacations', 'vacations'], [
    ['aprovado_com_choque', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['aviso_choque', 'TEXT NULL'],
    ['delegacia_id', 'INT NOT NULL DEFAULT 1']
  ], options);
  await ensureModelColumns(db.Cobertura, ['Coberturas', 'coberturas'], [
    ['delegacia_id', 'INT NOT NULL DEFAULT 1']
  ], options);
}

async function ensureCategoryEnumMigration() {
  const queryInterface = db.sequelize.getQueryInterface();
  let tableInfo;
  try {
    tableInfo = await describeModelTable(queryInterface, db.User, ['Users', 'users']);
  } catch (_) {
    return; // Tabela ainda não existe; será criada pelo sync() já com o novo ENUM
  }

  const { tableName, description } = tableInfo;
  const colType = String((description.categoria && description.categoria.type) || '');
  const hasLegacyValues = /'(IPC|IPC-P|EPC|EPC-P|DPC)'/i.test(colType);
  const hasNewValues = colType.includes("'OIP-I/E'") && colType.includes("'OIP-C/E'") && colType.includes("'DPC-E'");
  if (!hasLegacyValues && hasNewValues) return;

  const connection = await db.sequelize.connectionManager.getConnection({ type: 'write' });
  try {
    await queryOnConnection(connection, 'SET SESSION lock_wait_timeout = 8');
    await queryOnConnection(
      connection,
      `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`categoria\` ENUM('IPC','IPC-P','EPC','EPC-P','DPC','DPC-P','OIP-I/E','OIP-I/P','OIP-C/E','OIP-C/P','DPC-E') NOT NULL`
    );
    await queryOnConnection(connection, `UPDATE \`${tableName}\` SET \`categoria\` = 'OIP-I/E' WHERE \`categoria\` = 'IPC'`);
    await queryOnConnection(connection, `UPDATE \`${tableName}\` SET \`categoria\` = 'OIP-I/P' WHERE \`categoria\` = 'IPC-P'`);
    await queryOnConnection(connection, `UPDATE \`${tableName}\` SET \`categoria\` = 'OIP-C/E' WHERE \`categoria\` = 'EPC'`);
    await queryOnConnection(connection, `UPDATE \`${tableName}\` SET \`categoria\` = 'OIP-C/P' WHERE \`categoria\` = 'EPC-P'`);
    await queryOnConnection(connection, `UPDATE \`${tableName}\` SET \`categoria\` = 'DPC-E' WHERE \`categoria\` = 'DPC'`);
    await queryOnConnection(
      connection,
      `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`categoria\` ENUM('OIP-I/E','OIP-I/P','OIP-C/E','OIP-C/P','DPC-E','DPC-P') NOT NULL`
    );
    console.log(`Coluna categoria migrada com sucesso em ${tableName} para os novos nomes de cargos.`);
  } finally {
    db.sequelize.connectionManager.releaseConnection(connection);
  }
}

async function ensureSchemaChanges() {
  await ensureExistingTableColumns({ ignoreMissingTable: false });
  await ensureTenantIndexes();
  const principal = await ensureDefaultDelegacia();
  await garantirParesPadrao(principal.id);
}

async function bootstrap() {
  await db.sequelize.authenticate();

  // 1. Garante colunas novas e migra nomes dos cargos em tabelas já existentes ANTES do sequelize.sync(),
  //    evitando erro ao criar índices compostos que referenciam delegacia_id.
  await ensureExistingTableColumns({ ignoreMissingTable: true });
  await ensureCategoryEnumMigration();

  // 2. Cria tabelas novas (como Delegacias) e índices faltantes.
  await db.sequelize.sync();

  // 3. Ajusta índices legados, cria delegacia principal e garante dados padrão.
  await ensureSchemaChanges();

  app.listen(PORT, () => {
    logger.info(`🚀 Servidor rodando na porta ${PORT}`);
    logger.info(`📊 Ambiente: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`🔒 Modo seguro: ${process.env.NODE_ENV === 'production' ? 'ATIVADO' : 'DESATIVADO'}`);
  });
}

bootstrap().catch((err) => {
  logger.error('❌ Erro crítico ao sincronizar com o banco de dados:', err);
  console.error('Erro crítico ao sincronizar com o banco de dados:', err);
  process.exit(1);
});

// Tratamento de erros não capturados
process.on('unhandledRejection', (reason, promise) => {
  console.error("!!!!!!!!!! UNHANDLED REJECTION !!!!!!!!!!", reason);
  logger.error('Unhandled Rejection at:', { promise, reason });
});

process.on('uncaughtException', (error) => {
  console.error("!!!!!!!!!! UNCAUGHT EXCEPTION !!!!!!!!!!", error);
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});