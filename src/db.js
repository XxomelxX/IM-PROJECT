import mysql from 'mysql2/promise';

const pool = mysql.createPool({
	host: process.env.DB_HOST || 'localhost',
	user: process.env.DB_USER || 'root',
	password: process.env.DB_PASSWORD || '',
	database: process.env.DB_NAME || 'auth_app',
	port: Number(process.env.DB_PORT || 3306),
	waitForConnections: true,
	connectionLimit: 10,
	queueLimit: 0
});

// Test connection on startup
pool.getConnection()
	.then(connection => {
		console.log('Database connected successfully');
		connection.release();
	})
	.catch(err => {
		console.error('Database connection failed:', err.message);
		console.log('Please make sure MySQL is running and create the database using database.sql');
	});

export default pool;
