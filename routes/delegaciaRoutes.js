// routes/delegaciaRoutes.js
const express = require('express');
const router = express.Router();
const delegaciaController = require('../controllers/delegaciaController');
const { ensureAuthenticated, ensureSuperAdmin } = require('../middlewares/auth');

router.use(ensureAuthenticated);
router.use(ensureSuperAdmin);

router.get('/', delegaciaController.showDelegacias);
router.post('/', delegaciaController.createDelegacia);

module.exports = router;
