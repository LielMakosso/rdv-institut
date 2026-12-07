require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('../src/config/db');

async function main() {
  const [, , nom, telephone, motDePasse] = process.argv;

  if (!nom || !telephone || !motDePasse) {
    console.error('Usage : node scripts/creer-admin.js "Nom Prénom" "+221700000000" "MotDePasse"');
    process.exit(1);
  }
  if (motDePasse.length < 10) {
    console.error('Le mot de passe de l’administrateur doit contenir au moins 10 caractères.');
    process.exit(1);
  }

  const tel = telephone.replace(/[\s.\-()]/g, '');
  const hash = await bcrypt.hash(motDePasse, 10);

  const { rows } = await pool.query(
    `INSERT INTO utilisateurs (nom_complet, telephone, mot_de_passe_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (telephone) DO UPDATE
       SET role = 'admin', nom_complet = EXCLUDED.nom_complet, mot_de_passe_hash = EXCLUDED.mot_de_passe_hash
     RETURNING id`,
    [nom.trim(), tel, hash]
  );
  console.log(`Compte administrateur prêt (id ${rows[0].id}, numéro ${tel}).`);
  await pool.end();
}

main().catch((err) => {
  console.error('Échec :', err.message);
  process.exit(1);
});