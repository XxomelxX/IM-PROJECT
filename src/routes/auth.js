import express from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import pool from '../db.js';
import { signJwt } from '../utils/jwt.js';
import { sendPasswordResetEmail, sendWelcomeEmail } from '../utils/email.js';

const router = express.Router();

router.post(
	'/register',
	[
		body('email').isEmail().normalizeEmail(),
		body('password').isLength({ min: 6 }),
		body('name').optional().isLength({ min: 1 })
	],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

		const { email, password, name } = req.body;
		const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
		if (rows.length) return res.status(409).json({ message: 'Email already registered' });

		const passwordHash = await bcrypt.hash(password, 10);
		const [result] = await pool.query(
			'INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)',
			[email, passwordHash, name || null]
		);
		const userId = result.insertId;
		const token = signJwt({ sub: String(userId) });
		res.status(201).json({ token, user: { id: userId, email, name: name || null } });
	}
);

router.post(
	'/login',
	[body('email').isEmail().normalizeEmail(), body('password').isString()],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { email, password } = req.body;
		const [rows] = await pool.query('SELECT id, password_hash, name, onboarding_complete FROM users WHERE email = ?', [email]);
		if (rows.length === 0) return res.status(401).json({ message: 'Invalid credentials' });
		const user = rows[0];
		if (!user.password_hash) return res.status(400).json({ message: 'Use OAuth login for this account' });
		const match = await bcrypt.compare(password, user.password_hash);
		if (!match) return res.status(401).json({ message: 'Invalid credentials' });
		const token = signJwt({ sub: String(user.id) });
		res.json({ token, user: { id: user.id, email, name: user.name, onboarding_complete: !!user.onboarding_complete } });
	}
);

router.post(
	'/forgot',
	[body('email').isEmail().normalizeEmail()],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { email } = req.body;
		const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
		// Always respond success to avoid enumeration
		if (rows.length === 0) return res.json({ message: 'If the email exists, a link was sent' });
		const userId = rows[0].id;
		const token = uuidv4();
		const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 minutes
		await pool.query(
			'INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)',
			[userId, token, expiresAt]
		);
		// In real app, email the link. Here, return token for testing.
		res.json({ message: 'If the email exists, a link was sent', token });
	}
);

router.post(
	'/reset',
	[body('token').isString(), body('password').isLength({ min: 8 })],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { token, password } = req.body;
		const [rows] = await pool.query(
			'SELECT pr.user_id FROM password_resets pr WHERE pr.token = ? AND pr.expires_at > NOW() AND pr.used = 0',
			[token]
		);
		if (rows.length === 0) return res.status(400).json({ message: 'Invalid or expired token' });
		const userId = rows[0].user_id;
		const passwordHash = await bcrypt.hash(password, 10);
		await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
		await pool.query('UPDATE password_resets SET used = 1 WHERE token = ?', [token]);
		res.json({ message: 'Password reset successful' });
	}
);

// Upsert user for OAuth providers to align with NextAuth profile
router.post(
	'/oauth/upsert',
	[body('email').isEmail().normalizeEmail(), body('name').optional().isString()],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
		const { email, name, image } = req.body;
		const [rows] = await pool.query('SELECT id, name FROM users WHERE email = ?', [email]);
		let userId;
		if (rows.length === 0) {
			const [result] = await pool.query(
				'INSERT INTO users (email, name, password_hash, onboarding_complete, image_url) VALUES (?, ?, NULL, 0, ?)',
				[email, name || null, image || null]
			);
			userId = result.insertId;
		} else {
			userId = rows[0].id;
			await pool.query('UPDATE users SET name = COALESCE(?, name), image_url = COALESCE(?, image_url) WHERE id = ?', [name || null, image || null, userId]);
		}
		const token = signJwt({ sub: String(userId) });
		res.json({ token, user: { id: userId, email, name: name || rows[0]?.name || null } });
	}
);

// Forgot password endpoint
router.post(
	'/forgot',
	[body('email').isEmail().normalizeEmail()],
	async (req, res) => {
		const errors = validationResult(req);
		if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

		const { email } = req.body;

		try {
			// Check if user exists
			const [rows] = await pool.query('SELECT id, email FROM users WHERE email = ?', [email]);
			if (rows.length === 0) {
				// Always return success to prevent email enumeration
				return res.json({ message: 'If the email exists, a reset link was sent' });
			}

			const user = rows[0];

			// Generate JWT reset token (15 minutes)
			const resetToken = jwt.sign(
				{ id: user.id, email: user.email },
				process.env.JWT_SECRET || 'change_me',
				{ expiresIn: '15m' }
			);

			// Store reset token in database
			const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
			await pool.query(
				'INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)',
				[user.id, resetToken, expiresAt]
			);

			// Send reset email
			const resetLink = `${process.env.CLIENT_URL || 'http://localhost:3000'}/reset?token=${resetToken}`;
			const emailResult = await sendPasswordResetEmail(email, resetLink);

			if (emailResult.success) {
				console.log(`Password reset email sent to ${email}`);
				res.json({ message: 'Password reset link sent to your email' });
			} else {
				console.error('Failed to send email:', emailResult.error);
				res.json({ message: 'If the email exists, a reset link was sent' });
			}
		} catch (error) {
			console.error('Forgot password error:', error);
			res.status(500).json({ message: 'Internal server error' });
		}
	}
);

export default router;

// (Demo/test endpoints removed)
// If you need an SMTP verification or test-email endpoint, add a small,
// secured route here that is not included in production code.


