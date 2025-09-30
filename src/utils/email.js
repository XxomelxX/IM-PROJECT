import nodemailer from 'nodemailer';

// Create transporter (using Gmail for local development - you can change this)
// We support a dev fallback to Ethereal when USE_ETHEREAL=true so tests work without Gmail.
async function createTransporter() {
  // Dev: Ethereal test account
  if (process.env.USE_ETHEREAL === 'true' && process.env.NODE_ENV !== 'production') {
    const testAccount = await nodemailer.createTestAccount();
    const ethTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    ethTransporter.__isEthereal = true; // mark for later
    return ethTransporter;
  }

  const transporterConfig = {
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER || 'your-email@gmail.com',
      pass: process.env.EMAIL_PASS || 'your-app-password'
    }
  };

  // During local development some environments may throw 'self-signed certificate' errors.
  // Add a safe, dev-only TLS option so tests work locally. Do NOT enable this in production.
  if (process.env.NODE_ENV !== 'production') {
    transporterConfig.tls = { rejectUnauthorized: false };
  }

  return nodemailer.createTransport(transporterConfig);
}

// We'll lazily create the transporter (async) when sending emails.
let _transporterPromise = null;
function getTransporter() {
  if (!_transporterPromise) _transporterPromise = createTransporter();
  return _transporterPromise;
}

export async function sendPasswordResetEmail(email, resetLink) {
  const mailOptions = {
    from: process.env.EMAIL_USER || 'your-email@gmail.com',
    to: email,
    subject: 'Password Reset',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">Password Reset Request</h2>
        <p>You requested a password reset for your account.</p>
        <p>Click the button below to reset your password:</p>
        <a href="${resetLink}" style="display: inline-block; background: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; margin: 20px 0;">
          Reset Password
        </a>
        <p>Or copy and paste this link in your browser:</p>
        <p style="word-break: break-all; color: #666;">${resetLink}</p>
        <p style="color: #666; font-size: 14px;">This link will expire in 15 minutes.</p>
        <p style="color: #666; font-size: 14px;">If you didn't request this, please ignore this email.</p>
      </div>
    `
  };

  try {
    const transporter = await getTransporter();
    const result = await transporter.sendMail(mailOptions);
    console.log('Email sent:', result.messageId);
    const response = { success: true, messageId: result.messageId };
    // If ethereal was used, include preview URL for local inspection
    if (transporter.__isEthereal) {
      response.previewUrl = nodemailer.getTestMessageUrl(result) || null;
      console.log('Ethereal preview URL:', response.previewUrl);
    }
    return response;
  } catch (error) {
    console.error('Email send failed:', error);
    return { success: false, error: error.message };
  }
}

export async function sendWelcomeEmail(email, name) {
  const mailOptions = {
    from: process.env.EMAIL_USER || 'your-email@gmail.com',
    to: email,
    subject: 'Welcome',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">Welcome ${name || 'there'}!</h2>
        <p>Thank you for registering.</p>
        <p>You can now:</p>
        <ul>
          <li>Login to your account</li>
          <li>Update your profile</li>
          <li>Change your password</li>
          <li>Upload a profile picture</li>
        </ul>
        <p>If you have any questions, feel free to contact us.</p>
        <p>Best regards,<br>The team</p>
      </div>
    `
  };

  try {
    const transporter = await getTransporter();
    const result = await transporter.sendMail(mailOptions);
    console.log('Welcome email sent:', result.messageId);
    const response = { success: true, messageId: result.messageId };
    if (transporter.__isEthereal) {
      response.previewUrl = nodemailer.getTestMessageUrl(result) || null;
      console.log('Ethereal preview URL:', response.previewUrl);
    }
    return response;
  } catch (error) {
    console.error('Welcome email send failed:', error);
    return { success: false, error: error.message };
  }
}

export async function verifySmtp() {
  try {
    // getTransporter().verify() will attempt to connect and authenticate
    const transporter = await getTransporter();
    const info = await transporter.verify();
    console.log('SMTP verify success', info);
    return { success: true, info };
  } catch (error) {
    console.error('SMTP verify failed:', error);
    return { success: false, error: error && error.message ? error.message : String(error) };
  }
}
