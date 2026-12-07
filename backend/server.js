require('dotenv').config();

if (process.env.NODE_ENV === 'production') {
  const secret = process.env.JWT_SECRET || '';
  if (!process.env.DATABASE_URL || secret.length < 32) {
    console.error('Configuration invalide : DATABASE_URL manquant ou JWT_SECRET trop court (32 caractères minimum).');
    process.exit(1);
  }
}

const app = require('./src/app');

const PORT = process.env.PORT || 3000;
const HOTE = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOTE, () => {
  console.log(`API démarrée sur ${HOTE}:${PORT}`);
});