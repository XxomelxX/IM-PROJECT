import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { sendPasswordResetEmail, sendWelcomeEmail } from './utils/email.js';
import jwt from 'jsonwebtoken';

const app = express();

app.use(cors({
	origin: (origin, cb) => cb(null, true),
	credentials: true
}));
app.use(express.json());
app.use(cookieParser());

// Mock user storage (in-memory for testing)
const users = new Map();
const passwordResets = new Map();
let nextId = 1;

app.get('/api/health', (req, res) => {
	res.json({ status: 'ok', message: 'Test server running' });
});

app.post('/api/auth/register', (req, res) => {
	const { name, email, password } = req.body;
	
	if (!email || !password) {
		return res.status(400).json({ message: 'Email and password required' });
	}
	
	if (users.has(email)) {
		return res.status(409).json({ message: 'Email already registered' });
	}
	
	const user = {
		id: nextId++,
		email,
		name: name || null,
		password_hash: password, // In real app, hash this
		onboarding_complete: false,
		created_at: new Date().toISOString()
	};
	
	users.set(email, user);
	
	// Send welcome email
	sendWelcomeEmail(email, name).catch(err => {
		console.log('Welcome email failed:', err.message);
	});
	
	res.status(201).json({ 
		message: 'Registration successful',
		user: { id: user.id, email: user.email, name: user.name }
	});
});

app.post('/api/auth/login', (req, res) => {
	const { email, password } = req.body;
	
	const user = users.get(email);
	if (!user || user.password_hash !== password) {
		return res.status(401).json({ message: 'Invalid credentials' });
	}
	
	res.json({
		token: 'test-token-' + user.id,
		user: { 
			id: user.id, 
			email: user.email, 
			name: user.name,
			onboarding_complete: user.onboarding_complete
		}
	});
});

// Forgot password endpoint
app.post('/api/auth/forgot', async (req, res) => {
	const { email } = req.body;
	
	const user = users.get(email);
	if (!user) {
		// Always return success to prevent email enumeration
		return res.json({ message: 'If the email exists, a reset link was sent' });
	}
	
	// Generate JWT reset token (15 minutes)
	const resetToken = jwt.sign(
		{ id: user.id, email: user.email }, 
		process.env.JWT_SECRET || 'change_me', 
		{ expiresIn: '15m' }
	);
	
	const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
	
	passwordResets.set(resetToken, {
		userId: user.id,
		email: user.email,
		expiresAt: expiresAt,
		used: false
	});
	
	// Send reset email with proper link
	const resetLink = `${process.env.CLIENT_URL || 'http://localhost:3000'}/reset?token=${resetToken}`;
	const emailResult = await sendPasswordResetEmail(email, resetLink);
	
	if (emailResult.success) {
		console.log(`Password reset email sent to ${email}`);
		res.json({ message: 'Password reset link sent to your email' });
	} else {
		console.error('Failed to send email:', emailResult.error);
		res.json({ message: 'If the email exists, a reset link was sent' });
	}
});

// Reset password endpoint
app.post('/api/auth/reset', (req, res) => {
	const { token, password } = req.body;
	
	const resetData = passwordResets.get(token);
	if (!resetData || resetData.used || resetData.expiresAt < new Date()) {
		return res.status(400).json({ message: 'Invalid or expired token' });
	}
	
	// Update user password
	const user = users.get(resetData.email);
	if (user) {
		user.password_hash = password; // In real app, hash this
		passwordResets.set(token, { ...resetData, used: true });
		res.json({ message: 'Password reset successful' });
	} else {
		res.status(400).json({ message: 'User not found' });
	}
});

// Debug endpoint to see all users
app.get('/api/debug/users', (req, res) => {
	const userList = Array.from(users.values()).map(user => ({
		id: user.id,
		email: user.email,
		name: user.name,
		created_at: user.created_at
	}));
	res.json({ users: userList, count: userList.length });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
	console.log(`Test backend running on http://localhost:${PORT}`);
	console.log('This is a test version without database - users are stored in memory');
});
