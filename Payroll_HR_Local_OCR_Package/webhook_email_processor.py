"""
webhook_email_processor.py
Handles processing of inbound emails received from Microsoft Power Automate (or any webhook caller).
Normalizes attachments (PDFs, images, inline text, and URL links) into standardized PDF documents,
uploads them to Supabase storage, runs OCR / field extraction, and stages invoices for HR review.
"""

import base64
import datetime
import io
import os
import re
import uuid
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import pymupdf as fitz
from PIL import Image
from pydantic import BaseModel
import requests


# Helper URL regex
URL_REGEX = re.compile(
    r"https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_\+.~#?&//=]*)",
    re.IGNORECASE
)

# Basic Job Number Regex: e.g. 24-0505CC or 26-0395
JOB_REGEX = re.compile(
    r"\b([1-3][0-9])[\s\-_]?([0-9]{3,4})[\s\-_]*([A-Za-z]{1,3})?\b",
    re.IGNORECASE
)

# Dollar Amount Regex: e.g. $1,450.00
DOLLAR_REGEX = re.compile(
    r"\$\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|\b[0-9]+(?:\.[0-9]{2})?)\b"
)


class AttachmentPayload(BaseModel):
    name: str
    contentType: Optional[str] = "application/octet-stream"
    contentBytes: str  # Base64-encoded file content


class InboundEmailWebhookPayload(BaseModel):
    from_email: Optional[str] = None
    from_name: Optional[str] = None
    subject: Optional[str] = ""
    received_at: Optional[str] = None
    body_text: Optional[str] = ""
    body_html: Optional[str] = ""
    attachments: Optional[List[AttachmentPayload]] = []


def sanitize_filename(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_\-\.]", "_", name)


def convert_image_bytes_to_pdf(img_bytes: bytes, filename: str) -> bytes:
    """Converts a JPEG/PNG/TIFF image into a standardized 1-page PDF document."""
    try:
        # Load image via PIL to verify format & orientation
        pil_img = Image.open(io.BytesIO(img_bytes))
        
        # Convert RGBA/Palette to RGB if necessary
        if pil_img.mode in ("RGBA", "LA", "P"):
            rgb_img = Image.new("RGB", pil_img.size, (255, 255, 255))
            if pil_img.mode == "P":
                pil_img = pil_img.convert("RGBA")
            rgb_img.paste(pil_img, mask=pil_img.split()[-1] if pil_img.mode == "RGBA" else None)
            pil_img = rgb_img

        output_io = io.BytesIO()
        pil_img.save(output_io, format="JPEG", quality=90)
        jpeg_data = output_io.getvalue()

        doc = fitz.open()
        img_pdf = fitz.open("jpeg", jpeg_data)
        rect = img_pdf[0].rect
        pdf_bytes = img_pdf.convert_to_pdf()
        img_pdf_doc = fitz.open("pdf", pdf_bytes)

        page = doc.new_page(width=rect.width, height=rect.height)
        page.show_pdf_page(rect, img_pdf_doc, 0)
        return doc.tobytes()
    except Exception as e:
        print(f"[WARN] Failed to convert image {filename} to PDF: {e}")
        # Return empty bytes on failure
        return b""


def create_email_slip_pdf(subject: str, sender: str, received_date: str, body_text: str, links: List[str]) -> bytes:
    """Generates a standardized 'Email Invoice Voucher' PDF for body-only or link submissions."""
    doc = fitz.open()
    page = doc.new_page(width=612, height=792)  # US Letter size

    # Header Banner
    page.draw_rect(fitz.Rect(40, 40, 572, 85), color=(0.12, 0.45, 0.75), fill=(0.12, 0.45, 0.75))
    page.insert_text((55, 68), "INCOMING EMAIL INVOICE / VOUCHER", fontsize=14, color=(1, 1, 1))

    # Sender & Metadata Box
    page.draw_rect(fitz.Rect(40, 95, 572, 175), color=(0.85, 0.85, 0.85), fill=(0.96, 0.96, 0.96))
    page.insert_text((50, 115), f"Sender: {sender}", fontsize=10, color=(0.2, 0.2, 0.2))
    page.insert_text((50, 132), f"Subject: {subject}", fontsize=10, color=(0.2, 0.2, 0.2))
    page.insert_text((50, 149), f"Date Received: {received_date}", fontsize=10, color=(0.2, 0.2, 0.2))
    if links:
        page.insert_text((50, 166), f"Embedded External Links: {len(links)} link(s) found", fontsize=9, color=(0.1, 0.4, 0.7))

    # Email Body Content
    page.insert_text((40, 195), "EMAIL MESSAGE CONTENT:", fontsize=11, color=(0.1, 0.1, 0.1))
    text_rect = fitz.Rect(40, 205, 572, 740)
    page.insert_textbox(text_rect, body_text or "(No body text provided)", fontsize=10, color=(0.15, 0.15, 0.15))

    return doc.tobytes()


def extract_links_from_text(text: str) -> List[str]:
    """Extracts all external URLs from plain text or HTML."""
    if not text:
        return []
    matches = URL_REGEX.findall(text)
    # Filter out common mailto or tracking icons
    clean_urls = []
    for u in matches:
        if not u.startswith("http"):
            continue
        parsed = urlparse(u)
        if any(skip in parsed.netloc for skip in ["schemas.microsoft.com", "w3.org", "aka.ms"]):
            continue
        clean_urls.append(u)
    return list(dict.fromkeys(clean_urls))


def attempt_download_external_url(url: str) -> Optional[tuple[bytes, str]]:
    """Attempts to download an external file if it points directly to a PDF or image."""
    try:
        resp = requests.get(url, timeout=10.0, headers={"User-Agent": "PayrollApp-InvoiceDownloader/1.0"})
        if resp.status_code == 200:
            content_type = resp.headers.get("content-type", "").lower()
            if "pdf" in content_type or url.lower().endswith(".pdf"):
                return resp.content, "downloaded_invoice.pdf"
            elif any(ext in content_type for ext in ["image/jpeg", "image/png"]):
                return resp.content, "downloaded_invoice.jpg"
    except Exception as e:
        print(f"[WARN] Failed downloading external link {url}: {e}")
    return None


def is_relevant_invoice_email(sender_email: str, subject: str, body_text: str) -> tuple[bool, str]:
    """
    Evaluates whether an incoming email is an invoice/payroll submission:
    - Senders: jaci@partitionplus.com, install@partitionplus.com, or any internal/trusted forwarders
    - Keywords: invoice, invoices, payroll, bill, timesheet, pay period (in subject or body)
    """
    sender_lower = (sender_email or "").lower()
    subject_lower = (subject or "").lower()
    body_lower = (body_text or "").lower()

    # 1. Trusted Internal Senders / Forwarders
    trusted_senders = [
        "jaci@partitionplus.com",
        "install@partitionplus.com",
        "jacki@cfasflooring.com",
        "invoices@cfasflooring.com",
        "accounting@cfasflooring.com"
    ]
    if any(trusted in sender_lower for trusted in trusted_senders):
        return True, f"Trusted sender match ({sender_email})"

    # 2. Targeted Keywords
    keywords = ["invoice", "invoices", "payroll", "timesheet", "pay period", "billing", "bill"]
    for kw in keywords:
        if kw in subject_lower:
            return True, f"Subject keyword match ('{kw}')"
        if kw in body_lower:
            return True, f"Body keyword match ('{kw}')"

    return False, "Not recognized as an invoice email"


def process_inbound_email(payload: InboundEmailWebhookPayload, supabase_client: Any) -> Dict[str, Any]:
    """
    Main normalization entry point:
    1. Filters for invoice relevance (trusted senders or keywords).
    2. Checks for attachments (PDF, images).
    3. Checks for external URLs in body.
    4. Converts images or email body into normalized PDF documents.
    5. Uploads to Supabase storage ('invoices' bucket).
    6. Inserts into 'subcontractor_invoices' table with 'pending' status for HR review.
    """
    sender_email = payload.from_email or "unknown@sender.com"
    sender_name = payload.from_name or sender_email.split("@")[0]
    subject = payload.subject or "Invoice Submission"
    received_at = payload.received_at or datetime.datetime.now(datetime.timezone.utc).isoformat()
    raw_body = payload.body_text or ""

    # Relevance Filter Check
    is_relevant, reason = is_relevant_invoice_email(sender_email, subject, raw_body)
    if not is_relevant:
        print(f"[IGNORE] Skipping non-invoice email from {sender_email} (Subject: '{subject}'): {reason}")
        return {
            "status": "ignored",
            "message": f"Email skipped: {reason}",
            "invoices": []
        }
    
    print(f"[ACCEPTED] Processing invoice email from {sender_email} (Subject: '{subject}'): {reason}")
    
    # Extract links
    combined_body = f"{raw_body}\n{payload.body_html or ''}"
    links = extract_links_from_text(combined_body)

    # Fast heuristics for initial job code and amount extraction from text
    searchable_text = f"{subject} {raw_body}"
    job_match = JOB_REGEX.search(searchable_text)
    job_number = job_match.group(0).upper().replace(" ", "-") if job_match else "PENDING-TAG"
    
    dollar_match = DOLLAR_REGEX.search(searchable_text)
    amount = float(dollar_match.group(1).replace(",", "")) if dollar_match else 0.0

    processed_documents = []

    # 1. Process explicit attachments
    if payload.attachments:
        for att in payload.attachments:
            att_name = sanitize_filename(att.name or "attachment.pdf")
            try:
                file_bytes = base64.b64decode(att.contentBytes)
            except Exception as b64_err:
                print(f"[WARN] Could not decode attachment {att_name}: {b64_err}")
                continue

            content_type = (att.contentType or "").lower()
            final_bytes = file_bytes
            final_filename = att_name

            # Check if image needs conversion to PDF
            if any(ext in att_name.lower() for ext in [".png", ".jpg", ".jpeg", ".tiff"]) or "image" in content_type:
                pdf_converted = convert_image_bytes_to_pdf(file_bytes, att_name)
                if pdf_converted:
                    final_bytes = pdf_converted
                    final_filename = f"{os.path.splitext(att_name)[0]}_converted.pdf"

            processed_documents.append({
                "type": "attachment",
                "filename": final_filename,
                "bytes": final_bytes,
                "notes": f"Ingested from attachment: {att_name}"
            })

    # 2. Check for downloadable external links if no direct attachments
    if not processed_documents and links:
        for link in links:
            dl_res = attempt_download_external_url(link)
            if dl_res:
                dl_bytes, dl_name = dl_res
                if dl_name.endswith(".jpg"):
                    pdf_converted = convert_image_bytes_to_pdf(dl_bytes, dl_name)
                    if pdf_converted:
                        dl_bytes = pdf_converted
                        dl_name = "downloaded_invoice.pdf"
                processed_documents.append({
                    "type": "downloaded_link",
                    "filename": dl_name,
                    "bytes": dl_bytes,
                    "notes": f"Downloaded from URL: {link}"
                })
                break

    # 3. If still no document (e.g. invoice was typed directly in email body or protected URL link)
    if not processed_documents:
        email_slip_pdf = create_email_slip_pdf(subject, f"{sender_name} <{sender_email}>", received_at, raw_body, links)
        processed_documents.append({
            "type": "email_slip",
            "filename": f"Email_Invoice_{sanitize_filename(sender_name)}_{datetime.date.today()}.pdf",
            "bytes": email_slip_pdf,
            "notes": f"Generated from email body text. Links found: {', '.join(links) if links else 'None'}"
        })

    # Save each document to Supabase Storage & Subcontractor Invoices
    created_invoices = []
    for doc_item in processed_documents:
        file_bytes = doc_item["bytes"]
        file_name = doc_item["filename"]
        unique_file_path = f"email_ingest/{uuid.uuid4().hex[:8]}_{file_name}"

        # Upload to Supabase Storage ('invoices' bucket)
        file_url = None
        try:
            upload_res = supabase_client.storage.from_("invoices").upload(
                path=unique_file_path,
                file=file_bytes,
                file_options={"content-type": "application/pdf", "upsert": "true"}
            )
            # Generate public or signed URL
            public_url_res = supabase_client.storage.from_("invoices").get_public_url(unique_file_path)
            file_url = public_url_res if isinstance(public_url_res, str) else public_url_res.get("publicUrl")
        except Exception as storage_err:
            print(f"[WARN] Supabase storage upload failed for {file_name}: {storage_err}")

        # Insert record into subcontractor_invoices
        invoice_number = f"INV-{uuid.uuid4().hex[:6].upper()}"
        inv_payload = {
            "invoice_number": invoice_number,
            "contractor_name": sender_name,
            "job_number": job_number,
            "job_name": f"Project for {job_number}",
            "work_description": (raw_body[:250] + "...") if len(raw_body) > 250 else (raw_body or "Subcontractor invoice received via email"),
            "amount": amount,
            "status": "pending",
            "file_name": file_name,
            "file_url": file_url,
            "file_type": "application/pdf",
            "uploaded_by": f"Power Automate ({sender_email})",
            "uploaded_at": received_at,
            "is_certified_payroll": False,
            "notes": f"{doc_item['notes']}. Subject: {subject}"
        }

        try:
            db_res = supabase_client.table("subcontractor_invoices").insert(inv_payload).execute()
            if db_res.data:
                created_invoices.append(db_res.data[0])
            else:
                created_invoices.append(inv_payload)
        except Exception as db_err:
            print(f"[ERR] Error inserting subcontractor invoice: {db_err}")
            created_invoices.append(inv_payload)

    return {
        "status": "success",
        "message": f"Successfully ingested {len(created_invoices)} invoice(s) from email '{subject}'",
        "invoices": created_invoices
    }
