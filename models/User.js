// models/User.js (VERSÃO FINAL SEM HOOKS)

module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define('User', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    matricula: { type: DataTypes.STRING, allowNull: false },
    nome: { type: DataTypes.STRING, allowNull: false },
    ano_referencia: { type: DataTypes.INTEGER, allowNull: false },
    gestante: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    qtd_filhos: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    estudante: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    doisvinculos: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    data_ingresso: { type: DataTypes.DATE, allowNull: false },
    data_ingresso_dias: { type: DataTypes.INTEGER, allowNull: false },
    possui_conjuge: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    data_nascimento: { type: DataTypes.DATE, allowNull: false },
    data_nascimento_dias: { type: DataTypes.INTEGER, allowNull: false },
    periodo_aquisitivo_inicio: { type: DataTypes.DATE, allowNull: false },
    periodo_aquisitivo_fim: { type: DataTypes.DATE, allowNull: false },
    classificacao: { type: DataTypes.INTEGER, allowNull: true },
    categoria: { type: DataTypes.ENUM('OIP-I/E', 'OIP-I/P', 'OIP-C/E', 'OIP-C/P', 'DPC-E', 'DPC-P'), allowNull: false },
    lotacao: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'Iguatu' },
    delegacia_id: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 }
  }, {
    // O bloco 'hooks' foi completamente removido
    indexes: [
      { unique: true, name: 'users_delegacia_matricula_ano_unique', fields: ['delegacia_id', 'matricula', 'ano_referencia'] },
      { name: 'idx_users_matricula', fields: ['matricula'] }
    ]
  });

  User.associate = function(models) {
    User.hasMany(models.Vacation, { foreignKey: 'matricula', sourceKey: 'matricula', constraints: false });
    if (models.Delegacia) {
      User.belongsTo(models.Delegacia, { foreignKey: 'delegacia_id' });
    }
  };
  
  return User;
};