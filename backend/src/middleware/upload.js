const multer = require('multer');
const path = require('path');
const fs = require('fs');

const DOSSIER_PHOTOS = path.join(__dirname, '..', '..', 'uploads', 'photos');
fs.mkdirSync(DOSSIER_PHOTOS, { recursive: true });

const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const uploadPhoto = multer({
  storage: multer.diskStorage({
    destination: DOSSIER_PHOTOS,
    filename: (req, file, cb) => cb(null, `u${req.user.id}-${Date.now()}${EXTENSIONS[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!EXTENSIONS[file.mimetype]) {
      return cb(
        Object.assign(new Error('Format non supporté : utilisez une image JPEG, PNG ou WebP.'), {
          status: 400,
        })
      );
    }
    cb(null, true);
  },
});

module.exports = { uploadPhoto, DOSSIER_PHOTOS };