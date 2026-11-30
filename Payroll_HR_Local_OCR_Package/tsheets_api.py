"""
tsheets_api.py
Direct integration client for the QuickBooks Time / TSheets REST API.
Pulls real-time timesheets, employee rosters, and project job codes directly without manual file uploads.
"""

import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env.local")
load_dotenv(BASE_DIR.parent / ".env.local")
load_dotenv(BASE_DIR.parent / "frontend" / ".env.local")

TSHEETS_BASE_URL = os.getenv("TSHEETS_BASE_URL", "https://rest.tsheets.com/api/v1")

def get_tsheets_token() -> Optional[str]:
    """Retrieves the configured TSheets Bearer token from environment variables."""
    token = os.getenv("TSHEETS_API_TOKEN")
    if token and token.startswith("Bearer "):
        token = token.replace("Bearer ", "").strip()
    return token

def test_tsheets_connection() -> Dict[str, Any]:
    """Verifies that the API token connects successfully to TSheets."""
    token = get_tsheets_token()
    if not token:
        return {
            "status": "error",
            "connected": False,
            "message": "Missing TSHEETS_API_TOKEN in environment configuration."
        }
    try:
        res = requests.get(
            f"{TSHEETS_BASE_URL}/current_user",
            headers={"Authorization": f"Bearer {token}"},
            timeout=10.0
        )
        if res.status_code == 200:
            data = res.json()
            user_dict = list(data.get("results", {}).get("users", {}).values())
            company_name = user_dict[0].get("company_name", "Partition Plus Inc") if user_dict else "QuickBooks Time"
            user_name = f"{user_dict[0].get('first_name', '')} {user_dict[0].get('last_name', '')}".strip() if user_dict else "Authorized User"
            return {
                "status": "success",
                "connected": True,
                "company_name": company_name,
                "authenticated_user": user_name,
                "message": f"Successfully connected to {company_name} ({user_name})."
            }
        else:
            return {
                "status": "error",
                "connected": False,
                "message": f"TSheets returned status {res.status_code}: {res.text[:200]}"
            }
    except Exception as e:
        return {
            "status": "error",
            "connected": False,
            "message": f"Connection error: {str(e)}"
        }

def fetch_tsheets_live_data(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    master_jobs: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    Pulls live timesheet records from TSheets within the specified date range.
    Converts and normalizes records into the standard employee timecard, shift logs,
    and job breakdowns schema used across the CFAS Certified Payroll platform.
    """
    token = get_tsheets_token()
    if not token:
        raise RuntimeError("TSHEETS_API_TOKEN is not configured in .env.local")

    # Default to current or previous 7-day period if dates not provided
    if not start_date:
        today = datetime.now()
        # Default to previous Monday or 14 days ago
        start_date = (today - timedelta(days=14)).strftime("%Y-%m-%d")
    if not end_date:
        end_date = datetime.now().strftime("%Y-%m-%d")

    params = {
        "start_date": start_date,
        "end_date": end_date,
        "supplemental_data": "yes",
    }

    res = requests.get(
        f"{TSHEETS_BASE_URL}/timesheets",
        headers={"Authorization": f"Bearer {token}"},
        params=params,
        timeout=15.0
    )

    if res.status_code != 200:
        raise RuntimeError(f"TSheets API returned {res.status_code}: {res.text[:300]}")

    payload = res.json()
    raw_timesheets = list(payload.get("results", {}).get("timesheets", {}).values())
    users_map = payload.get("supplemental_data", {}).get("users", {})
    jobcodes_map = payload.get("supplemental_data", {}).get("jobcodes", {})

    # Build Master Jobs lookup for code matching
    jobs_by_clean_code = {}
    if master_jobs:
        for mj in master_jobs:
            num = (mj.get("job_number") or mj.get("code") or "").strip().upper()
            if num:
                clean_num = re.sub(r"[^A-Za-z0-9]", "", num)
                jobs_by_clean_code[clean_num] = mj

    # Group timesheet records by user
    user_timesheets: Dict[str, List[Dict[str, Any]]] = {}
    for ts in raw_timesheets:
        u_id = str(ts.get("user_id"))
        if u_id not in user_timesheets:
            user_timesheets[u_id] = []
        user_timesheets[u_id].append(ts)

    employees_result = []
    total_hours_sum = 0.0
    total_cp_hours_sum = 0.0
    all_unique_jobs = set()

    for u_id, shifts in user_timesheets.items():
        user_info = users_map.get(u_id, {})
        first_name = (user_info.get("first_name") or "").strip()
        last_name = (user_info.get("last_name") or "").strip()
        emp_name = f"{first_name} {last_name}".strip() or f"User {u_id}"

        emp_reg_hours = 0.0
        emp_ot_hours = 0.0
        emp_cp_hours = 0.0
        emp_standard_hours = 0.0
        emp_wh_hours = 0.0

        shift_records = []
        job_breakdown_map: Dict[str, Dict[str, Any]] = {}

        # Sort shifts chronologically
        shifts_sorted = sorted(shifts, key=lambda s: s.get("start") or s.get("date") or "")

        for s_idx, s in enumerate(shifts_sorted):
            # Duration in seconds -> hours
            duration_secs = float(s.get("duration") or 0.0)
            hours = round(duration_secs / 3600.0, 2)
            if hours <= 0:
                continue

            jcode_id = str(s.get("jobcode_id"))
            jobcode_info = jobcodes_map.get(jcode_id, {})
            raw_job_name = jobcode_info.get("name") or "Standard Work"
            
            # Check certified payroll flag
            is_cp = "CP -" in raw_job_name or "CERTIFIED" in raw_job_name.upper() or "PW " in raw_job_name
            is_wh = "WAREHOUSE" in raw_job_name.upper() or "SHOP" in raw_job_name.upper()

            # Extract job code (e.g. 25-0104KC, 26-0843RB)
            code_match = re.search(r"\b([1-3]\d[\s\-_]?[0-9]{3,5}[\s\-_]*[A-Za-z]{1,4})\b", raw_job_name)
            detected_code = code_match.group(1).replace(" ", "-") if code_match else None

            # Link with Master Job in Supabase if match exists
            linked_job = None
            if detected_code:
                clean_det = re.sub(r"[^A-Za-z0-9]", "", detected_code).upper()
                linked_job = jobs_by_clean_code.get(clean_det)
                all_unique_jobs.add(detected_code)
            else:
                all_unique_jobs.add(raw_job_name)

            s_date = s.get("date") or (s.get("start")[:10] if s.get("start") else "")
            
            # Timesheet record representation
            shift_rec = {
                "id": f"ts-{s.get('id', s_idx)}",
                "date": s_date,
                "date_display": s_date,
                "time_in": s.get("start"),
                "time_out": s.get("end"),
                "duration": hours,
                "drive_time": 0.0,
                "job_code": detected_code,
                "job_name": raw_job_name,
                "general_contractor": "",
                "location": s.get("location") or "Jobsite",
                "is_certified": is_cp or (linked_job.get("is_certified") if linked_job else False),
                "is_warehouse": is_wh,
                "notes": s.get("notes") or "",
                "raw_text": f"{s_date} {hours}h - {raw_job_name}",
                "linked_master_job": linked_job
            }
            shift_records.append(shift_rec)

            # Hours accumulation
            emp_reg_hours += hours
            if shift_rec["is_certified"]:
                emp_cp_hours += hours
                total_cp_hours_sum += hours
            elif is_wh:
                emp_wh_hours += hours
            else:
                emp_standard_hours += hours

            total_hours_sum += hours

            # Accumulate in job_breakdown
            breakdown_key = detected_code or raw_job_name
            if breakdown_key not in job_breakdown_map:
                job_breakdown_map[breakdown_key] = {
                    "job_code": detected_code or "GENERAL",
                    "job_name": raw_job_name,
                    "trade_name": "Carpenter",
                    "drive_time": 0.0,
                    "subcontractor_fee_total": 0.0,
                    "is_certified": shift_rec["is_certified"],
                    "is_warehouse": is_wh,
                    "total_hours": 0.0,
                    "dates_worked": [],
                    "notes": [],
                    "shift_count": 0,
                    "linked_master_job": linked_job
                }
            job_breakdown_map[breakdown_key]["total_hours"] = round(job_breakdown_map[breakdown_key]["total_hours"] + hours, 2)
            job_breakdown_map[breakdown_key]["shift_count"] += 1
            if s_date and s_date not in job_breakdown_map[breakdown_key]["dates_worked"]:
                job_breakdown_map[breakdown_key]["dates_worked"].append(s_date)
            if s.get("notes") and s.get("notes") not in job_breakdown_map[breakdown_key]["notes"]:
                job_breakdown_map[breakdown_key]["notes"].append(s.get("notes"))

        # Calculate standard 40h overtime threshold
        calc_reg = min(emp_reg_hours, 40.0)
        calc_ot = max(emp_reg_hours - 40.0, 0.0)

        emp_summary = {
            "regular_hours": round(calc_reg, 2),
            "pto_hours": 0.0,
            "ot_hours": round(calc_ot, 2),
            "dt_hours": 0.0,
            "total_hours": round(emp_reg_hours, 2)
        }

        emp_analytics = {
            "total_shift_hours": round(emp_reg_hours, 2),
            "certified_payroll_hours": round(emp_cp_hours, 2),
            "standard_job_hours": round(emp_standard_hours, 2),
            "warehouse_hours": round(emp_wh_hours, 2),
            "has_certified_work": emp_cp_hours > 0,
            "shift_count": len(shift_records)
        }

        employees_result.append({
            "employee_name": emp_name,
            "employee_id": u_id,
            "pay_period_start": start_date,
            "pay_period_end": end_date,
            "summary": emp_summary,
            "analytics": emp_analytics,
            "shifts": shift_records,
            "job_breakdown": list(job_breakdown_map.values())
        })

    # Sort employees alphabetically
    employees_result.sort(key=lambda e: e["employee_name"])

    return {
        "status": "success",
        "source": "tsheets_live_api",
        "filename": f"TSheets_Direct_Sync_{start_date}_to_{end_date}.json",
        "total_employees": len(employees_result),
        "total_hours": round(total_hours_sum, 2),
        "total_certified_hours": round(total_cp_hours_sum, 2),
        "unique_job_count": len(all_unique_jobs),
        "unique_jobs": sorted(list(all_unique_jobs)),
        "employees": employees_result,
        "date_range": {
            "start": start_date,
            "end": end_date
        }
    }
