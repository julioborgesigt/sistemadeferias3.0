// controllers/delegaciaController.js
const delegaciaService = require('../services/delegaciaService');

async function showDelegacias(req, res) {
  try {
    const delegacias = await delegaciaService.listDelegacias();
    res.render('delegacias', {
      delegacias,
      old: {}
    });
  } catch (error) {
    console.error('Erro ao carregar delegacias:', error);
    req.flash('error_msg', 'Não foi possível carregar a lista de delegacias.');
    res.redirect('/users/dashboard');
  }
}

async function createDelegacia(req, res) {
  try {
    const { delegacia, admin } = await delegaciaService.createDelegacia(req.body);
    req.flash(
      'success_msg',
      `Delegacia "${delegacia.nome}" criada com sucesso! Acesso do administrador: ${admin.email}`
    );
    return res.redirect('/delegacias');
  } catch (error) {
    console.error('Erro ao criar delegacia:', error);
    req.flash('error_msg', error.message || 'Não foi possível criar a delegacia.');
    const delegacias = await delegaciaService.listDelegacias().catch(() => []);
    return res.status(400).render('delegacias', {
      delegacias,
      old: req.body,
      error_msg: req.flash('error_msg')
    });
  }
}

module.exports = {
  showDelegacias,
  createDelegacia
};
