"""
imap_email_reader.py
Connects directly to Microsoft Outlook / Office 365 via standard IMAP (SSL Port 993).
Polls for unread emails matching our smart relevance filters (trusted forwarders or invoice keywords),
extracts PDF attachments, photos/images, email bodies, and cloud links, normalizes them via
webhook_email_processor, saves them to Supabase Storage, and queues them in 'subcontractor_invoices'
for Installer Approval.
"""

import base64
import datetime
import email
from email.header import decode_header
import imaplib
import os
import re
from typing import Any, Dict, List, Optional

from webhook_email_processor import (
    InboundEmailWebhookPayload,
    AttachmentPayload,
    process_inbound_email,
    is_relevant_invoice_email,
)


def decode_str(header_val: Any) -> str:
    """Safely decodes an encoded email subject or sender header."""
    if not header_val:
        return ""
    try:
        decoded_fragments = decode_header(header_val)
        res = []
        for frag, enc in decoded_fragments:
            if isinstance(frag, bytes):
                res.append(frag.decode(enc or "utf-8", errors="ignore"))
            else:
                res.append(str(frag))
        return "".join(res)
    except Exception:
        return str(header_val)


def sync_outlook_invoices_imap(supabase_client: Any) -> Dict[str, Any]:
    """
    Connects to the configured Outlook / Office 365 IMAP inbox, scans UNSEEN emails,
    processes invoices, and flags them so they aren't processed twice.
    """
    host = os.getenv("OUTLOOK_EMAIL_HOST", "outlook.office365.com")
    port = int(os.getenv("OUTLOOK_EMAIL_PORT", "993"))
    user = os.getenv("OUTLOOK_EMAIL_USER")
    password = os.getenv("OUTLOOK_EMAIL_PASS")

    if not user or not password:
        return {
            "status": "config_missing",
            "message": "OUTLOOK_EMAIL_USER and OUTLOOK_EMAIL_PASS environment variables must be configured.",
            "processed_count": 0,
            "invoices": []
        }

    try:
        # 1. Connect and login via IMAP SSL
        mail = imaplib.IMAP4_SSL(host, port)
        mail.login(user, password)
        mail.select("INBOX")
    except Exception as login_err:
        print(f"[ERR] Failed connecting to Outlook IMAP: {login_err}")
        return {
            "status": "connection_error",
            "message": f"Could not authenticate with Outlook IMAP: {str(login_err)}",
            "processed_count": 0,
            "invoices": []
        }

    all_created_invoices = []
    messages_scanned = 0

    try:
        # Search unread messages
        status, search_data = mail.search(None, "UNSEEN")
        if status != "OK" or not search_data or not search_data[0]:
            mail.logout()
            return {
                "status": "success",
                "message": "No new unread emails found in Outlook.",
                "processed_count": 0,
                "invoices": []
            }

        msg_ids = search_data[0].split()
        messages_scanned = len(msg_ids)
        print(f"[OK] Found {messages_scanned} unread email(s) in Outlook. Processing...")

        for msg_id in msg_ids:
            try:
                res, msg_data = mail.fetch(msg_id, "(RFC822)")
                if res != "OK":
                    continue

                raw_email = msg_data[0][1]
                msg = email.message_from_bytes(raw_email)

                # Extract Headers
                subject = decode_str(msg.get("Subject", "Invoice Submission"))
                sender = decode_str(msg.get("From", "unknown@sender.com"))
                date_str = msg.get("Date", datetime.datetime.now(datetime.timezone.utc).isoformat())

                # Clean sender email and name
                sender_email = sender
                sender_name = sender
                if "<" in sender and ">" in sender:
                    sender_name = sender.split("<")[0].strip().strip('"')
                    sender_email = sender.split("<")[1].split(">")[0].strip()

                # Extract Body & Attachments
                body_text = ""
                body_html = ""
                attachments = []

                if msg.is_multipart():
                    for part in msg.walk():
                        content_type = part.get_content_type()
                        content_disp = str(part.get("Content-Disposition", ""))

                        # Attachment detection
                        if "attachment" in content_disp or part.get_filename():
                            fn = decode_str(part.get_filename() or "attachment")
                            payload_bytes = part.get_payload(decode=True)
                            if payload_bytes:
                                b64_bytes = base64.b64encode(payload_bytes).decode("utf-8")
                                attachments.append(AttachmentPayload(
                                    name=fn,
                                    contentType=content_type,
                                    contentBytes=b64_bytes
                                ))
                        elif content_type == "text/plain" and not body_text:
                            payload_bytes = part.get_payload(decode=True)
                            if payload_bytes:
                                body_text = payload_bytes.decode(part.get_content_charset() or "utf-8", errors="ignore")
                        elif content_type == "text/html" and not body_html:
                            payload_bytes = part.get_payload(decode=True)
                            if payload_bytes:
                                body_html = payload_bytes.decode(part.get_content_charset() or "utf-8", errors="ignore")
                else:
                    payload_bytes = msg.get_payload(decode=True)
                    if payload_bytes:
                        body_text = payload_bytes.decode(msg.get_content_charset() or "utf-8", errors="ignore")

                # Pre-check relevance filter before creating payload
                is_rel, reason = is_relevant_invoice_email(sender_email, subject, body_text)
                if not is_rel:
                    print(f"[SKIP] Non-invoice email: '{subject}' from {sender_email}. Leaving unread or marked read.")
                    # Mark as read so we don't repeatedly inspect non-invoice emails
                    mail.store(msg_id, "+FLAGS", "\\Seen")
                    continue

                # Prepare payload for normalizer
                webhook_payload = InboundEmailWebhookPayload(
                    from_email=sender_email,
                    from_name=sender_name,
                    subject=subject,
                    received_at=date_str,
                    body_text=body_text,
                    body_html=body_html,
                    attachments=attachments
                )

                # Process through standard normalization engine
                res_proc = process_inbound_email(webhook_payload, supabase_client)
                if res_proc.get("invoices"):
                    all_created_invoices.extend(res_proc["invoices"])

                # Mark email as read in Outlook
                mail.store(msg_id, "+FLAGS", "\\Seen")

            except Exception as single_msg_err:
                print(f"[WARN] Failed processing message {msg_id}: {single_msg_err}")

        mail.close()
        mail.logout()

    except Exception as search_err:
        print(f"[ERR] Error reading Outlook inbox: {search_err}")
        try:
            mail.logout()
        except Exception:
            pass

    return {
        "status": "success",
        "scanned_count": messages_scanned,
        "processed_count": len(all_created_invoices),
        "invoices": all_created_invoices,
        "message": f"Successfully synced {len(all_created_invoices)} new invoice(s) from Outlook."
    }
