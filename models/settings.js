// models/Settings.js

module.exports = (sequelize, DataTypes) => {
  /**
   * Define o model 'Settings', que armazena as configurações globais do sistema,
   * principalmente os limites de vagas para marcação de férias por categoria.
   */
  const Settings = sequelize.define('Settings', {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    delegacia_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1
    },
    // Limites individuais por categoria (legado mantido por compatibilidade)
    max_ipc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria IPC de férias simultaneamente.'
    },
    max_epc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria EPC de férias simultaneamente.'
    },
    max_dpc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria DPC de férias simultaneamente.'
    },
    // Limites individuais para categorias "-P" (legado mantido por compatibilidade)
    max_ipc_p: {
      type: DataTypes.INTEGER,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria IPC-P de férias simultaneamente.'
    },
    max_epc_p: {
      type: DataTypes.INTEGER,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria EPC-P de férias simultaneamente.'
    },
    max_dpc_p: {
      type: DataTypes.INTEGER,
      defaultValue: 2,
      comment: 'Limite máximo de servidores da categoria DPC-P de férias simultaneamente.'
    },
    // Limites totais por grupo de categorias (legado mantido por compatibilidade)
    max_ipc_t: {
      type: DataTypes.INTEGER,
      defaultValue: 3,
      comment: 'Limite máximo total de servidores do grupo IPC (IPC + IPC-P) de férias simultaneamente.'
    },
    max_epc_t: {
      type: DataTypes.INTEGER,
      defaultValue: 3,
      comment: 'Limite máximo total de servidores do grupo EPC (EPC + EPC-P) de férias simultaneamente.'
    },
    max_dpc_t: {
      type: DataTypes.INTEGER,
      defaultValue: 3,
      comment: 'Limite máximo total de servidores do grupo DPC (DPC + DPC-P) de férias simultaneamente.'
    },
    // Percentual de inícios do 1º período / período único (6 cargos + geral)
    pct_primeiro_ipc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de OIP-I/E que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_ipc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de OIP-I/P que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_epc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de OIP-C/E que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_epc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de OIP-C/P que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_dpc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de DPC-E que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_dpc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo de DPC-P que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    pct_primeiro_geral: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
      comment: 'Percentual do efetivo geral da delegacia que pode iniciar o 1º período ou período único no mesmo mês.'
    },
    // Máximo simultâneo de 2º e 3º períodos (6 cargos + geral)
    max_seguintes_ipc: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de OIP-I/E em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_ipc_p: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de OIP-I/P em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_epc: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de OIP-C/E em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_epc_p: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de OIP-C/P em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_dpc: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de DPC-E em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_dpc_p: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo de servidores de DPC-P em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo.'
    },
    max_seguintes_geral: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Máximo geral de servidores da delegacia em 2º ou 3º período ao mesmo tempo. Nulo usa 20% do efetivo geral.'
    },
    // Tolerância de choque em dias úteis (6 cargos + geral)
    tolerancia_dias_ipc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo OIP-I/E.'
    },
    tolerancia_dias_ipc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo OIP-I/P.'
    },
    tolerancia_dias_epc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo OIP-C/E.'
    },
    tolerancia_dias_epc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo OIP-C/P.'
    },
    tolerancia_dias_dpc: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo DPC-E.'
    },
    tolerancia_dias_dpc_p: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados entre férias de servidores do cargo DPC-P.'
    },
    tolerancia_dias_geral: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Dias úteis de choque ignorados no limite geral da delegacia.'
    }
  });

  Settings.associate = function (models) {
    if (models.Delegacia) {
      Settings.belongsTo(models.Delegacia, { foreignKey: 'delegacia_id' });
    }
  };

  return Settings;
};