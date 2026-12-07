const router = require('express').Router();
const { body, query, param, validationResult } = require('express-validator');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const ctrl = require('../controllers/rendezVousController');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0].msg });
  }
  next();
};

const dateIso = { format: 'YYYY-MM-DD', strictMode: true };

const regleRdv = [
  body('date').isDate(dateIso).withMessage('Date invalide (AAAA-MM-JJ).'),
  body('heure').matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Heure invalide (HH:MM).'),
  body('services').isArray({ min: 1 }).withMessage('Choisissez au moins un service.'),
  body('services.*').isInt({ min: 1 }).withMessage('Service invalide.').toInt(),
  body('nomClient').trim().isLength({ min: 2, max: 100 }).withMessage('Nom et prénom requis.'),
  body('telephone').trim().matches(/^\+?[0-9\s.\-()]{8,15}$/).withMessage('Numéro invalide.'),
];
const regleId = param('id').isInt({ min: 1 }).withMessage('Identifiant invalide.');

router.use(auth);

router.get('/creneaux', ctrl.creneaux);
router.get('/dates-disponibles', ctrl.datesDisponibles);
router.get('/calendrier', ctrl.calendrier);
router.post('/verifier', ctrl.verifier);

router.get('/mes', ctrl.mes);
router.get(
  '/admin/liste',
  isAdmin,
  query('date').optional().isDate(dateIso).withMessage('Date invalide (AAAA-MM-JJ).'),
  validate,
  ctrl.adminListe
);

router.post('/', regleRdv, validate, ctrl.creer);
router.get('/:id', regleId, validate, ctrl.detail);
router.put('/:id', regleId, regleRdv, validate, ctrl.modifier);
router.patch('/:id/annuler', regleId, validate, ctrl.annuler);

module.exports = router;