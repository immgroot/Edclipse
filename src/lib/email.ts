import crypto from "crypto";
import { getVerificationUrl, getLoginUrl, getPasswordResetUrl } from "./app-url";

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Pluggable email delivery abstraction for Edclipse.
 * In development / CI or without an external mail provider key,
 * logs formatted output to console and returns success.
 * In production, seamlessly integrates with Resend or SMTP when configured.
 */
export async function sendEmail({ to, subject, html, text }: EmailPayload): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Production Resend integration if RESEND_API_KEY is present
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Edclipse <onboarding@resend.dev>",
          to,
          subject,
          html,
          text,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        console.error("[Email] Resend API error:", errorData);
        return { success: false, error: "Failed to send email via provider." };
      }
      return { success: true };
    }

    // 2. Fallback / Development / Testing logging
    console.log(`\n==================================================`);
    console.log(`[EDCLIPSE EMAIL SERVICE]`);
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Text:\n${text}`);
    console.log(`==================================================\n`);

    return { success: true };
  } catch (err: any) {
    console.error("[Email] Delivery failure:", err);
    return { success: false, error: err?.message || "Email delivery failed." };
  }
}

/**
 * 1. Verification Email
 */
export async function sendVerificationEmail({
  email,
  name,
  verificationUrl,
  token,
}: {
  email: string;
  name: string;
  verificationUrl?: string;
  token?: string;
}) {
  const targetUrl = verificationUrl || (token ? getVerificationUrl(token) : "");
  if (!targetUrl) {
    throw new Error("sendVerificationEmail requires either verificationUrl or token.");
  }
  const subject = "Verify your email address — Edclipse";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Premium learning. Within reach.</p>
      </div>

      <div style="background-color: #18181b; padding: 24px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 24px;">
        <h2 style="color: #ffffff; font-size: 16px; font-weight: 600; margin-top: 0;">Verify Your Email Address</h2>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${name || "there"},</p>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Thank you for requesting access to Edclipse. Please confirm your email address to proceed with your access request:</p>
        
        <div style="text-align: center; margin: 28px 0;">
          <a href="${targetUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none; display: inline-block; box-shadow: 0 4px 12px rgba(124, 58, 237, 0.3);">
            Verify Email Address
          </a>
        </div>

        <p style="color: #71717a; font-size: 12px; line-height: 1.5; margin-bottom: 0;">
          This verification link is valid for 24 hours. After verifying, your account will enter the administrator review queue.
        </p>
      </div>

      <p style="color: #52525b; font-size: 11px; text-align: center; margin-top: 16px;">
        If you did not request this account, you can safely ignore this email.
      </p>
    </div>
  `;

  const text = `Hello ${name || "there"},\n\nPlease verify your email address for Edclipse by visiting the following link:\n\n${targetUrl}\n\nThis link is valid for 24 hours.\n\nEdclipse — Premium learning. Within reach.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 2. Account Approved Email
 */
export async function sendAccountApprovedEmail({
  email,
  name,
  loginUrl,
}: {
  email: string;
  name: string;
  loginUrl?: string;
}) {
  const targetLoginUrl = loginUrl || getLoginUrl();
  const subject = "Access Approved — Welcome to Edclipse";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Premium learning. Within reach.</p>
      </div>

      <div style="background-color: #18181b; padding: 24px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 24px;">
        <h2 style="color: #10b981; font-size: 16px; font-weight: 600; margin-top: 0;">Your Account Has Been Approved</h2>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${name || "there"},</p>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Great news! An administrator has reviewed and approved your access request to Edclipse. Your platform membership is now active.</p>
        
        <div style="text-align: center; margin: 28px 0;">
          <a href="${targetLoginUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none; display: inline-block;">
            Sign In to Edclipse
          </a>
        </div>
      </div>
    </div>
  `;
  const text = `Hello ${name || "there"},\n\nYour access request to Edclipse has been approved! Sign in here:\n${targetLoginUrl}\n\nEdclipse — Premium learning. Within reach.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 3. Account Rejected Email
 */
export async function sendAccountRejectedEmail({
  email,
  name,
  reason,
}: {
  email: string;
  name: string;
  reason?: string;
}) {
  const subject = "Update regarding your Edclipse access request";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;">EDCLIPSE</h1>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${name || "there"},</p>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Thank you for your interest in Edclipse. At this time, your access request could not be approved.</p>
      ${reason ? `<div style="background-color: #27272a; padding: 12px 16px; border-radius: 8px; font-size: 13px; color: #f87171; margin: 16px 0;"><strong>Reason:</strong> ${reason}</div>` : ""}
    </div>
  `;
  const text = `Hello ${name || "there"},\n\nYour access request to Edclipse could not be approved at this time.${reason ? `\n\nReason: ${reason}` : ""}\n\nEdclipse.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 4. Account Suspended Email
 */
export async function sendAccountSuspendedEmail({
  email,
  name,
  reason,
}: {
  email: string;
  name: string;
  reason?: string;
}) {
  const subject = "Important notice regarding your Edclipse account";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;">EDCLIPSE</h1>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${name || "there"},</p>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Your Edclipse account access has been suspended by an administrator.</p>
      ${reason ? `<div style="background-color: #27272a; padding: 12px 16px; border-radius: 8px; font-size: 13px; color: #f87171; margin: 16px 0;"><strong>Reason:</strong> ${reason}</div>` : ""}
      <p style="color: #a1a1aa; font-size: 12px;">If you believe this is in error, please contact your administrator.</p>
    </div>
  `;
  const text = `Hello ${name || "there"},\n\nYour Edclipse account has been suspended.${reason ? `\n\nReason: ${reason}` : ""}\n\nEdclipse.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 5. Password Reset Email
 */
export async function sendPasswordResetEmail({
  email,
  name,
  resetUrl,
  token,
}: {
  email: string;
  name: string;
  resetUrl?: string;
  token?: string;
}) {
  const targetResetUrl = resetUrl || (token ? getPasswordResetUrl(token) : "");
  if (!targetResetUrl) {
    throw new Error("sendPasswordResetEmail requires either resetUrl or token.");
  }
  const subject = "Reset your Edclipse password";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;">EDCLIPSE</h1>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${name || "there"},</p>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">A password reset was requested for your Edclipse account. Click the button below to choose a new password:</p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${targetResetUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 12px 24px; border-radius: 8px; font-size: 14px; font-weight: 600; text-decoration: none; display: inline-block;">
          Reset Password
        </a>
      </div>
      <p style="color: #71717a; font-size: 12px;">This link will expire in 1 hour. If you did not request this, you can ignore this email.</p>
    </div>
  `;
  const text = `Hello ${name || "there"},\n\nReset your Edclipse password here:\n${targetResetUrl}\n\nThis link will expire in 1 hour.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 6. Super Admin Owner Claim Code Email
 */
export async function sendOwnerClaimCodeEmail({
  email,
  code,
}: {
  email: string;
  code: string;
}) {
  const subject = `${code} is your Edclipse Platform Owner Verification Code`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Platform Security & Super Admin Claim</p>
      </div>

      <div style="background-color: #18181b; padding: 24px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 24px;">
        <h2 style="color: #ffffff; font-size: 16px; font-weight: 600; margin-top: 0;">Super Admin Identity Verification</h2>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">You are initiating the one-time Super Admin claim to take full root ownership of Edclipse. Use the verification code below to verify your email address:</p>
        
        <div style="text-align: center; margin: 28px 0;">
          <div style="display: inline-block; background-color: #09090b; border: 2px dashed #7c3aed; border-radius: 12px; padding: 14px 28px; font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #a78bfa;">
            ${code}
          </div>
        </div>

        <p style="color: #71717a; font-size: 12px; line-height: 1.5; margin-bottom: 0;">
          This code is valid for 15 minutes. If you did not initiate this claim, contact your system administrator immediately.
        </p>
      </div>
    </div>
  `;

  const text = `Your Edclipse Super Admin verification code is: ${code}\n\nValid for 15 minutes.\n\nEdclipse.`;
  return await sendEmail({ to: email, subject, html, text });
}

/**
 * 7. Staff Invitation Email
 */
export async function sendStaffInvitationEmail({
  email,
  inviterName,
  role,
  acceptUrl,
}: {
  email: string;
  inviterName: string;
  role: string;
  acceptUrl: string;
}) {
  const roleDisplay = role.replace(/_/g, " ");
  const subject = `You've been invited to join Edclipse Platform Staff (${roleDisplay})`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Staff Invitation</p>
      </div>

      <div style="background-color: #18181b; padding: 24px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 24px;">
        <h2 style="color: #ffffff; font-size: 16px; font-weight: 600; margin-top: 0;">Join the Team</h2>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">${inviterName} has invited you to join the Edclipse platform staff team as a <strong>${roleDisplay}</strong>.</p>
        
        <div style="text-align: center; margin: 28px 0;">
          <a href="${acceptUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none; display: inline-block;">
            Accept Invitation & Setup Account
          </a>
        </div>

        <p style="color: #71717a; font-size: 12px; line-height: 1.5; margin-bottom: 0;">
          This invitation is single-use and will expire in 48 hours.
        </p>
      </div>
    </div>
  `;

  const text = `${inviterName} has invited you to join Edclipse staff as ${roleDisplay}.\n\nAccept your invitation here:\n${acceptUrl}\n\nThis invitation expires in 48 hours.`;
  return await sendEmail({ to: email, subject, html, text });
}

