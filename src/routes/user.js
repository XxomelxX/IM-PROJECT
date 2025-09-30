import express from 'express';
import bcrypt from 'bcryptjs';
import { body, validationResult } from 'express-validator';
import pool from '../db.js';
import { verifyJwt } from '../utils/jwt.js';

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

router.get('/me', requireAuth, async (req, res) => {
	const [rows] = await pool.query(
		'SELECT id, email, name, image_url, onboarding_complete, created_at, updated_at FROM users WHERE id = ?',
		[req.userId]
	);
	if (rows.length === 0) return res.status(404).json({ message: 'Not found' });
	res.json(rows[0]);
});

router.put(
	'/me',
	requireAuth,
	[body('name').optional().isString(), body('image_url').optional().isString()],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { name, image_url } = req.body;
		await pool.query('UPDATE users SET name = COALESCE(?, name), image_url = COALESCE(?, image_url) WHERE id = ?', [name || null, image_url || null, req.userId]);
		res.json({ message: 'Profile updated Succesfully!' });
	}
);

router.post(
	'/onboarding/complete',
	requireAuth,
	async (req, res) => {
		await pool.query('UPDATE users SET onboarding_complete = 1 WHERE id = ?', [req.userId]);
		res.json({ message: 'Onboarding completed' });
	}
);

router.post(
	'/change-password',
	requireAuth,
	[body('currentPassword').isString(), body('newPassword').isLength({ min: 6 })],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { currentPassword, newPassword } = req.body;
		const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.userId]);
		if (rows.length === 0) return res.status(404).json({ message: 'Not found' });
		const user = rows[0];
		if (!user.password_hash) return res.status(400).json({ message: 'Password not set (OAuth user). Use reset.' });
		const ok = await bcrypt.compare(currentPassword, user.password_hash);
		if (!ok) return res.status(401).json({ message: 'Current password incorrect' });
		const newHash = await bcrypt.hash(newPassword, 10);
		await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.userId]);
		res.json({ message: 'Password changed' });
	}
);

export default router;
