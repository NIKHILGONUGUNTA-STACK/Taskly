import type { EmailMessage } from "./mailer.js";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeHttpUrl(url?: string): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

interface MetaRow {
  label: string;
  value: string;
  mono?: boolean;
}

function renderCardShell({
  accentColor,
  badgeLabel,
  badgeBg,
  badgeText,
  title,
  greeting,
  leadHtml,
  metaRows = [],
  calloutHtml = "",
  actionUrl,
  actionLabel = "Open in Docket",
  buttonColor = "#0b6ef6",
  footerNote = "Sent automatically by Docket. You can manage notifications inside your workspace.",
}: {
  accentColor: string;
  badgeLabel: string;
  badgeBg: string;
  badgeText: string;
  title: string;
  greeting?: string;
  leadHtml?: string;
  metaRows?: MetaRow[];
  calloutHtml?: string;
  actionUrl?: string;
  actionLabel?: string;
  buttonColor?: string;
  footerNote?: string;
}): string {
  const safeTitle = escapeHtml(title);
  const safeBadge = escapeHtml(badgeLabel);
  const hasAction = isSafeHttpUrl(actionUrl);
  const safeUrl = hasAction ? escapeHtml(actionUrl!) : "";
  const safeLabel = escapeHtml(actionLabel);

  const metaHtml =
    metaRows.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:16px 0;background:#f9f9f8;border:1px solid #eceef1;border-radius:10px;">
          ${metaRows
            .map(
              (r, i) => `<tr>
                <td style="padding:${i === 0 ? "11px" : "6px"} 14px ${i === metaRows.length - 1 ? "11px" : "6px"};font-size:12px;color:#71717a;width:110px;vertical-align:top;${i > 0 ? "border-top:1px solid #eceef1;" : ""}">${escapeHtml(r.label)}</td>
                <td style="padding:${i === 0 ? "11px" : "6px"} 14px ${i === metaRows.length - 1 ? "11px" : "6px"};font-size:12.5px;font-weight:500;color:#0f172a;${r.mono ? "font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;" : ""}${i > 0 ? "border-top:1px solid #eceef1;" : ""}">${escapeHtml(r.value)}</td>
              </tr>`
            )
            .join("")}
        </table>`
      : "";

  const ctaHtml = hasAction
    ? `<div style="margin:20px 0 14px;">
         <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
            style="display:inline-block;background:${buttonColor};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 20px;border-radius:9999px;">
           ${safeLabel}
         </a>
       </div>
       <p style="margin:0;font-size:11px;line-height:1.45;color:#8b8f98;word-break:break-all;">
         Direct link: <a href="${safeUrl}" style="color:#0b6ef6;text-decoration:none;">${safeUrl}</a>
       </p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f4f4f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
    <tr><td style="height:4px;background:${accentColor};font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr>
      <td style="padding:16px 24px;border-bottom:1px solid #eceef1;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="font-size:14px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">Docket</td>
            <td align="right">
              <span style="display:inline-block;background:${badgeBg};color:${badgeText};font-size:11px;font-weight:600;padding:3px 10px;border-radius:9999px;">${safeBadge}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        ${greeting ? `<p style="margin:0 0 8px;font-size:13px;color:#71717a;">${escapeHtml(greeting)}</p>` : ""}
        <h1 style="margin:0 0 10px;font-size:18px;font-weight:600;line-height:1.3;letter-spacing:-0.015em;color:#0f172a;">${safeTitle}</h1>
        ${leadHtml ?? ""}
        ${metaHtml}
        ${calloutHtml}
        ${ctaHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:1px solid #eceef1;background:#fafafa;font-size:11px;line-height:1.45;color:#8b8f98;">
        ${escapeHtml(footerNote)}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function priorityBadgeStyle(priority: string): { bg: string; fg: string } {
  switch (priority.toUpperCase()) {
    case "URGENT":
      return { bg: "#ffe4e6", fg: "#be123c" };
    case "HIGH":
      return { bg: "#ffedd5", fg: "#c2410c" };
    case "LOW":
      return { bg: "#dcfce7", fg: "#15803d" };
    default:
      return { bg: "#fef9c3", fg: "#a16207" };
  }
}

export function meetingInviteEmail(opts: {
  to: string;
  recipientName: string;
  organizerName: string;
  title: string;
  when: string;
  roomCode: string;
  agenda?: string | null;
  joinUrl: string;
}): EmailMessage {
  const agendaBlock = opts.agenda?.trim()
    ? `<div style="margin:12px 0;padding:12px 14px;border-left:3px solid #0b6ef6;background:#eff6ff;border-radius:0 8px 8px 0;font-size:12.5px;line-height:1.5;color:#1e3a8a;">
         <div style="font-size:10.5px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:4px;color:#1d4ed8;">Agenda</div>
         ${escapeHtml(opts.agenda.trim())}
       </div>`
    : "";

  const subject = `Meeting invite: ${opts.title}`;
  const text = [
    `Hi ${opts.recipientName},`,
    `${opts.organizerName} invited you to "${opts.title}".`,
    `When: ${opts.when}`,
    `Room code: ${opts.roomCode}`,
    opts.agenda ? `Agenda: ${opts.agenda}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.joinUrl,
    actionLabel: "Join meeting",
    html: renderCardShell({
      accentColor: "#0b6ef6",
      badgeLabel: "Meeting invite",
      badgeBg: "#eff6ff",
      badgeText: "#1d4ed8",
      greeting: `Hi ${opts.recipientName},`,
      title: opts.title,
      leadHtml: `<p style="margin:0 0 6px;font-size:13.5px;line-height:1.5;color:#3f3f46;"><strong>${escapeHtml(opts.organizerName)}</strong> invited you to a meeting on Docket.</p>`,
      metaRows: [
        { label: "When", value: opts.when },
        { label: "Organizer", value: opts.organizerName },
        { label: "Room code", value: opts.roomCode, mono: true },
      ],
      calloutHtml: agendaBlock,
      actionUrl: opts.joinUrl,
      actionLabel: "Join meeting",
    }),
  };
}

export function meetingReminderEmail(opts: {
  to: string;
  recipientName: string;
  title: string;
  when: string;
  roomCode: string;
  minutesUntil?: number | null;
  agenda?: string | null;
  joinUrl: string;
}): EmailMessage {
  const pill =
    typeof opts.minutesUntil === "number" && opts.minutesUntil > 0
      ? `Starts in ${opts.minutesUntil} min`
      : "Meeting reminder";
  const subject = `Reminder: ${opts.title}`;
  const text = [
    `Hi ${opts.recipientName},`,
    `Reminder for "${opts.title}" scheduled at ${opts.when}.`,
    `Room code: ${opts.roomCode}`,
    opts.agenda ? `Agenda: ${opts.agenda}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.joinUrl,
    actionLabel: "Join meeting",
    html: renderCardShell({
      accentColor: "#f59e0b",
      badgeLabel: pill,
      badgeBg: "#fef3c7",
      badgeText: "#b45309",
      greeting: `Hi ${opts.recipientName},`,
      title: opts.title,
      leadHtml: `<p style="margin:0 0 6px;font-size:13.5px;line-height:1.5;color:#3f3f46;">Your meeting is coming up soon. Join directly using the button below.</p>`,
      metaRows: [
        { label: "When", value: opts.when },
        { label: "Room code", value: opts.roomCode, mono: true },
      ],
      calloutHtml: opts.agenda?.trim()
        ? `<div style="margin:12px 0;padding:10px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:9px;font-size:12.5px;color:#78350f;">${escapeHtml(opts.agenda.trim())}</div>`
        : "",
      actionUrl: opts.joinUrl,
      actionLabel: "Join meeting",
    }),
  };
}

export function taskAssignedEmail(opts: {
  to: string;
  recipientName: string;
  assignerName: string;
  taskCode: string;
  taskTitle: string;
  projectName: string;
  priority: string;
  dueDateLabel?: string | null;
  taskUrl: string;
}): EmailMessage {
  const pri = priorityBadgeStyle(opts.priority);
  const subject = `Assigned to you: ${opts.taskCode} — ${opts.taskTitle}`;
  const text = [
    `Hi ${opts.recipientName},`,
    `${opts.assignerName} assigned ${opts.taskCode} ("${opts.taskTitle}") to you in ${opts.projectName}.`,
    `Priority: ${opts.priority}`,
    opts.dueDateLabel ? `Due: ${opts.dueDateLabel}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const metaRows: MetaRow[] = [
    { label: "Task code", value: opts.taskCode, mono: true },
    { label: "Project", value: opts.projectName },
    { label: "Assigned by", value: opts.assignerName },
  ];
  if (opts.dueDateLabel) metaRows.push({ label: "Due", value: opts.dueDateLabel });

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.taskUrl,
    actionLabel: "View task",
    html: renderCardShell({
      accentColor: "#0b6ef6",
      badgeLabel: "Task assigned",
      badgeBg: "#eff6ff",
      badgeText: "#1d4ed8",
      greeting: `Hi ${opts.recipientName},`,
      title: opts.taskTitle,
      leadHtml: `<div style="margin:0 0 8px;">
        <span style="display:inline-block;background:#f4f4f5;color:#27272a;font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;font-weight:600;padding:2px 8px;border-radius:6px;margin-right:6px;">${escapeHtml(opts.taskCode)}</span>
        <span style="display:inline-block;background:${pri.bg};color:${pri.fg};font-size:11px;font-weight:600;padding:2px 8px;border-radius:9999px;">${escapeHtml(opts.priority)}</span>
      </div>`,
      metaRows,
      actionUrl: opts.taskUrl,
      actionLabel: "View task",
    }),
  };
}

export function taskReminderEmail(opts: {
  to: string;
  recipientName: string;
  taskCode: string;
  taskTitle: string;
  projectName: string;
  priority: string;
  dueDateLabel: string;
  isOverdue: boolean;
  taskUrl: string;
}): EmailMessage {
  const pri = priorityBadgeStyle(opts.priority);
  const badgeLabel = opts.isOverdue ? "Overdue task" : "Due today";
  const accentColor = opts.isOverdue ? "#e11d48" : "#f59e0b";
  const subject = opts.isOverdue
    ? `Overdue: ${opts.taskCode} — ${opts.taskTitle}`
    : `Due today: ${opts.taskCode} — ${opts.taskTitle}`;
  const text = [
    `Hi ${opts.recipientName},`,
    opts.isOverdue
      ? `${opts.taskCode} ("${opts.taskTitle}") in ${opts.projectName} is overdue (was due ${opts.dueDateLabel}).`
      : `${opts.taskCode} ("${opts.taskTitle}") in ${opts.projectName} is due today (${opts.dueDateLabel}).`,
    `Priority: ${opts.priority}`,
  ].join("\n");

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.taskUrl,
    actionLabel: "Open task",
    html: renderCardShell({
      accentColor,
      badgeLabel,
      badgeBg: opts.isOverdue ? "#ffe4e6" : "#fef3c7",
      badgeText: opts.isOverdue ? "#be123c" : "#b45309",
      greeting: `Hi ${opts.recipientName},`,
      title: opts.taskTitle,
      leadHtml: `<div style="margin:0 0 8px;">
        <span style="display:inline-block;background:#f4f4f5;color:#27272a;font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;font-weight:600;padding:2px 8px;border-radius:6px;margin-right:6px;">${escapeHtml(opts.taskCode)}</span>
        <span style="display:inline-block;background:${pri.bg};color:${pri.fg};font-size:11px;font-weight:600;padding:2px 8px;border-radius:9999px;">${escapeHtml(opts.priority)}</span>
      </div>`,
      metaRows: [
        { label: "Project", value: opts.projectName },
        { label: opts.isOverdue ? "Was due" : "Due", value: opts.dueDateLabel },
      ],
      actionUrl: opts.taskUrl,
      actionLabel: "Open task",
      buttonColor: opts.isOverdue ? "#e11d48" : "#0b6ef6",
    }),
  };
}

export function messageEmail(opts: {
  to: string;
  recipientName: string;
  senderName: string;
  senderColor?: string | null;
  contextLabel: string; // e.g. "Direct message" or "#design"
  preview: string;
  isMention?: boolean;
  isEncrypted?: boolean;
  openUrl: string;
}): EmailMessage {
  const initial = escapeHtml((opts.senderName || "U").slice(0, 1).toUpperCase());
  const avatarBg = /^#[0-9a-fA-F]{6}$/.test(opts.senderColor || "")
    ? opts.senderColor!
    : "#0b6ef6";
  const bodyPreview = opts.isEncrypted
    ? "Encrypted direct message — open Docket to read securely."
    : opts.preview.slice(0, 260);
  const badge = opts.isMention ? "Mention" : "New message";
  const subject = opts.isMention
    ? `${opts.senderName} mentioned you in ${opts.contextLabel}`
    : `New message from ${opts.senderName}`;
  const text = `Hi ${opts.recipientName},\n${opts.senderName} (${opts.contextLabel}):\n"${bodyPreview}"`;

  const senderCard = `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:14px 0;background:#f9f9f8;border:1px solid #eceef1;border-radius:12px;">
    <tr>
      <td style="padding:14px;width:36px;vertical-align:top;">
        <div style="width:34px;height:34px;line-height:34px;border-radius:9999px;background:${avatarBg};color:#ffffff;font-size:14px;font-weight:600;text-align:center;">${initial}</div>
      </td>
      <td style="padding:14px 14px 14px 0;vertical-align:top;">
        <div style="font-size:12.5px;font-weight:600;color:#0f172a;margin-bottom:4px;">${escapeHtml(opts.senderName)} <span style="font-weight:400;color:#71717a;">· ${escapeHtml(opts.contextLabel)}</span></div>
        <div style="font-size:13px;line-height:1.5;color:#27272a;font-style:${opts.isEncrypted ? "italic" : "normal"};">${escapeHtml(bodyPreview)}</div>
      </td>
    </tr>
  </table>`;

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.openUrl,
    actionLabel: "Reply in Docket",
    html: renderCardShell({
      accentColor: "#0b6ef6",
      badgeLabel: badge,
      badgeBg: opts.isMention ? "#fef3c7" : "#eff6ff",
      badgeText: opts.isMention ? "#b45309" : "#1d4ed8",
      greeting: `Hi ${opts.recipientName},`,
      title: opts.isMention
        ? `Mentioned in ${opts.contextLabel}`
        : `Message from ${opts.senderName}`,
      calloutHtml: senderCard,
      actionUrl: opts.openUrl,
      actionLabel: "Reply in Docket",
    }),
  };
}

export function workspaceInviteEmail(opts: {
  to: string;
  inviterName: string;
  workspaceName: string;
  role: string;
  joinUrl: string;
}): EmailMessage {
  const subject = `You’re invited to join ${opts.workspaceName} on Docket`;
  const text = `${opts.inviterName} invited you to join ${opts.workspaceName} on Docket as ${opts.role}. Open the link below before it expires.`;

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.joinUrl,
    actionLabel: "Accept invite",
    html: renderCardShell({
      accentColor: "#111113",
      badgeLabel: "Workspace invite",
      badgeBg: "#f4f4f5",
      badgeText: "#18181b",
      title: `Join ${opts.workspaceName}`,
      leadHtml: `<p style="margin:0 0 6px;font-size:13.5px;line-height:1.5;color:#3f3f46;"><strong>${escapeHtml(opts.inviterName)}</strong> invited you to collaborate on Docket.</p>`,
      metaRows: [
        { label: "Workspace", value: opts.workspaceName },
        { label: "Role", value: opts.role },
        { label: "Invited by", value: opts.inviterName },
      ],
      actionUrl: opts.joinUrl,
      actionLabel: "Accept invite",
      buttonColor: "#111113",
    }),
  };
}

export function authEmail(opts: {
  to: string;
  recipientName: string;
  kind: "verify" | "reset";
  actionUrl: string;
}): EmailMessage {
  const isVerify = opts.kind === "verify";
  const subject = isVerify
    ? "Verify your Docket email address"
    : "Reset your Docket password";
  const text = isVerify
    ? `Hi ${opts.recipientName}, confirm your email address within 24 hours to verify your Docket account.`
    : `Hi ${opts.recipientName}, use the link below within 1 hour to reset your Docket password.`;

  return {
    to: opts.to,
    subject,
    text,
    actionUrl: opts.actionUrl,
    actionLabel: isVerify ? "Verify email" : "Reset password",
    html: renderCardShell({
      accentColor: isVerify ? "#059669" : "#0b6ef6",
      badgeLabel: isVerify ? "Verify email · 24h" : "Password reset · 1h",
      badgeBg: isVerify ? "#d1fae5" : "#eff6ff",
      badgeText: isVerify ? "#047857" : "#1d4ed8",
      greeting: `Hi ${opts.recipientName},`,
      title: isVerify ? "Confirm your email address" : "Reset your password",
      leadHtml: `<p style="margin:0 0 6px;font-size:13.5px;line-height:1.5;color:#3f3f46;">${escapeHtml(
        isVerify
          ? "Click the button below within 24 hours to finish verifying your account."
          : "We received a request to reset your password. This link expires in 1 hour."
      )}</p>`,
      actionUrl: opts.actionUrl,
      actionLabel: isVerify ? "Verify email" : "Reset password",
      buttonColor: isVerify ? "#059669" : "#0b6ef6",
      footerNote:
        "If you didn’t request this email, you can safely ignore it — no changes have been made.",
    }),
  };
}
