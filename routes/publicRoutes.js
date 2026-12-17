// routes/publicRoutes.js
const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { resolveDelegaciaForPublic } = require('../services/delegaciaService');

// Rota para a página inicial pública
router.get('/user', async (req, res, next) => {
  try {
    const { delegacia, delegacias, lockedToAdmin } = await resolveDelegaciaForPublic(req);
    res.render('userLogin', {
      delegaciaSelecionada: delegacia,
      delegacias,
      lockedToAdmin
    });
  } catch (error) {
    next(error);
  }
});

// Rota pública para exibir a página de classificação
router.get('/classification', userController.showClassification);

module.exports = router;