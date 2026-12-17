// models/Delegacia.js

module.exports = (sequelize, DataTypes) => {
  const Delegacia = sequelize.define('Delegacia', {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    nome: {
      type: DataTypes.STRING(120),
      allowNull: false
    },
    slug: {
      type: DataTypes.STRING(140),
      allowNull: false,
      unique: true
    },
    tipo: {
      type: DataTypes.ENUM('seccional', 'municipal'),
      allowNull: false,
      defaultValue: 'seccional'
    },
    possui_plantao: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    lotacoes_json: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    principal: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    }
  }, {
    tableName: 'Delegacias',
    timestamps: true
  });

  Delegacia.associate = function (models) {
    Delegacia.hasMany(models.Admin, { foreignKey: 'delegacia_id' });
    Delegacia.hasMany(models.User, { foreignKey: 'delegacia_id' });
    Delegacia.hasMany(models.Vacation, { foreignKey: 'delegacia_id' });
    Delegacia.hasOne(models.Settings, { foreignKey: 'delegacia_id' });
    Delegacia.hasMany(models.Cobertura, { foreignKey: 'delegacia_id' });
  };

  return Delegacia;
};
