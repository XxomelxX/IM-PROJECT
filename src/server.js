import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';
import uploadRoutes from './routes/upload.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors({
	origin: (origin, cb) => cb(null, true),
	credentials: true
}));
app.use(express.json());
app.use(cookieParser());

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/api/health', (req, res) => {
	res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/upload', uploadRoutes);

const PORT = parseInt(process.env.PORT, 10) || 4000;

// Try to bind to PORT, and on EADDRINUSE try the next port up to a few times.
function startServer(port, attemptsLeft = 5) {
	const server = app.listen(port, () => {
		console.log(`Backend running on http://localhost:${port}`);
	});

	server.on('error', (err) => {
		if (err && err.code === 'EADDRINUSE' && attemptsLeft > 0) {
			console.warn(`Port ${port} in use, trying ${port + 1} (attempts left: ${attemptsLeft - 1})`);
			// small delay to avoid tight loop
			setTimeout(() => startServer(port + 1, attemptsLeft - 1), 150);
		} else {
			console.error('Server failed to start:', err);
			process.exit(1);
		}
	});
}

startServer(PORT);
