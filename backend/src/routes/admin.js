const router = require('express').Router();
const { body, query, param, validationResult } = require('express-validator');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const ctrl = require('../controllers/adminController');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
  next();
};

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateIso = { format: 'YYYY-MM-DD', strictMode: true };
const regleId = param('id').isInt({ min: 1 }).withMessage('Identifiant invalide.');
const regleDateUrl = param('date').isDate(dateIso).withMessage('Date invalide (AAAA-MM-JJ).');
const reglesPeriode = [
  query('depuis').optional().isDate(dateIso).withMessage('Date « depuis » invalide.'),
  query('jusqua').optional().isDate(dateIso).withMessage('Date « jusqua » invalide.'),
];
const reglesService = [
  body('nom').trim().isLength({ min: 2, max: 60 }).withMessage('Nom du service : 2 à 60 caractères.'),
  body('dureeMin').isInt({ min: 5, max: 480 }).withMessage('Durée : entre 5 et 480 minutes.').toInt(),
];

const messagePrix = 'Prix : un nombre entier en FCFA (0 à 10 000 000).';
const reglePrix = body('prix').isInt({ min: 0, max: 10000000 }).withMessage(messagePrix).toInt();
const reglePrixFacultatif = body('prix')
  .optional({ nullable: true })
  .isInt({ min: 0, max: 10000000 })
  .withMessage(messagePrix)
  .toInt();

router.use(auth, isAdmin);

/* Agenda */
router.get(
  '/agenda',
  query('date').optional().isDate(dateIso).withMessage('Date invalide (AAAA-MM-JJ).'),
  validate,
  ctrl.agenda
);

/* Paramètres */
router.get('/parametres', ctrl.voirParametres);
router.put(
  '/parametres',
  [
    body('heureOuverture').matches(HEURE).withMessage("Heure d'ouverture invalide (HH:MM)."),
    body('heureFermeture').matches(HEURE).withMessage('Heure de fermeture invalide (HH:MM).'),
    body('pasCreneauMin').isInt({ min: 5, max: 120 }).withMessage('Pas des créneaux : entre 5 et 120 minutes.').toInt(),
    body('margeMin').isInt({ min: 0, max: 120 }).withMessage('Marge : entre 0 et 120 minutes.').toInt(),
    body('quotaDefaut').isInt({ min: 1, max: 100 }).withMessage('Quota : entre 1 et 100.').toInt(),
    body('joursOuvres').isArray({ min: 1, max: 7 }).withMessage('Choisissez au moins un jour ouvré.'),
    body('joursOuvres.*').isInt({ min: 1, max: 7 }).withMessage('Jour invalide (1 = lundi ... 7 = dimanche).').toInt(),
    body('emailAdmin').optional({ checkFalsy: true }).isEmail().withMessage('Adresse e-mail invalide.'),
  ],
  validate,
  ctrl.modifierParametres
);

/* Jours fermés / quota spécifique */
router.get('/jours', reglesPeriode, validate, ctrl.listerJours);
router.put(
  '/jours/:date',
  [
    regleDateUrl,
    body('ferme').optional().isBoolean().withMessage('« ferme » doit être vrai ou faux.').toBoolean(),
    body('quota').optional({ nullable: true }).isInt({ min: 1, max: 100 }).withMessage('Quota : entre 1 et 100.').toInt(),
    body('forcer').optional().isBoolean().toBoolean(),
  ],
  validate,
  ctrl.definirJour
);
router.delete('/jours/:date', regleDateUrl, validate, ctrl.supprimerJour);

/* Plages bloquées */
router.get('/plages', reglesPeriode, validate, ctrl.listerPlages);
router.post(
  '/plages',
  [
    body('date').isDate(dateIso).withMessage('Date invalide (AAAA-MM-JJ).'),
    body('heureDebut').matches(HEURE).withMessage('Heure de début invalide (HH:MM).'),
    body('heureFin').matches(HEURE).withMessage('Heure de fin invalide (HH:MM).'),
    body('forcer').optional().isBoolean().toBoolean(),
  ],
  validate,
  ctrl.creerPlage
);
router.delete('/plages/:id', regleId, validate, ctrl.supprimerPlage);

/* Services */
router.get('/services', ctrl.listerServices);
router.post('/services', [...reglesService, reglePrix], validate, ctrl.creerService);
router.put(
  '/services/:id',
  [
    regleId,
    ...reglesService,
    reglePrixFacultatif,
    body('actif').isBoolean().withMessage('« actif » doit être vrai ou faux.').toBoolean(),
  ],
  validate,
  ctrl.modifierService
);

/* Rendez-vous */
router.patch('/rendez-vous/:id/terminer', regleId, validate, ctrl.terminerRendezVous);

module.exports = router;