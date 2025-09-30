import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { verifyJwt } from '../utils/jwt.js';
import pool from '../db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  const payload = verifyJwt(token);
  if (!payload) return res.status(401).json({ message: 'Unauthorized' });
  req.userId = Number(payload.sub);
  next();
}

// Ensure uploads go to backend/uploads (same as static path in server.js)
const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname) || '.png';
    const name = `avatar_${req.userId}_${Date.now()}${ext}`;
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.mimetype);
    if (!ok) return cb(new Error('Only images are allowed'));
    cb(null, true);
  }
});

router.post('/avatar', requireAuth, upload.single('avatar'), async (req, res) => {
  const filename = req.file.filename;
  const publicUrl = `/uploads/${filename}`;
  await pool.query('UPDATE users SET image_url = ? WHERE id = ?', [publicUrl, req.userId]);
  res.json({ image_url: publicUrl });
});

export default router;
