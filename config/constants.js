// config/constants.js
// Arquivo de constantes para evitar magic numbers e strings no código

module.exports = {
  // Configurações de férias
  VACATION_DAYS: {
    FULL_PERIOD: 30,
    MIN_SPLIT_PERIOD: 10,
    MAX_SPLIT_PERIODS: 3
  },

  // Configurações de sessão
  SESSION: {
    MAX_AGE: 24 * 60 * 60 * 1000, // 24 horas em milissegundos
    COOKIE_NAME: 'connect.sid'
  },

  // Configurações de segurança
  SECURITY: {
    BCRYPT_SALT_ROUNDS: 10,
    LOGIN_RATE_LIMIT_WINDOW: 15 * 60 * 1000, // 15 minutos
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: 5,
    PASSWORD_MIN_LENGTH: 8
  },

  // Configurações de logging
  LOGGING: {
    LEVELS: {
      ERROR: 'error',
      WARN: 'warn',
      INFO: 'info',
      DEBUG: 'debug'
    },
    FILE_MAX_SIZE: 5 * 1024 * 1024, // 5MB
    FILE_MAX_FILES: 5
  },

  // Categorias de usuários
  USER_CATEGORIES: {
    OIP_I_E: 'OIP-I/E',
    OIP_I_P: 'OIP-I/P',
    OIP_C_E: 'OIP-C/E',
    OIP_C_P: 'OIP-C/P',
    DPC_E: 'DPC-E',
    DPC_P: 'DPC-P'
  },

  LEGACY_CATEGORY_MAP: {
    'IPC': 'OIP-I/E',
    'IPC-P': 'OIP-I/P',
    'EPC': 'OIP-C/E',
    'EPC-P': 'OIP-C/P',
    'DPC': 'DPC-E',
    'DPC-P': 'DPC-P'
  },

  BASE_CATEGORIES: ['OIP-I/E', 'OIP-C/E', 'DPC-E'],
  ALL_CATEGORIES: ['OIP-I/E', 'OIP-I/P', 'OIP-C/E', 'OIP-C/P', 'DPC-E', 'DPC-P'],

  DELEGACIA_TIPOS: {
    SECCIONAL: 'seccional',
    MUNICIPAL: 'municipal'
  },

  // Mensagens de erro padrão
  ERROR_MESSAGES: {
    UNAUTHORIZED: 'Acesso não autorizado. Por favor, faça login.',
    INVALID_CREDENTIALS: 'Email ou senha inválidos.',
    SESSION_EXPIRED: 'Sua sessão expirou. Por favor, faça login novamente.',
    RATE_LIMIT_EXCEEDED: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
    CSRF_INVALID: 'Token de segurança inválido. Por favor, recarregue a página.',
    SERVER_ERROR: 'Ocorreu um erro interno no servidor.'
  }
};
