module.exports = (err, req, res, next) => {
  if (err.name === 'MulterError') {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image trop volumineuse (2 Mo maximum).'
        : 'Envoi de fichier invalide.';
    return res.status(400).json({ message });
  }
  if (err.status) {
    return res.status(err.status).json({ message: err.message });
  }
  console.error(err);
  res.status(500).json({ message: 'Erreur interne du serveur.' });
};