// services/migrationService.js
const { User } = require('../models');
const classificationService = require('./classificationService');

/**
 * Migra os dados dos usuários de um ano de origem para um ano de destino
 * dentro da mesma delegacia.
 */
async function migrateData(sourceYear, targetYear, delegaciaId = 1) {
  const dId = Number(delegaciaId) || 1;

  const usersToMigrate = await User.findAll({
    where: { delegacia_id: dId, ano_referencia: sourceYear }
  });

  if (usersToMigrate.length === 0) {
    throw new Error(`Nenhum usuário encontrado para o ano de origem: ${sourceYear}`);
  }

  for (const user of usersToMigrate) {
    const newAquisitivoInicio = new Date(user.data_ingresso);
    newAquisitivoInicio.setFullYear(targetYear);

    const newAquisitivoFim = new Date(newAquisitivoInicio);
    newAquisitivoFim.setFullYear(newAquisitivoFim.getFullYear() + 1);
    newAquisitivoFim.setDate(newAquisitivoFim.getDate() - 1);

    const newUserDefaults = {
      ...user.toJSON(),
      id: undefined,
      delegacia_id: dId,
      ano_referencia: targetYear,
      periodo_aquisitivo_inicio: newAquisitivoInicio,
      periodo_aquisitivo_fim: newAquisitivoFim,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const existingUser = await User.findOne({
      where: {
        delegacia_id: dId,
        matricula: user.matricula,
        ano_referencia: targetYear
      }
    });

    if (existingUser) {
      await existingUser.update(newUserDefaults);
    } else {
      await User.create(newUserDefaults);
    }
  }

  await classificationService.updateUserClassification(dId);
  return usersToMigrate.length;
}

module.exports = { migrateData };