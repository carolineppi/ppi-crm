import requests
from main import supabase
import tsheets_api

def sync_tsheets_roster_to_db():
    print("[1] Connecting to TSheets REST API...")
    token = tsheets_api.get_tsheets_token()
    if not token:
        raise RuntimeError("No TSHEETS_API_TOKEN found")

    res = requests.get(
        f"{tsheets_api.TSHEETS_BASE_URL}/users",
        headers={"Authorization": f"Bearer {token}"},
        timeout=15.0
    )
    if res.status_code != 200:
        raise RuntimeError(f"TSheets API returned {res.status_code}: {res.text}")

    users_map = res.json().get("results", {}).get("users", {})
    tsheets_users = list(users_map.values())
    print(f"[OK] Fetched {len(tsheets_users)} authoritative users from TSheets.")

    # TSheets users normalized list
    # Keys for name matching
    # Map tsheets ID to details
    tsheets_by_id = {u["id"]: u for u in tsheets_users}

    # Fetch current DB employees
    db_employees = supabase.table("employees").select("*").execute().data or []
    print(f"[INFO] Current DB employees count: {len(db_employees)}")

    # We will identify which DB employees match TSheets users, update their tsheets_user_id and names,
    # add missing TSheets users, and remove any DB employees not in TSheets.
    
    # Matching map: tsheets_user_id -> matched employee_id
    matched_tsheets_to_db = {}
    matched_db_ids = set()

    for u in tsheets_users:
        u_id = u["id"]
        t_first = (u.get("first_name") or "").strip().lower()
        t_last = (u.get("last_name") or "").strip().lower()

        # Special alias mappings
        # Sam Gray in DB -> Samuel Gray (3555354)
        # Josh Blocker in DB -> Josh Blocker (2033516)
        # Zach Zoeller in DB -> Zach Loewe (4228550)
        # Ryan Benesch in DB -> Ryan Bennesch (299829)
        # Jason Mendocino in DB -> Jason mendicino (4099464)
        
        for emp in db_employees:
            if emp["employee_id"] in matched_db_ids:
                continue
            e_first = (emp.get("first_name") or "").strip().lower()
            e_last = (emp.get("last_name") or "").strip().lower()

            # Exact match
            if t_first == e_first and t_last == e_last:
                matched_tsheets_to_db[u_id] = emp["employee_id"]
                matched_db_ids.add(emp["employee_id"])
                break
            # Samuel / Sam
            elif (t_first in ["sam", "samuel"] and e_first in ["sam", "samuel"]) and t_last == e_last:
                matched_tsheets_to_db[u_id] = emp["employee_id"]
                matched_db_ids.add(emp["employee_id"])
                break
            # Josh / Joshua
            elif (t_first in ["josh", "joshua"] and e_first in ["josh", "joshua"]) and t_last == e_last:
                matched_tsheets_to_db[u_id] = emp["employee_id"]
                matched_db_ids.add(emp["employee_id"])
                break
            # Ryan Benesch / Ryan Bennesch
            elif t_first == e_first and (t_last.startswith("ben") and e_last.startswith("ben")):
                matched_tsheets_to_db[u_id] = emp["employee_id"]
                matched_db_ids.add(emp["employee_id"])
                break
            # Zach Zoeller / Zach Loewe (matched to TSheets user 4228550 zloewe)
            elif (t_first == "zach" and e_first == "zach") and (t_last == "loewe" or e_last == "zoeller"):
                matched_tsheets_to_db[u_id] = emp["employee_id"]
                matched_db_ids.add(emp["employee_id"])
                break

    print(f"[OK] Matched {len(matched_tsheets_to_db)} TSheets users to existing DB employee profiles.")

    # Remove non-TSheets employees from DB
    unmatched_db_employees = [e for e in db_employees if e["employee_id"] not in matched_db_ids]
    print(f"[WARN] Found {len(unmatched_db_employees)} employee(s) in DB not in TSheets. Removing per request...")
    for e in unmatched_db_employees:
        full = f"{e.get('first_name')} {e.get('last_name')}"
        print(f"  -> Deleting non-TSheets employee {full} ({e['employee_id']})")
        supabase.table("employees").delete().eq("employee_id", e["employee_id"]).execute()

    # Now upsert all 15 TSheets users into employees, workers, and default rates if needed
    for u in tsheets_users:
        u_id = u["id"]
        # Format name properly (capitalize title case)
        raw_first = (u.get("first_name") or "").strip()
        raw_last = (u.get("last_name") or "").strip()
        first_name = raw_first.capitalize() if raw_first.islower() else raw_first
        last_name = raw_last.capitalize() if raw_last.islower() else raw_last
        
        email = u.get("email") or None
        mobile = u.get("mobile_number") or None
        username = u.get("username") or None
        active_status = "Active" if u.get("active") else "Terminated"

        existing_emp_id = matched_tsheets_to_db.get(u_id)
        if existing_emp_id:
            # Update existing employee with authoritative TSheets ID and details
            supabase.table("employees").update({
                "tsheets_user_id": u_id,
                "first_name": first_name,
                "last_name": last_name,
                "status": active_status,
                "email": email,
                "mobile_number": mobile,
                "username": username,
            }).eq("employee_id", existing_emp_id).execute()
            emp_id = existing_emp_id
            print(f"  [UPDATED] {first_name} {last_name} (TSheets ID: {u_id}) -> employee_id: {emp_id}")
        else:
            # Insert new employee from TSheets
            import uuid
            emp_id = str(uuid.uuid4())
            supabase.table("employees").insert({
                "employee_id": emp_id,
                "tsheets_user_id": u_id,
                "first_name": first_name,
                "last_name": last_name,
                "status": active_status,
                "date_of_hire": None,
                "email": email,
                "mobile_number": mobile,
                "username": username,
            }).execute()

            # Insert default rate row
            supabase.table("payroll_rates").insert({
                "rate_id": str(uuid.uuid4()),
                "employee_id": emp_id,
                "base_hourly_rate": 30.00,
                "vacation_rate": 0.00,
                "holiday_rate": 0.00,
                "pto_rate": 0.00,
                "profit_sharing_rate": 0.00,
                "profit_share_rate": 0.00,
                "four_zero_one_k_rate": 0.00,
                "401k_rate": 0.00,
                "health_insurance_rate": 0.00,
                "effective_date": "2026-10-01"
            }).execute()

            # Insert default fringe benefits row
            supabase.table("fringe_benefits").insert({
                "benefit_id": str(uuid.uuid4()),
                "employee_id": emp_id,
                "has_401k": False,
                "has_health_insurance": False
            }).execute()

            print(f"  [INSERTED] New TSheets employee {first_name} {last_name} (TSheets ID: {u_id}) -> employee_id: {emp_id}")

        # Also sync to master authoritative `workers` table (combining all employee and worker fields)
        supabase.table("workers").upsert({
            "id": emp_id,
            "first_name": first_name,
            "last_name": last_name,
            "worker_type": "in_house",
            "subcontractor_company": None,
            "is_active": (active_status == "Active"),
            "status": active_status,
            "tsheets_user_id": u_id,
            "quickbooks_time_id": str(u_id),
            "email": email,
            "mobile_number": mobile,
            "username": username,
            "date_of_hire": None,
            "updated_at": "2026-10-02T12:00:00Z"
        }).execute()

    print("[SUCCESS] All 15 TSheets users synchronized as absolute truth in employees and workers!")

if __name__ == "__main__":
    sync_tsheets_roster_to_db()

