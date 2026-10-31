import crypto from "crypto";
import { getVerificationUrl, getLoginUrl, getPasswordResetUrl, getAppUrl } from "./app-url";

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  tags?: Array<{ name: string; value: string }>;
  headers?: Record<string, string>;
}

/**
 * Pluggable email delivery abstraction for Edclipse.
 * In development / CI or without an external mail provider key,
 * logs formatted output to console and returns success with synthetic message ID.
 * In production, seamlessly integrates with Resend or SMTP when configured.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  tags,
  headers,
}: EmailPayload): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    // 1. Production Resend integration if RESEND_API_KEY is present
    if (process.env.RESEND_API_KEY) {
      const resendBody: any = {
        from: process.env.EMAIL_FROM || "Edclipse <onboarding@resend.dev>",
        to,
        subject,
        html,
        text,
      };

      if (tags && tags.length > 0) {
        resendBody.tags = tags;
      }
      if (headers) {
        resendBody.headers = headers;
      }

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(resendBody),
      });

      const resData = await res.json().catch(() => ({}));

      if (!res.ok) {
        console.error("[Email] Resend API error:", resData);
        return { success: false, error: "Failed to send email via provider." };
      }
      return { success: true, id: resData?.id };
    }

    // 2. Fallback / Development / Testing logging
    const mockId = `mock_${crypto.randomUUID()}`;
    console.log(`\n==================================================`);
    console.log(`[EDCLIPSE EMAIL SERVICE]`);
    console.log(`ID: ${mockId}`);
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    if (tags && tags.length > 0) console.log(`Tags: ${JSON.stringify(tags)}`);
    console.log(`Text:\n${text}`);
    console.log(`==================================================\n`);

    return { success: true, id: mockId };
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

const OFFICIAL_SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || "support@edclipse.com";

/**
 * 8. Public Contact Form Notification Email to Support Desk
 */
export async function sendContactFormNotificationEmail({
  name,
  email,
  subject,
  message,
}: {
  name: string;
  email: string;
  subject: string;
  message: string;
}) {
  const adminUrl = `${getAppUrl()}/admin/support`;
  const emailSubject = `[Contact Form] ${subject} — from ${name}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="margin-bottom: 20px;">
        <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE SUPPORT</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Public Contact Form Submission</p>
      </div>

      <div style="background-color: #18181b; padding: 20px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 20px;">
        <p style="margin: 0 0 8px 0; font-size: 13px; color: #a1a1aa;"><strong>Sender:</strong> <span style="color: #ffffff;">${name}</span> &lt;${email}&gt;</p>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #a1a1aa;"><strong>Subject:</strong> <span style="color: #ffffff;">${subject}</span></p>
        <div style="background-color: #09090b; padding: 16px; border-radius: 8px; border: 1px solid #27272a; font-size: 13px; color: #e4e4e7; white-space: pre-wrap; line-height: 1.6;">${message}</div>
      </div>

      <div style="text-align: center;">
        <a href="${adminUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 10px 24px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; display: inline-block;">
          Open Support Desk
        </a>
      </div>
    </div>
  `;
  const text = `New contact form submission from ${name} <${email}>\n\nSubject: ${subject}\n\nMessage:\n${message}\n\nView support desk: ${adminUrl}`;
  return await sendEmail({ to: OFFICIAL_SUPPORT_EMAIL, subject: emailSubject, html, text });
}

/**
 * 9. New Student Support Ticket Notification Email to Support Desk
 */
export async function sendNewTicketNotificationEmail({
  ticketId,
  ticketNumber,
  studentName,
  studentEmail,
  subject,
  category,
  message,
}: {
  ticketId: string;
  ticketNumber: string;
  studentName: string;
  studentEmail: string;
  subject: string;
  category: string;
  message: string;
}) {
  const adminUrl = `${getAppUrl()}/admin/support`;
  const emailSubject = `[Ticket #${ticketNumber}] New Ticket: ${subject}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="margin-bottom: 20px;">
        <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE SUPPORT</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">New Student Support Ticket #${ticketNumber}</p>
      </div>

      <div style="background-color: #18181b; padding: 20px; border-radius: 12px; border: 1px solid #27272a; margin-bottom: 20px;">
        <p style="margin: 0 0 8px 0; font-size: 13px; color: #a1a1aa;"><strong>Student:</strong> <span style="color: #ffffff;">${studentName}</span> &lt;${studentEmail}&gt;</p>
        <p style="margin: 0 0 8px 0; font-size: 13px; color: #a1a1aa;"><strong>Category:</strong> <span style="color: #a78bfa;">${category}</span></p>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #a1a1aa;"><strong>Subject:</strong> <span style="color: #ffffff;">${subject}</span></p>
        <div style="background-color: #09090b; padding: 16px; border-radius: 8px; border: 1px solid #27272a; font-size: 13px; color: #e4e4e7; white-space: pre-wrap; line-height: 1.6;">${message}</div>
      </div>

      <div style="text-align: center;">
        <a href="${adminUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 10px 24px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; display: inline-block;">
          View Ticket in Admin Desk
        </a>
      </div>
    </div>
  `;
  const text = `New support ticket #${ticketNumber} created by ${studentName} <${studentEmail}>\n\nCategory: ${category}\nSubject: ${subject}\n\nMessage:\n${message}\n\nView ticket: ${adminUrl}`;
  return await sendEmail({ to: OFFICIAL_SUPPORT_EMAIL, subject: emailSubject, html, text });
}

/**
 * 10. Student Reply Notification to Support Desk
 */
export async function sendStudentTicketReplyNotificationEmail({
  ticketId,
  ticketNumber,
  studentName,
  message,
}: {
  ticketId: string;
  ticketNumber: string;
  studentName: string;
  message: string;
}) {
  const adminUrl = `${getAppUrl()}/admin/support`;
  const emailSubject = `[Ticket #${ticketNumber}] New Student Reply from ${studentName}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <h2 style="color: #ffffff; font-size: 16px; font-weight: 700; margin-top: 0;">New Reply on Ticket #${ticketNumber}</h2>
      <p style="color: #d4d4d8; font-size: 13px;">Student <strong>${studentName}</strong> has sent a new reply:</p>
      
      <div style="background-color: #18181b; padding: 16px; border-radius: 8px; border: 1px solid #27272a; font-size: 13px; color: #e4e4e7; margin: 16px 0; white-space: pre-wrap; line-height: 1.6;">
        ${message}
      </div>

      <div style="text-align: center; margin-top: 20px;">
        <a href="${adminUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 10px 24px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; display: inline-block;">
          Open Support Desk
        </a>
      </div>
    </div>
  `;
  const text = `Student ${studentName} replied to ticket #${ticketNumber}:\n\n${message}\n\nView ticket: ${adminUrl}`;
  return await sendEmail({ to: OFFICIAL_SUPPORT_EMAIL, subject: emailSubject, html, text });
}

/**
 * 11. Staff Reply Notification to Student Email
 */
export async function sendStaffTicketReplyNotificationEmail({
  ticketId,
  ticketNumber,
  studentName,
  studentEmail,
  staffName,
  message,
}: {
  ticketId: string;
  ticketNumber: string;
  studentName: string;
  studentEmail: string;
  staffName: string;
  message: string;
}) {
  const ticketUrl = `${getAppUrl()}/faq`;
  const emailSubject = `[Ticket #${ticketNumber}] Update from Edclipse Support`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="margin-bottom: 20px;">
        <h1 style="color: #ffffff; font-size: 18px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE SUPPORT</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Update regarding Ticket #${ticketNumber}</p>
      </div>

      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;">Hello ${studentName || "there"},</p>
      <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6;"><strong>${staffName || "An Edclipse support specialist"}</strong> has replied to your support ticket:</p>

      <div style="background-color: #18181b; padding: 18px; border-radius: 10px; border: 1px solid #27272a; font-size: 13px; color: #e4e4e7; margin: 18px 0; white-space: pre-wrap; line-height: 1.6;">
        ${message}
      </div>

      <div style="text-align: center; margin: 24px 0;">
        <a href="${ticketUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 11px 26px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; display: inline-block;">
          View Your Ticket & Reply
        </a>
      </div>

      <p style="color: #71717a; font-size: 11px; margin-top: 16px;">
        You can also reply directly via your Edclipse student portal. Please do not attach sensitive credentials in unencrypted channels.
      </p>
    </div>
  `;
  const text = `Hello ${studentName || "there"},\n\n${staffName || "Edclipse Support"} has replied to your ticket #${ticketNumber}:\n\n${message}\n\nView and reply here:\n${ticketUrl}\n\nEdclipse Support`;
  return await sendEmail({ to: studentEmail, subject: emailSubject, html, text });
}

/**
 * 12. Two-Factor Authentication Email OTP
 */
export interface MockMfaEmailEntry {
  to: string;
  code: string;
  sentAt: Date;
}

export const mockMfaEmailStore: MockMfaEmailEntry[] = [];

export function getLatestMockMfaEmail(email?: string): MockMfaEmailEntry | null {
  if (email) {
    const matching = mockMfaEmailStore.filter((m) => m.to.toLowerCase() === email.toLowerCase());
    return matching.length > 0 ? matching[matching.length - 1] : null;
  }
  return mockMfaEmailStore.length > 0 ? mockMfaEmailStore[mockMfaEmailStore.length - 1] : null;
}

export function clearMockMfaEmailStore(): void {
  mockMfaEmailStore.length = 0;
}

export async function sendMfaEmailOtp({
  email,
  name,
  otpCode,
}: {
  email: string;
  name?: string | null;
  otpCode: string;
}): Promise<{ success: boolean; error?: string }> {
  mockMfaEmailStore.push({
    to: email,
    code: otpCode,
    sentAt: new Date(),
  });

  const subject = `Your Edclipse verification code: ${otpCode}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Two-Factor Authentication</p>
      </div>

      <div style="background-color: #18181b; padding: 28px 24px; border-radius: 12px; border: 1px solid #27272a; text-align: center;">
        <h2 style="color: #ffffff; font-size: 15px; font-weight: 600; margin: 0 0 12px 0;">Sign-in Verification Code</h2>
        <p style="color: #a1a1aa; font-size: 13px; line-height: 1.5; margin: 0 0 24px 0;">
          Hello ${name || "there"}, enter the following single-use verification code to complete your Edclipse authentication:
        </p>

        <div style="display: inline-block; background-color: #09090b; border: 1px solid #3f3f46; border-radius: 12px; padding: 14px 28px; margin-bottom: 20px; letter-spacing: 0.35em; font-size: 32px; font-weight: 800; font-family: monospace; color: #a78bfa;">
          ${otpCode}
        </div>

        <p style="color: #71717a; font-size: 12px; line-height: 1.5; margin: 0;">
          This code will expire in <strong>5 minutes</strong>. If you did not attempt to sign in to Edclipse, please change your password immediately.
        </p>
      </div>

      <p style="color: #52525b; font-size: 11px; text-align: center; margin-top: 20px;">
        Edclipse Learning Platform • Never share your verification codes with anyone.
      </p>
    </div>
  `;

  const text = `EDCLIPSE TWO-FACTOR AUTHENTICATION\n\nYour verification code is: ${otpCode}\n\nThis code will expire in 5 minutes. If you did not request this code, please secure your account immediately.`;

  return await sendEmail({ to: email, subject, html, text });
}

/**
 * Subscription Pre-Expiry Alert Email (DEC-026: T-3 Days Manual Renewal Alert)
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export async function sendSubscriptionExpiryEmail({
  email,
  name,
  tierName,
  daysRemaining,
  expiresAt,
  renewalUrl,
  notificationId,
}: {
  email: string;
  name: string;
  tierName: string;
  daysRemaining: number;
  expiresAt: Date;
  renewalUrl?: string;
  notificationId?: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  const targetUrl = renewalUrl || `${getAppUrl()}/subscribe`;
  const dayText = daysRemaining === 1 ? "1 day" : `${daysRemaining} days`;
  const subject = `Your ${tierName} membership expires in ${dayText} — Edclipse`;
  const safeName = escapeHtml(name || "there");
  const safeTier = escapeHtml(tierName);
  const safeUrl = escapeHtml(targetUrl);
  const formattedDate = expiresAt.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background-color: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h1 style="color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; margin: 0;">EDCLIPSE</h1>
        <p style="color: #a1a1aa; font-size: 12px; margin-top: 4px;">Premium learning. Within reach.</p>
      </div>

      <div style="background-color: #18181b; padding: 28px 24px; border-radius: 12px; border: 1px solid #27272a;">
        <div style="display: inline-block; background-color: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 9999px; padding: 4px 12px; font-size: 12px; font-weight: 600; color: #fbbf24; margin-bottom: 16px;">
          Expiring Soon (DEC-026 Notice)
        </div>
        <h2 style="color: #ffffff; font-size: 18px; font-weight: 700; margin: 0 0 12px 0;">Your Membership Expires in ${dayText}</h2>
        <p style="color: #d4d4d8; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
          Hello ${safeName}, your <strong>${safeTier}</strong> membership is scheduled to expire on <strong>${formattedDate}</strong>.
        </p>

        <p style="color: #a1a1aa; font-size: 13px; line-height: 1.5; margin: 0 0 24px 0;">
          Edclipse operates strictly on <strong>manual subscription renewals</strong> under DEC-026. We will never automatically debit your payment card, bank account, or wallet. Renew manually anytime to keep your catalog access and benefits uninterrupted.
        </p>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${safeUrl}" style="background-color: #7c3aed; color: #ffffff; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none; display: inline-block; box-shadow: 0 4px 12px rgba(124, 58, 237, 0.3);">
            Renew Membership Manually
          </a>
        </div>

        <p style="color: #71717a; font-size: 12px; line-height: 1.5; margin: 0;">
          Note: Your learning progress, notes, bookmarks, and completed lectures remain 100% preserved even if your membership lapses.
        </p>
      </div>

      <p style="color: #52525b; font-size: 11px; text-align: center; margin-top: 20px;">
        Edclipse Learning Platform • Zero automated surprise billing.
      </p>
    </div>
  `;

  const text = `EDCLIPSE MEMBERSHIP EXPIRATION NOTICE\n\nHello ${name || "there"},\nYour ${tierName} membership expires in ${dayText} on ${formattedDate}.\n\nEdclipse operates strictly on manual renewals (DEC-026). Zero automated recurring card or wallet charges.\n\nRenew manually anytime at: ${targetUrl}\n\nYour notes, bookmarks, and progress remain 100% preserved.`;

  return await sendEmail({ to: email, subject, html, text });
}
