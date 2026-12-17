module.exports = (sequelize, DataTypes) => {
  const Cobertura = sequelize.define('Cobertura', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    delegacia_id: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    lotacao_a: { type: DataTypes.STRING(80), allowNull: false },
    lotacao_b: { type: DataTypes.STRING(80), allowNull: false }
  }, {
    indexes: [{ unique: true, name: 'coberturas_delegacia_par_unique', fields: ['delegacia_id', 'lotacao_a', 'lotacao_b'] }]
  });

  Cobertura.associate = function (models) {
    if (models.Delegacia) {
      Cobertura.belongsTo(models.Delegacia, { foreignKey: 'delegacia_id' });
    }
  };

  return Cobertura;
};
