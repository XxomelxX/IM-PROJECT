import express from "express";
import dotenv from 'dotenv';
dotenv.config();
import { Auth } from "@auth/core";
import Google from "@auth/core/providers/google";

const app = express();

app.use(express.json());

app.use('/api/auth/*', async (req, res) => {
  // @auth/core expects the raw request/response objects; this will handle the
  // signin/callback routes under /api/auth/*
  return Auth(req, res, {
    providers: [
      Google({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      }),
    ],
    secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
    trustHost: true,
  });
});

app.get('/', (req, res) => {
  res.send(`<a href="/api/auth/signin/google">Login with Google</a>`);
});

const PORT = process.env.OAUTH_PORT || 3000;
app.listen(PORT, () => {
  console.log(`OAuth server running on http://localhost:${PORT}`);
});
