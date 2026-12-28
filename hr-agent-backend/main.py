import io
import json
import os
import random
import re
from typing import List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel
from pypdf import PdfReader
from docx import Document
from supabase import create_client, Client

load_dotenv()

from interviews import router as interviews_router, create_interview_if_missing

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("SUPABASE_URL and SUPABASE_KEY must be set in .env")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
ai_client = (
    genai.Client(
        api_key=GEMINI_API_KEY,
        http_options=types.HttpOptions(timeout=20000),  # 20s timeout
    )
    if GEMINI_API_KEY
    else None
)
GEMINI_MODEL = "gemini-3.8-flash"

app = FastAPI(title="Hi-Tech Infraspace HR Automation API")
app.include_router(interviews_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class WhatsAppMessage(BaseModel):
    sender_name: str = "Manager"
    message_text: str


class CandidateScoreRequest(BaseModel):
    name: str
    phone: Optional[str] = ""
    req_code: Optional[str] = ""
    role: str
    required_skills: str
    salary_min: int = 0
    salary_max: int = 0
    expected_ctc: int = 0
    location: str = "Not Specified"
    resume_text: str


def extract_json_from_text(text: str) -> dict:
    text = text.strip()
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if match:
        return json.loads(match.group(0))
    return json.loads(text)


def extract_text_from_file(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    if lower.endswith(".docx"):
        doc = Document(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs)
    return content.decode("utf-8", errors="ignore")


def guess_name_from_text(resume_text: str, fallback_name: str) -> str:
    for line in resume_text.splitlines():
        clean = line.strip()
        if not clean:
            continue
        if len(clean.split()) <= 4 and re.match(r"^[A-Za-z][A-Za-z\s\.]+$", clean):
            lower = clean.lower()
            if lower not in ("resume", "curriculum vitae", "cv", "profile", "contact"):
                return clean
    return fallback_name


def send_telegram_message(chat_id: str, text: str) -> bool:
    if not chat_id or not TELEGRAM_BOT_TOKEN:
        return False
    try:
        httpx.post(
            f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage",
            json={"chat_id": chat_id, "text": text},
            timeout=10.0,
        )
        return True
    except Exception as e:
        print(f"Failed to send Telegram notification: {e}")
        return False


def parse_manpower_message(message_text: str) -> dict:
    if ai_client:
        prompt = f"""
Analyze this message for a civil engineering & infrastructure company (Hi-Tech Infraspace Pvt. Ltd., Rajkot).
Determine if it is a manpower/hiring request.
Return ONLY valid JSON with these exact keys:
{{
  "is_manpower_request": true/false,
  "extracted_data": {{
    "role": "string",
    "positions_count": integer,
    "location": "string (default Head Office)",
    "skills": ["skill1", "skill2"]
  }},
  "reply_suggestion": "string"
}}

Message: "{message_text}"
"""
        try:
            response = ai_client.models.generate_content(
                model=GEMINI_MODEL, contents=prompt
            )
            return extract_json_from_text(response.text)
        except Exception as e:
            print(f"Gemini parse error: {e}")

    lower = message_text.lower()
    is_req = any(k in lower for k in ["need", "require", "hire", "want", "vacancy", "opening"])
    count_match = re.search(r"\b(\d+)\b", message_text)
    count = int(count_match.group(1)) if count_match else 1
    return {
        "is_manpower_request": is_req,
        "extracted_data": {
            "role": message_text if is_req else "",
            "positions_count": count,
            "location": "Rajkot" if "rajkot" in lower else "Head Office",
            "skills": [],
        },
        "reply_suggestion": "Please send a clear manpower request, e.g. 'Need 1 Billing Engineer for Rajkot with AutoCAD skills.'",
    }


def score_resume_with_ai(
    role: str,
    required_skills: str,
    resume_text: str,
    expected_ctc: int = 0,
    salary_min: int = 0,
    salary_max: int = 0,
    location: str = "Not Specified",
    fallback_name: str = "Candidate",
) -> dict:
    if ai_client:
        prompt = f"""
You are an HR screening assistant for Hi-Tech Infraspace Pvt. Ltd.
Evaluate the following candidate resume for the role below.
Extract the candidate's real name, phone number, location, and expected CTC from the resume text (use 0 if CTC is not mentioned, do NOT invent a CTC).

Target Role: {role}
Required Skills: {required_skills}
Budget Range: {salary_min} - {salary_max}
Provided Location: {location}
Provided Expected CTC: {expected_ctc}

Resume Text:
\"\"\"{resume_text[:12000]}\"\"\"

Return ONLY valid JSON with these exact keys:
{{
  "name": "string",
  "phone": "string",
  "location": "string",
  "expected_ctc": integer,
  "total_score": integer (0-100),
  "decision": "SHORTLISTED" | "HR_REVIEW" | "REJECTED",
  "breakdown": {{
    "skills": integer (0-40),
    "experience": integer (0-25),
    "qualification": integer (0-15),
    "location": integer (0-10),
    "salary_fit": integer (0-10)
  }},
  "highlights": ["point 1", "point 2", "point 3"],
  "whatsapp_questions": ["q1", "q2", "q3"]
}}
"""
        try:
            response = ai_client.models.generate_content(
                model=GEMINI_MODEL, contents=prompt
            )
            return extract_json_from_text(response.text)
        except Exception as e:
            print(f"Gemini scoring error: {e}")

    guessed_name = guess_name_from_text(resume_text, fallback_name)
    return {
        "name": guessed_name,
        "phone": "",
        "location": location,
        "expected_ctc": expected_ctc,
        "total_score": 50,
        "decision": "HR_REVIEW",
        "breakdown": {
            "skills": 20,
            "experience": 15,
            "qualification": 5,
            "location": 5,
            "salary_fit": 5,
        },
        "highlights": ["Automated fallback review (Gemini unavailable or timed out)"],
        "whatsapp_questions": [
            "What is your total relevant experience?",
            "What is your expected monthly salary?",
            "When can you join?",
        ],
    }


def _process_and_save_resume(
    filename: str,
    content: bytes,
    role: str,
    required_skills: str,
    req_code: str,
    telegram_chat_id: str,
) -> dict:
    text = extract_text_from_file(filename, content)
    print(f"[RESUME TEXT PREVIEW for {filename}]:\n{text[:300]}\n---")
    fallback_name = os.path.splitext(filename or "Candidate")[0]

    caption_ctc = 0
    clean_role = role or "Open Position"
    if any(k in clean_role.lower() for k in ["salary", "ctc", "expected"]):
        num_match = re.search(r"(\d[\d,]*)", clean_role)
        if num_match:
            caption_ctc = int(num_match.group(1).replace(",", ""))
        clean_role = "Open Position"

    ai_res = score_resume_with_ai(
        role=clean_role,
        required_skills=required_skills,
        resume_text=text,
        expected_ctc=caption_ctc,
        fallback_name=fallback_name,
    )

    candidate_name = ai_res.get("name") or fallback_name
    final_ctc = int(ai_res.get("expected_ctc") or caption_ctc or 0)

    record = {
        "full_name": candidate_name,
        "name": candidate_name,
        "phone": ai_res.get("phone") or "",
        "req_code": req_code,
        "role": clean_role,
        "location": ai_res.get("location") or "Not Specified",
        "expected_ctc": final_ctc,
        "score": int(ai_res.get("total_score") or 0),
        "decision": ai_res.get("decision") or "HR_REVIEW",
        "telegram_chat_id": telegram_chat_id,
    }

    supabase.table("candidates").insert(record).execute()
    return record


@app.get("/")
def root():
    return {"status": "ok", "service": "Hi-Tech Infraspace HR Automation API"}


@app.post("/parse-whatsapp")
def parse_whatsapp(payload: WhatsAppMessage):
    return parse_manpower_message(payload.message_text)


@app.post("/create-requisition")
def create_requisition(payload: WhatsAppMessage):
    parsed = parse_manpower_message(payload.message_text)
    if not parsed.get("is_manpower_request"):
        return {"saved": False, "parsed": parsed}

    data = parsed.get("extracted_data", {})
    req_code = f"REQ-{random.randint(1000, 9999)}"
    skills = data.get("skills") or []
    skills_str = ", ".join(skills) if isinstance(skills, list) else str(skills)

    supabase.table("requisitions").insert({
        "req_code": req_code,
        "role": data.get("role") or "Unknown Role",
        "positions_count": int(data.get("positions_count") or 1),
        "location": data.get("location") or "Head Office",
        "skills": skills_str,
        "status": "PENDING_APPROVAL",
    }).execute()

    return {"saved": True, "req_code": req_code, "parsed": parsed}


@app.get("/requisitions")
def list_requisitions():
    res = supabase.table("requisitions").select("*").order("created_at", desc=True).execute()
    return res.data or []


@app.post("/requisitions/{req_code}/decision")
def decide_requisition(req_code: str, action: str, approver: str = "Jay Sir"):
    new_status = "OPEN" if action.upper() == "APPROVE" else "REJECTED"
    supabase.table("requisitions").update({"status": new_status}).eq("req_code", req_code).execute()

    supabase.table("audit_log").insert({
        "actor": approver,
        "module": "MANPOWER",
        "action": f"{new_status} {req_code}",
        "reason": "One-tap decision from Admin Panel",
    }).execute()

    return {"req_code": req_code, "status": new_status}


@app.get("/candidates")
def list_candidates():
    res = supabase.table("candidates").select("*").order("created_at", desc=True).execute()
    return res.data or []


@app.post("/score-candidate")
def score_candidate(payload: CandidateScoreRequest):
    result = score_resume_with_ai(
        role=payload.role,
        required_skills=payload.required_skills,
        resume_text=payload.resume_text,
        expected_ctc=payload.expected_ctc,
        salary_min=payload.salary_min,
        salary_max=payload.salary_max,
        location=payload.location,
        fallback_name=payload.name,
    )

    candidate_name = payload.name or result.get("name") or "Candidate"

    supabase.table("candidates").insert({
        "full_name": candidate_name,
        "name": candidate_name,
        "phone": payload.phone or result.get("phone") or "",
        "req_code": payload.req_code or "",
        "role": payload.role,
        "location": payload.location or result.get("location") or "Not Specified",
        "expected_ctc": payload.expected_ctc,
        "score": int(result.get("total_score") or 0),
        "decision": result.get("decision") or "HR_REVIEW",
    }).execute()

    return result


@app.post("/score-bulk-resumes")
async def score_bulk_resumes(
    files: List[UploadFile] = File(...),
    role: str = Form(""),
    required_skills: str = Form(""),
    req_code: str = Form(""),
    telegram_chat_id: str = Form(""),
):
    results = []
    for file in files:
        content = await file.read()
        record = await run_in_threadpool(
            _process_and_save_resume,
            file.filename or "resume.pdf",
            content,
            role,
            required_skills,
            req_code,
            telegram_chat_id,
        )
        results.append(record)

    return {"count": len(results), "results": results}


@app.post("/candidates/{candidate_id}/decision")
def update_candidate_decision(candidate_id: str, status: str, reviewer: str = "HR"):
    status = status.upper()
    if status not in ("SHORTLISTED", "REJECTED", "HR_REVIEW"):
        raise HTTPException(status_code=400, detail="Invalid status")

    res = (
        supabase.table("candidates")
        .update({"decision": status})
        .eq("id", candidate_id)
        .execute()
    )

    if not res.data:
        raise HTTPException(status_code=404, detail="Candidate not found")

    candidate = res.data[0]
    chat_id = candidate.get("telegram_chat_id") or ""
    name = candidate.get("full_name") or candidate.get("name") or "Candidate"
    role = candidate.get("role") or "the open position"
    phone = candidate.get("phone") or ""
    notified = False

    if status == "SHORTLISTED":
        try:
            create_interview_if_missing(
                candidate_id=candidate_id,
                name=name,
                role=role,
                phone=phone,
                chat_id=chat_id,
            )
        except Exception as e:
            print(f"[INTERVIEW CREATE ERROR]: {e}")

        msg = (
            f"Congratulations, {name}!\n\n"
            f"You have been shortlisted for the '{role}' position at "
            f"Hi-Tech Infraspace Pvt. Ltd.\n"
            f"Our HR team is scheduling your interview and will share the date & time shortly."
        )
        notified = send_telegram_message(chat_id, msg)

    elif status == "REJECTED":
        msg = (
            f"Hello {name},\n\n"
            f"Thank you for applying for '{role}' at Hi-Tech Infraspace Pvt. Ltd. "
            f"After reviewing your profile, we will not be moving forward at this time."
        )
        notified = send_telegram_message(chat_id, msg)

    return {
        "ok": True,
        "id": candidate_id,
        "decision": status,
        "reviewer": reviewer,
        "notified": notified,
    }