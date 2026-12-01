const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const auth = require('../middleware/auth');
const { uploadPhoto } = require('../middleware/upload');
const ctrl = require('../controllers/profilController');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
  next();
};

router.use(auth);

router.get('/', ctrl.voir);
router.put(
  '/',
  [
    body('fullName').trim().isLength({ min: 2, max: 100 }).withMessage('Nom et prénom requis.'),
    body('phone').trim().matches(/^\+?[0-9\s.\-()]{8,15}$/).withMessage('Numéro invalide.'),
  ],
  validate,
  ctrl.modifier
);
router.put(
  '/mot-de-passe',
  [
    body('ancienMotDePasse').notEmpty().withMessage('Ancien mot de passe requis.'),
    body('nouveauMotDePasse').isLength({ min: 8 }).withMessage('Mot de passe : 8 caractères minimum.'),
  ],
  validate,
  ctrl.changerMotDePasse
);
router.post('/photo', uploadPhoto.single('photo'), ctrl.changerPhoto);
router.delete('/photo', ctrl.supprimerPhoto);

module.exports = router;