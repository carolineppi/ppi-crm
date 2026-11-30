import io
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
try:
    import pymupdf as fitz
except ImportError:
    try:
        import fitz
    except ImportError:
        fitz = None

MONTHS = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
)
MONTH_PATTERN = r"(?:" + "|".join(MONTHS) + r")"

DATE_REGEX = re.compile(
    rf"({MONTH_PATTERN}\s+\d{{1,2}},\s*\d{{4}})",
    re.IGNORECASE
)

JOB_CODE_REGEX = re.compile(
    r"\b([1-3]\d[\s\-_]?[0-9]{3,5}[\s\-_]*[A-Za-z]{1,4})\b",
    re.IGNORECASE
)

PERIOD_DATES_REGEX = re.compile(
    r"(\d{1,2}/\d{1,2}/\d{2,4})\s*(?:to|[-–—])\s*(\d{1,2}/\d{1,2}/\d{2,4})",
    re.IGNORECASE
)

TIME_REGEX = re.compile(
    r"(\d{1,2}:\d{2}\s*(?:am|pm|AM|PM))",
    re.IGNORECASE
)

def clean_markdown_escapes(text: str) -> str:
    """Removes markdown backslashes, bold markers, and page footers for clean parsing."""
    cleaned = text.replace(r"\-", "-").replace(r"\#", "#").replace(r"\_", "_")
    # Strip TSheets page footers
    cleaned = re.sub(r"Generated for Partition Plus.*$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"Generated for .*?\d{1,2}/\d{1,2}/\d{4}.*$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"Page\s+\d+\s+of\s+\d+", "", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()

def parse_date_to_iso(date_str: str) -> Optional[str]:
    """Converts 'September 14, 2026' or '09/14/2026' to '2026-09-14'."""
    clean = date_str.strip().replace("*", "").replace(",", "")
    parts = clean.split()
    if len(parts) >= 3:
        m_str, d_str, y_str = parts[0], parts[1], parts[2]
        for m_idx, m_name in enumerate(MONTHS, start=1):
            if m_str.lower() == m_name.lower():
                try:
                    d_int = int(d_str)
                    y_int = int(y_str)
                    return f"{y_int:04d}-{m_idx:02d}-{d_int:02d}"
                except ValueError:
                    break
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{2,4})", clean)
    if m:
        mo, da, yr = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if yr < 100:
            yr += 2000
        return f"{yr:04d}-{mo:02d}-{da:02d}"
    return None

def extract_job_details(raw_desc: str) -> Dict[str, Any]:
    """
    Extracts job number, job name, contractor, location, and certified payroll flag
    from a TSheets job description string.
    Example: 'CP - 26-0341RB - CMS BACK ON CAMPUS PHASE 4 - DuBois - WOODLAWN, Maryland'
    """
    desc = clean_markdown_escapes(raw_desc).strip()
    is_certified = bool(re.search(r"\bCP\b", desc, re.IGNORECASE))
    is_warehouse = bool(re.search(r"\bWAREHOUSE\b", desc, re.IGNORECASE))
    
    cleaned_desc = re.sub(r"^\s*CP\s*[\-\:]\s*", "", desc, flags=re.IGNORECASE).strip()
    
    job_code = None
    jm = JOB_CODE_REGEX.search(cleaned_desc)
    if jm:
        job_code = jm.group(1).upper()
        if "-" not in job_code and len(job_code) >= 6:
            job_code = job_code[:2] + "-" + job_code[2:]
            
    notes = ""
    notes_match = re.search(r"\bNOTES\s*:\s*(.+)", desc, re.IGNORECASE)
    if notes_match:
        notes = notes_match.group(1).strip()
        desc_before_notes = desc[:notes_match.start()].strip()
    else:
        desc_before_notes = desc
        
    parts = [p.strip() for p in re.split(r"\s+-\s+", desc_before_notes) if p.strip()]
    job_name = ""
    general_contractor = ""
    location = ""
    
    if is_warehouse:
        job_name = "Warehouse / Shop"
        job_code = "WAREHOUSE"
    elif parts:
        remaining_parts = []
        for p in parts:
            if JOB_CODE_REGEX.search(p) or p.upper() == "CP":
                continue
            remaining_parts.append(p)
            
        if len(remaining_parts) >= 1:
            job_name = remaining_parts[0]
        if len(remaining_parts) >= 2:
            general_contractor = remaining_parts[1]
        if len(remaining_parts) >= 3:
            location = " - ".join(remaining_parts[2:])
            
    return {
        "job_code": job_code,
        "job_name": job_name or ("Warehouse" if is_warehouse else (job_code or "Unknown Job")),
        "general_contractor": general_contractor,
        "location": location,
        "is_certified": is_certified,
        "is_warehouse": is_warehouse,
        "notes": notes,
        "raw_description": desc,
    }

def extract_pdf_lines_spatially(doc) -> List[str]:
    """
    Extracts text from PDF by grouping words that share the same horizontal baseline (y-coordinate).
    This reconstructs multi-column tables (Time In, Time Out, Duration, Job Description)
    into contiguous, readable single-line strings.
    """
    all_reconstructed_lines = []
    y_tolerance = 4.0  # Vertical coordinate tolerance in points

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        words = page.get_text("words")
        if not words:
            # Fallback to plain text if words not available
            txt = page.get_text("text")
            all_reconstructed_lines.extend(txt.splitlines())
            continue

        # Sort words primarily by top position (y0), then horizontal position (x0)
        # Using a bucketed y coordinate to group words on the same line
        words.sort(key=lambda w: (round(w[1] / y_tolerance), w[0]))

        current_bucket = None
        current_line_words = []

        for w in words:
            # w: (x0, y0, x1, y1, word_text, block_no, line_no, word_no)
            y_mid = (w[1] + w[3]) / 2.0
            bucket = round(y_mid / y_tolerance)

            if current_bucket is None or abs(bucket - current_bucket) <= 1:
                if current_bucket is None:
                    current_bucket = bucket
                current_line_words.append(w)
            else:
                # Flush previous line sorted by x0
                current_line_words.sort(key=lambda x: x[0])
                line_str = " ".join(x[4] for x in current_line_words).strip()
                if line_str:
                    all_reconstructed_lines.append(line_str)
                current_bucket = bucket
                current_line_words = [w]

        if current_line_words:
            current_line_words.sort(key=lambda x: x[0])
            line_str = " ".join(x[4] for x in current_line_words).strip()
            if line_str:
                all_reconstructed_lines.append(line_str)

    return all_reconstructed_lines

def parse_tsheets_text(text: str, master_jobs: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """
    Parses TSheets markdown or plaintext timesheet export into structured employee records,
    shift logs, and certified payroll summaries.
    Handles single-line headers, multi-line headers, and flexible date range formats.
    """
    master_lookup = {}
    if master_jobs:
        for j in master_jobs:
            num = (j.get("job_number") or j.get("code") or "").strip().upper()
            if num:
                master_lookup[num] = j
                clean_num = re.sub(r"[^A-Za-z0-9]", "", num)
                master_lookup[clean_num] = j

    # Filter out empty lines upfront to simplify lookahead
    raw_lines = [clean_markdown_escapes(l) for l in text.splitlines()]
    lines = [l for l in raw_lines if l]
    
    employees: List[Dict[str, Any]] = []
    current_emp: Optional[Dict[str, Any]] = None
    current_date_str: Optional[str] = None
    current_date_iso: Optional[str] = None
    
    idx = 0
    total_lines = len(lines)
    
    while idx < total_lines:
        line = lines[idx]
        idx += 1
        
        # Ignore markdown table formatting lines
        if line.startswith("|") and ("---" in line or "Time out" in line or "Duration" in line):
            continue
            
        # 1. Flexible Employee Header Detection:
        # Case A: "Employee1 09/13/2026 to 09/26/2026" or "John Doe 09/13/2026 - 09/26/2026"
        # Case B: Line 1: "John Doe" or "Employee 1", followed by "09/13/2026 to 09/26/2026" on the next line
        # Case C: Name immediately preceding the "Regular" summary block
        
        emp_name = None
        emp_id = None
        p_start = None
        p_end = None

        period_match = PERIOD_DATES_REGEX.search(line)
        if period_match and not re.search(r"^\d{1,2}:\d{2}", line):
            # Check if name is on the same line before the dates
            name_part = line[:period_match.start()].replace("*", "").replace(":", "").strip()
            clean_name_cand = re.sub(r"^(pay\s*period|dates?|timesheet)\s*", "", name_part, flags=re.IGNORECASE).strip()
            
            p_start = period_match.group(1).strip()
            p_end = period_match.group(2).strip()

            if clean_name_cand:
                # If clean_name_cand is purely numeric ID (e.g. "104231" or "#104231")
                if re.match(r"^#?\d+[\-\s]?\d*$", clean_name_cand):
                    emp_id = clean_name_cand.lstrip("#")
                    # Check ONLY the immediately preceding line (lines[idx - 2]) for an alphabetic employee name,
                    # provided it isn't a shift line, footer, or metadata
                    if (idx - 2) >= 0:
                        cand_prev = lines[idx - 2].replace("*", "").strip()
                        if re.search(r"[A-Za-z]{2,}", cand_prev) and not any(k in cand_prev.lower() for k in ["generated for", "partition plus", "duration", "total hours", "warehouse", "time in", "time out", "page", "regular", "pto", "ot", "dt", "maryland", "virginia", "dc"]):
                            if not re.search(r"\d{1,2}:\d{2}", cand_prev):
                                emp_name = cand_prev
                    if not emp_name:
                        emp_name = f"Employee {emp_id}"
                else:
                    # Name is present; check if it also contains an ID
                    m_id = re.search(r"\b(\d{4,8})\b", clean_name_cand)
                    if m_id:
                        emp_id = m_id.group(1)
                        clean_name = re.sub(r"\b\d{4,8}\b", "", clean_name_cand).strip(" -#()")
                        emp_name = clean_name if len(clean_name) >= 2 else clean_name_cand
                    else:
                        emp_name = clean_name_cand
            else:
                # Dates alone on this line, check ONLY the immediately preceding line for the name
                if (idx - 2) >= 0:
                    cand_prev = lines[idx - 2].replace("*", "").strip()
                    if re.search(r"[A-Za-z]{2,}", cand_prev) and not any(k in cand_prev.lower() for k in ["generated for", "partition plus", "duration", "total hours", "warehouse", "time in", "time out", "page", "regular", "pto", "ot", "dt", "maryland", "virginia", "dc"]):
                        if not re.search(r"\d{1,2}:\d{2}", cand_prev):
                            emp_name = cand_prev
                if not emp_name:
                    emp_name = f"Employee {len(employees) + 1}"

        # Case C: Check if current line is an employee identifier followed immediately by "Regular" block
        if not emp_name and idx < total_lines:
            nxt_line = lines[idx].replace("*", "").strip()
            if re.match(r"^Regular\b", nxt_line, re.IGNORECASE):
                cand_line = line.replace("*", "").strip()
                pm = PERIOD_DATES_REGEX.search(cand_line)
                if pm:
                    p_start = pm.group(1).strip()
                    p_end = pm.group(2).strip()
                    clean_c = cand_line[:pm.start()].strip()
                    if re.match(r"^#?\d+[\-\s]?\d*$", clean_c):
                        emp_id = clean_c.lstrip("#")
                        emp_name = f"Employee {emp_id}"
                    else:
                        emp_name = clean_c or f"Employee {len(employees) + 1}"
                elif len(cand_line) >= 2 and not any(k in cand_line.lower() for k in ["total hours", "time in", "duration", "partition plus", "regular", "pto", "ot", "dt", "generated for"]):
                    if re.match(r"^#?\d+[\-\s]?\d*$", cand_line):
                        emp_id = cand_line.lstrip("#")
                        emp_name = f"Employee {emp_id}"
                    else:
                        emp_name = cand_line

        if emp_name:
            if current_emp:
                employees.append(current_emp)
                
            current_emp = {
                "employee_name": emp_name,
                "employee_id": emp_id,
                "pay_period_start": p_start or "09/13/2026",
                "pay_period_end": p_end or "09/26/2026",
                "summary": {
                    "regular_hours": 0.0,
                    "pto_hours": 0.0,
                    "ot_hours": 0.0,
                    "dt_hours": 0.0,
                    "total_hours": 0.0,
                },
                "shifts": [],
            }
            current_date_str = None
            current_date_iso = None
            continue
            
        if not current_emp:
            # Fallback: if we haven't matched an employee header yet but encountered a shift or Regular block,
            # initialize a default employee so lines are never dropped!
            if re.match(r"^Regular\b", line.replace("*", "").strip(), re.IGNORECASE) or TIME_REGEX.search(line):
                current_emp = {
                    "employee_name": f"Employee {len(employees) + 1}",
                    "pay_period_start": "09/13/2026",
                    "pay_period_end": "09/26/2026",
                    "summary": {
                        "regular_hours": 0.0,
                        "pto_hours": 0.0,
                        "ot_hours": 0.0,
                        "dt_hours": 0.0,
                        "total_hours": 0.0,
                    },
                    "shifts": [],
                }
            else:
                continue
            
        # 2. Check for Summary Block: Regular, PTO, OT, DT, Total Hours
        clean_line = line.replace("*", "").strip()
        if re.match(r"^Regular\b", clean_line, re.IGNORECASE):
            m = re.search(r"Regular\s+(\d+(?:\.\d+)?)", clean_line, re.IGNORECASE)
            if m:
                current_emp["summary"]["regular_hours"] = float(m.group(1))
            elif idx < total_lines:
                nxt = lines[idx].replace("*", "").strip()
                if re.match(r"^\d+(?:\.\d+)?$", nxt):
                    current_emp["summary"]["regular_hours"] = float(nxt)
                    idx += 1
            continue
            
        if re.match(r"^PTO\b", clean_line, re.IGNORECASE):
            m = re.search(r"PTO\s+(\d+(?:\.\d+)?)", clean_line, re.IGNORECASE)
            if m:
                current_emp["summary"]["pto_hours"] = float(m.group(1))
            elif idx < total_lines:
                nxt = lines[idx].replace("*", "").strip()
                if re.match(r"^\d+(?:\.\d+)?$", nxt):
                    current_emp["summary"]["pto_hours"] = float(nxt)
                    idx += 1
            continue
            
        if re.match(r"^OT\b", clean_line, re.IGNORECASE):
            m = re.search(r"OT\s+(\d+(?:\.\d+)?)", clean_line, re.IGNORECASE)
            if m:
                current_emp["summary"]["ot_hours"] = float(m.group(1))
            elif idx < total_lines:
                nxt = lines[idx].replace("*", "").strip()
                if re.match(r"^\d+(?:\.\d+)?$", nxt):
                    current_emp["summary"]["ot_hours"] = float(nxt)
                    idx += 1
            continue
            
        if re.match(r"^DT\b", clean_line, re.IGNORECASE):
            m = re.search(r"DT\s+(\d+(?:\.\d+)?)", clean_line, re.IGNORECASE)
            if m:
                current_emp["summary"]["dt_hours"] = float(m.group(1))
            elif idx < total_lines:
                nxt = lines[idx].replace("*", "").strip()
                if re.match(r"^\d+(?:\.\d+)?$", nxt):
                    current_emp["summary"]["dt_hours"] = float(nxt)
                    idx += 1
            continue
            
        if re.match(r"^Total Hours\b", clean_line, re.IGNORECASE):
            m = re.search(r"Total Hours\s+(\d+(?:\.\d+)?)", clean_line, re.IGNORECASE)
            if m:
                current_emp["summary"]["total_hours"] = float(m.group(1))
            elif idx < total_lines:
                nxt = lines[idx].replace("*", "").strip()
                if re.match(r"^\d+(?:\.\d+)?$", nxt):
                    current_emp["summary"]["total_hours"] = float(nxt)
                    idx += 1
            continue
            
        # 3. Check for Date headers: e.g. "**September 14, 2026**"
        date_matches = list(DATE_REGEX.finditer(line))
        if date_matches:
            first_date_str = date_matches[0].group(1)
            current_date_str = first_date_str
            current_date_iso = parse_date_to_iso(first_date_str)
            
            cleaned_of_date = DATE_REGEX.sub("", line).replace("*", "").strip()
            if not re.search(r"\d{1,2}:\d{2}|WAREHOUSE|\bCP\b|[1-3]\d\-[0-9]{4}", cleaned_of_date):
                continue
            line = cleaned_of_date
            
        # 4. Check for Shift Line:
        times = TIME_REGEX.findall(line)
        time_in = times[0] if len(times) >= 1 else None
        time_out = times[1] if len(times) >= 2 else None
        
        duration = None
        raw_desc = None
        
        if time_in and time_out:
            m_dur = re.search(re.escape(time_out) + r"\s+(\d+(?:\.\d{1,2})?)\s*(.*)", line, re.IGNORECASE)
            if m_dur:
                duration = float(m_dur.group(1))
                raw_desc = m_dur.group(2).strip()
            else:
                raw_desc = line
        elif time_in:
            m_dur = re.search(re.escape(time_in) + r"\s+(\d+(?:\.\d{1,2})?)\s*(.*)", line, re.IGNORECASE)
            if m_dur:
                duration = float(m_dur.group(1))
                raw_desc = m_dur.group(2).strip()
            else:
                raw_desc = line
        else:
            clean_dur_line = line.replace("*", "").strip()
            m_dur = re.match(r"^(\d+(?:\.\d{1,2})?)\s+([A-Za-z0-9CP\-\#].*)", clean_dur_line)
            if m_dur and not re.match(r"^\d{1,2}/\d{1,2}/\d{4}", clean_dur_line):
                cand_dur = float(m_dur.group(1))
                cand_desc = m_dur.group(2).strip()
                if any(k in cand_desc for k in ["-", "WAREHOUSE", "CP", "Job"]) or JOB_CODE_REGEX.search(cand_desc):
                    duration = cand_dur
                    raw_desc = cand_desc
                    
        # Check for isolated NOTES line
        if re.search(r"^\s*(\*\*)?NOTES\s*:\s*", line, re.IGNORECASE):
            notes_text = re.sub(r"^\s*(\*\*)?NOTES\s*:\s*", "", line, flags=re.IGNORECASE).replace("*", "").strip()
            if current_emp["shifts"]:
                prev_shift = current_emp["shifts"][-1]
                prev_shift["notes"] = (prev_shift["notes"] + " | " + notes_text).strip(" | ")
            continue
            
        # If we have duration and times but description was pushed to the next line (common in PDFs):
        if duration is not None and (not raw_desc or len(raw_desc) < 3) and idx < total_lines:
            nxt_peek = lines[idx]
            if not TIME_REGEX.search(nxt_peek) and not DATE_REGEX.search(nxt_peek):
                raw_desc = nxt_peek
                idx += 1
            
        if duration is not None and raw_desc:
            peek_idx = idx
            attached_note = ""
            if peek_idx < total_lines and re.search(r"^\s*(\*\*)?NOTES\s*:\s*", lines[peek_idx], re.IGNORECASE):
                attached_note = re.sub(r"^\s*(\*\*)?NOTES\s*:\s*", "", lines[peek_idx], flags=re.IGNORECASE).replace("*", "").strip()
                idx += 1
                
            details = extract_job_details(raw_desc)
            if attached_note:
                details["notes"] = (details["notes"] + " | " + attached_note).strip(" | ")
                
            linked_job = None
            if details["job_code"] and details["job_code"] in master_lookup:
                linked_job = master_lookup[details["job_code"]]
            elif details["job_code"]:
                clean_jc = re.sub(r"[^A-Za-z0-9]", "", details["job_code"])
                if clean_jc in master_lookup:
                    linked_job = master_lookup[clean_jc]
                    
            if linked_job and linked_job.get("is_certified"):
                details["is_certified"] = True
                
            shift_record = {
                "id": f"shift_{len(current_emp['shifts']) + 1}",
                "date": current_date_iso or current_date_str or "Unknown Date",
                "date_display": current_date_str or "Unknown Date",
                "time_in": time_in,
                "time_out": time_out,
                "duration": duration,
                "job_code": details["job_code"],
                "job_name": details["job_name"],
                "general_contractor": details["general_contractor"],
                "location": details["location"],
                "is_certified": details["is_certified"],
                "is_warehouse": details["is_warehouse"],
                "notes": details["notes"],
                "raw_text": line,
                "linked_master_job": linked_job,
            }
            current_emp["shifts"].append(shift_record)

    if current_emp:
        employees.append(current_emp)
        
    for emp in employees:
        shifts = emp["shifts"]
        total_shift_hours = round(sum(s["duration"] for s in shifts), 2)
        total_cp_hours = round(sum(s["duration"] for s in shifts if s["is_certified"]), 2)
        total_std_hours = round(sum(s["duration"] for s in shifts if not s["is_certified"] and not s["is_warehouse"]), 2)
        total_whse_hours = round(sum(s["duration"] for s in shifts if s["is_warehouse"]), 2)
        
        if emp["summary"]["total_hours"] == 0.0:
            emp["summary"]["total_hours"] = total_shift_hours
            
        emp["analytics"] = {
            "total_shift_hours": total_shift_hours,
            "certified_payroll_hours": total_cp_hours,
            "standard_job_hours": total_std_hours,
            "warehouse_hours": total_whse_hours,
            "has_certified_work": total_cp_hours > 0,
            "shift_count": len(shifts),
        }
        
        job_groups: Dict[str, Dict[str, Any]] = {}
        for s in shifts:
            key = s["job_code"] or ("WAREHOUSE" if s["is_warehouse"] else "UNASSIGNED")
            if key not in job_groups:
                job_groups[key] = {
                    "job_code": key,
                    "job_name": s["job_name"],
                    "is_certified": s["is_certified"],
                    "is_warehouse": s["is_warehouse"],
                    "total_hours": 0.0,
                    "dates_worked": [],
                    "notes": [],
                    "shift_count": 0,
                    "linked_master_job": s.get("linked_master_job"),
                }
            job_groups[key]["total_hours"] = round(job_groups[key]["total_hours"] + s["duration"], 2)
            job_groups[key]["shift_count"] += 1
            if s["date_display"] not in job_groups[key]["dates_worked"]:
                job_groups[key]["dates_worked"].append(s["date_display"])
            if s["notes"] and s["notes"] not in job_groups[key]["notes"]:
                job_groups[key]["notes"].append(s["notes"])
                
        emp["job_breakdown"] = list(job_groups.values())

    all_shifts = [s for e in employees for s in e["shifts"]]
    total_file_hours = round(sum(s["duration"] for s in all_shifts), 2)
    total_file_cp_hours = round(sum(s["duration"] for s in all_shifts if s["is_certified"]), 2)
    
    unique_jobs = set()
    for s in all_shifts:
        if s["job_code"]:
            unique_jobs.add(s["job_code"])

    return {
        "status": "success",
        "total_employees": len(employees),
        "total_hours": total_file_hours,
        "total_certified_hours": total_file_cp_hours,
        "unique_job_count": len(unique_jobs),
        "unique_jobs": sorted(list(unique_jobs)),
        "employees": employees,
    }

def parse_tsheets_pdf(pdf_bytes: bytes, master_jobs: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """
    Extracts text and table rows from native TSheets PDF export using precise coordinate geometry.
    TSheets PDFs render 1 employee timecard per page (or set of pages), with:
    - Employee name in the top left corner (x < 250, y < 55)
    - Pay period date range in the top left under the name (x < 250, 50 <= y <= 75)
    - Summary hours box in the top right (Regular, PTO, OT, DT, Total Hours)
    - Chronological date headers (Month Day, Year) with daily total hours
    - Shift rows with Time In, Time Out, Duration, and Job description underneath dates
    - Black redaction handling for anonymized sample documents
    """
    if not fitz:
        raise RuntimeError("PyMuPDF (fitz) is required to parse PDF timesheets.")
        
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    
    master_lookup = {}
    if master_jobs:
        for j in master_jobs:
            num = (j.get("job_number") or j.get("code") or "").strip().upper()
            if num:
                master_lookup[num] = j
                clean_num = re.sub(r"[^A-Za-z0-9]", "", num)
                master_lookup[clean_num] = j

    employees: List[Dict[str, Any]] = []

    for p_no in range(len(doc)):
        page = doc[p_no]
        words = page.get_text("words")
        drawings = page.get_drawings()
        black_rects = [d["rect"] for d in drawings if d.get("fill") == (0.0, 0.0, 0.0) and (d["rect"].y1 - d["rect"].y0) > 3]

        # 1. Employee Name: Top Left (x < 250, y < 55)
        name_words = [w for w in words if w[0] < 250 and w[1] < 55]
        name_words.sort(key=lambda w: (w[1], w[0]))
        emp_name = " ".join(w[4] for w in name_words).strip()
        if not emp_name:
            emp_name = f"Employee {p_no + 1}"

        # 2. Pay Period Date Range: Top Left (x < 250, 50 <= y <= 75)
        dr_words = [w for w in words if 50 <= w[1] <= 75 and w[0] < 250]
        dr_words.sort(key=lambda w: w[0])
        p_start, p_end = "09/13/2026", "09/26/2026"
        dr_m = re.search(r"(\d{1,2}/\d{1,2}/\d{2,4})\s*(?:to|[-–—])\s*(\d{1,2}/\d{1,2}/\d{2,4})", " ".join(w[4] for w in dr_words))
        if dr_m:
            p_start, p_end = dr_m.group(1), dr_m.group(2)

        # 3. Summary metrics (Regular, PTO, OT, DT, Total Hours)
        reg_val = next((float(w[4]) for w in words if 45 <= w[1] <= 66 and 260 <= w[0] <= 325), 0.0)
        pto_val = next((float(w[4]) for w in words if 45 <= w[1] <= 66 and 330 <= w[0] <= 385), 0.0)
        ot_val = next((float(w[4]) for w in words if 45 <= w[1] <= 66 and 390 <= w[0] <= 445), 0.0)
        dt_val = next((float(w[4]) for w in words if 45 <= w[1] <= 66 and 460 <= w[0] <= 505), 0.0)
        tot_val = next((float(w[4]) for w in words if 45 <= w[1] <= 66 and 520 <= w[0] <= 575), 0.0)

        # 4. Dates Worked Headers: Month Day, Year at x < 80, y > 90
        date_words = [w for w in words if w[1] > 90 and w[0] < 80 and w[4] in MONTHS]
        date_headers = []
        for w in date_words:
            dh_words = [dw for dw in words if abs(dw[1] - w[1]) < 4 and dw[0] < 200]
            dh_words.sort(key=lambda dw: dw[0])
            dh_str = " ".join(dw[4] for dw in dh_words)
            dur_w = [dw for dw in words if abs(dw[1] - w[1]) < 4 and dw[0] > 500]
            day_dur = float(dur_w[0][4]) if dur_w else 0.0
            date_headers.append({"y": w[1], "date_str": dh_str, "day_total": day_dur})
        date_headers.sort(key=lambda d: d["y"])

        # 5. Extract shifts under each date header
        shifts: List[Dict[str, Any]] = []
        for d_idx, dh in enumerate(date_headers):
            y_start = dh["y"] + 10
            y_end = date_headers[d_idx + 1]["y"] - 5 if d_idx + 1 < len(date_headers) else 750.0

            # Shifts begin either with a Time In (am/pm at x < 100) or duration anchor (at x in 200-250)
            row_anchors = [w for w in words if y_start <= w[1] < y_end and (
                (w[0] < 100 and ("am" in w[4].lower() or "pm" in w[4].lower())) or
                (200 <= w[0] <= 250 and "." in w[4] and re.match(r"^\d+\.\d{2}$", w[4]))
            )]

            anchor_ys = []
            for ra in row_anchors:
                if not any(abs(ra[1] - ay) < 5 for ay in anchor_ys):
                    anchor_ys.append(ra[1])
            anchor_ys.sort()

            # If no anchor found but day total hours exist (e.g. non-standard lines)
            if not anchor_ys and dh["day_total"] > 0:
                anchor_ys = [y_start]

            for ay_idx, ay in enumerate(anchor_ys):
                next_ay = anchor_ys[ay_idx + 1] if ay_idx + 1 < len(anchor_ys) else y_end
                shift_words = [w for w in words if (ay - 5) <= w[1] < next_ay and w[0] < 570]

                time_ins = [w[4] for w in shift_words if w[0] < 100 and ("am" in w[4].lower() or "pm" in w[4].lower())]
                time_outs = [w[4] for w in shift_words if 110 <= w[0] < 190 and ("am" in w[4].lower() or "pm" in w[4].lower())]
                durs = [float(w[4]) for w in shift_words if 200 <= w[0] <= 250 and re.match(r"^\d+\.\d{2}$", w[4])]

                t_in = time_ins[0] if time_ins else None
                t_out = time_outs[0] if time_outs else None
                dur = durs[0] if durs else (dh["day_total"] if len(anchor_ys) == 1 else 0.0)

                # Job description words:
                # Text at x >= 270, plus any non-time words
                desc_words = [w for w in shift_words if w[0] >= 270 or (w[0] < 200 and not ("am" in w[4].lower() or "pm" in w[4].lower()))]
                desc_words.sort(key=lambda w: (round(w[1] / 5) * 5, w[0]))
                desc_str = " ".join(w[4] for w in desc_words).strip()

                # Check if this shift had a redaction box over its job name
                shift_redacts = [r for r in black_rects if (ay - 5) <= r.y0 < next_ay and r.x0 >= 300]
                if shift_redacts and (not desc_str or len(desc_str) < 5 or desc_str.startswith("Maryland") or desc_str.startswith("-") or desc_str.startswith("Turner")):
                    desc_str = ("[Redacted Job] - " + desc_str).strip(" -")

                job_details = extract_job_details(desc_str)

                # Link to master jobs if job code matches
                linked_job = None
                if job_details["job_code"] and job_details["job_code"] in master_lookup:
                    linked_job = master_lookup[job_details["job_code"]]
                elif job_details["job_code"]:
                    clean_jc = re.sub(r"[^A-Za-z0-9]", "", job_details["job_code"])
                    if clean_jc in master_lookup:
                        linked_job = master_lookup[clean_jc]

                if linked_job and linked_job.get("is_certified"):
                    job_details["is_certified"] = True

                shifts.append({
                    "id": f"shift_{len(shifts) + 1}",
                    "date": parse_date_to_iso(dh["date_str"]) or dh["date_str"],
                    "date_display": dh["date_str"],
                    "time_in": t_in,
                    "time_out": t_out,
                    "duration": dur,
                    "job_code": job_details["job_code"],
                    "job_name": job_details["job_name"],
                    "general_contractor": job_details["general_contractor"],
                    "location": job_details["location"],
                    "is_certified": job_details["is_certified"],
                    "is_warehouse": job_details["is_warehouse"],
                    "notes": job_details["notes"],
                    "raw_text": desc_str,
                    "linked_master_job": linked_job,
                })

        emp_record = {
            "employee_name": emp_name,
            "employee_id": None,
            "pay_period_start": p_start,
            "pay_period_end": p_end,
            "summary": {
                "regular_hours": reg_val,
                "pto_hours": pto_val,
                "ot_hours": ot_val,
                "dt_hours": dt_val,
                "total_hours": tot_val or round(sum(s["duration"] for s in shifts), 2),
            },
            "shifts": shifts,
        }

        # Calculate analytics & job breakdowns
        total_shift_hours = round(sum(s["duration"] for s in shifts), 2)
        total_cp_hours = round(sum(s["duration"] for s in shifts if s["is_certified"]), 2)
        total_std_hours = round(sum(s["duration"] for s in shifts if not s["is_certified"] and not s["is_warehouse"]), 2)
        total_whse_hours = round(sum(s["duration"] for s in shifts if s["is_warehouse"]), 2)

        emp_record["analytics"] = {
            "total_shift_hours": total_shift_hours,
            "certified_payroll_hours": total_cp_hours,
            "standard_job_hours": total_std_hours,
            "warehouse_hours": total_whse_hours,
            "has_certified_work": total_cp_hours > 0,
            "shift_count": len(shifts),
        }

        job_groups: Dict[str, Dict[str, Any]] = {}
        for s in shifts:
            key = s["job_code"] or ("WAREHOUSE" if s["is_warehouse"] else "UNASSIGNED")
            if key not in job_groups:
                job_groups[key] = {
                    "job_code": key,
                    "job_name": s["job_name"],
                    "is_certified": s["is_certified"],
                    "is_warehouse": s["is_warehouse"],
                    "total_hours": 0.0,
                    "dates_worked": [],
                    "notes": [],
                    "shift_count": 0,
                    "linked_master_job": s.get("linked_master_job"),
                }
            job_groups[key]["total_hours"] = round(job_groups[key]["total_hours"] + s["duration"], 2)
            job_groups[key]["shift_count"] += 1
            if s["date_display"] not in job_groups[key]["dates_worked"]:
                job_groups[key]["dates_worked"].append(s["date_display"])
            if s["notes"] and s["notes"] not in job_groups[key]["notes"]:
                job_groups[key]["notes"].append(s["notes"])

        emp_record["job_breakdown"] = list(job_groups.values())
        employees.append(emp_record)

    all_shifts = [s for e in employees for s in e["shifts"]]
    total_file_hours = round(sum(s["duration"] for s in all_shifts), 2)
    total_file_cp_hours = round(sum(s["duration"] for s in all_shifts if s["is_certified"]), 2)

    unique_jobs = set()
    for s in all_shifts:
        if s["job_code"]:
            unique_jobs.add(s["job_code"])

    return {
        "status": "success",
        "total_employees": len(employees),
        "total_hours": total_file_hours,
        "total_certified_hours": total_file_cp_hours,
        "unique_job_count": len(unique_jobs),
        "unique_jobs": sorted(list(unique_jobs)),
        "employees": employees,
    }

