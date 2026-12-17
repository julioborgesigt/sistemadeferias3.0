// services/classificationService.js
const { User } = require('../models');
const db = require('../models');
const constants = require('../config/constants');

/**
 * Atualiza a classificação dos usuários no banco de dados.
 * A classificação é calculada separadamente para cada delegacia,
 * cada cargo individual (OIP-I/E, OIP-I/P, OIP-C/E, OIP-C/P, DPC-E, DPC-P)
 * e cada ano de referência, com base nas regras de prioridade.
 */
async function updateUserClassification(delegaciaId = null) {
  try {
    const delegaciaIds = [];
    if (delegaciaId !== null && delegaciaId !== undefined) {
      delegaciaIds.push(Number(delegaciaId));
    } else {
      const distinctDelegacias = await User.findAll({
        attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('delegacia_id')), 'delegacia_id']],
        raw: true
      });
      distinctDelegacias.forEach((row) => delegaciaIds.push(Number(row.delegacia_id)));
    }

    for (const dId of delegaciaIds) {
      for (const categoria of constants.ALL_CATEGORIES) {
        const distinctYears = await User.findAll({
          attributes: [[db.sequelize.fn('DISTINCT', db.sequelize.col('ano_referencia')), 'ano_referencia']],
          where: { delegacia_id: dId, categoria },
          raw: true
        });

        for (const { ano_referencia } of distinctYears) {
          const users = await User.findAll({
            where: {
              delegacia_id: dId,
              categoria,
              ano_referencia
            }
          });

          users.sort((a, b) => {
            if (a.gestante !== b.gestante) return b.gestante - a.gestante; // 1. Gestantes primeiro
            if (a.qtd_filhos !== b.qtd_filhos) return b.qtd_filhos - a.qtd_filhos; // 2. Mais filhos primeiro
            if (a.estudante !== b.estudante) return b.estudante - a.estudante; // 3. Estudantes primeiro
            if (a.doisvinculos !== b.doisvinculos) return b.doisvinculos - a.doisvinculos; // 4. Dois vínculos primeiro
            if (a.data_ingresso_dias !== b.data_ingresso_dias) return b.data_ingresso_dias - a.data_ingresso_dias; // 5. Mais antigo
            if (a.possui_conjuge !== b.possui_conjuge) return b.possui_conjuge - a.possui_conjuge; // 6. Cônjuge servidor
            return b.data_nascimento_dias - a.data_nascimento_dias; // 7. Mais velho
          });

          for (let i = 0; i < users.length; i++) {
            await users[i].update({ classificacao: i + 1 });
          }
        }
      }
    }
  } catch (error) {
    console.error('Erro ao atualizar a classificação dos usuários:', error);
    throw new Error('Falha ao atualizar a classificação.');
  }
}

module.exports = { updateUserClassification };