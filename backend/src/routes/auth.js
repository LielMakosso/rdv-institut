const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const ctrl = require('../controllers/authController');
const auth = require('../middleware/auth');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg });
  }
  next();
};

router.post(
  '/register',
  [
    body('fullName').trim().isLength({ min: 2 }).withMessage('Nom et prénom requis.'),
    body('phone').trim().matches(/^\+?[0-9\s.\-()]{8,15}$/).withMessage('Numéro invalide.'),
    body('password').isLength({ min: 8 }).withMessage('Mot de passe : 8 caractères minimum.'),
  ],
  validate,
  ctrl.register
);

router.post(
  '/login',
  [
    body('phone').notEmpty().withMessage('Numéro requis.'),
    body('password').notEmpty().withMessage('Mot de passe requis.'),
  ],
  validate,
  ctrl.login
);

router.get('/me', auth, ctrl.me);

module.exports = router;