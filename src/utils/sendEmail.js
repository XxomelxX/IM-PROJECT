const nodemailer = require("nodemailer");

const sendEmail = async (to, subject, html) => {
  const transporter = nodemailer.createTransporter({
    service: "gmail",
    auth: {
      user: process.env.EMAIL_USER || 'jonassalapi1@gmail.com',
      pass: process.env.EMAIL_PASS || 'master123jonas22',
    },
  });

  await transporter.sendMail({
    from: `"Auth System" <${process.env.EMAIL_USER || 'jonassalapi1@gmail.com'}>`,
    to,
    subject,
    html,
  });
};

module.exports = sendEmail;