import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null | undefined;

function getTransporter() {
  if (transporter !== undefined) return transporter;
  transporter = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
  return transporter;
}

export function mailEnabled() {
  return getTransporter() !== null;
}

export function appUrl(path = "") {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "") + path;
}

export async function sendMail(to: string, subject: string, text: string) {
  const t = getTransporter();
  if (!t) return;
  try {
    await t.sendMail({ from: process.env.MAIL_FROM ?? "Prezentowo <no-reply@localhost>", to, subject, text });
  } catch (err) {
    console.error("Nie udało się wysłać maila", err);
  }
}
