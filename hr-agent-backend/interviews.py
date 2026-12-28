import os
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from supabase import Client, create_client

router = APIRouter(prefix="/interviews", tags=["Interviews"])

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


class InterviewUpdateRequest(BaseModel):
    interview_date: Optional[str] = None
    interview_time: Optional[str] = "11:00 AM"
    mode: Optional[str] = "In-Person (Rajkot Office)"
    interviewer: Optional[str] = "HR / Department Head"
    status: Optional[str] = "SCHEDULED"
    notes: Optional[str] = ""
    notify_candidate: bool = True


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


def create_interview_if_missing(
    candidate_id: str, name: str, role: str, phone: str = "", chat_id: str = ""
):
    """Called automatically when HR clicks Shortlist on a candidate."""
    existing = (
        supabase.table("interviews")
        .select("id")
        .eq("candidate_id", candidate_id)
        .execute()
    )
    if not existing.data:
        supabase.table("interviews").insert(
            {
                "candidate_id": candidate_id,
                "candidate_name": name,
                "role": role,
                "phone": phone,
                "telegram_chat_id": chat_id,
                "status": "PENDING_SLOT",
            }
        ).execute()


@router.get("")
def list_interviews():
    res = (
        supabase.table("interviews")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


@router.post("/{interview_id}")
def update_interview(interview_id: str, payload: InterviewUpdateRequest):
    update_data = {
        "interview_date": payload.interview_date,
        "interview_time": payload.interview_time,
        "mode": payload.mode,
        "interviewer": payload.interviewer,
        "status": payload.status,
        "notes": payload.notes,
    }
    res = (
        supabase.table("interviews")
        .update(update_data)
        .eq("id", interview_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Interview not found")

    interview = res.data[0]
    notified = False

    if (
        payload.notify_candidate
        and interview.get("telegram_chat_id")
        and payload.interview_date
    ):
        msg = (
            f"Interview Scheduled — Hi-Tech Infraspace Pvt. Ltd.\n\n"
            f"Hello {interview.get('candidate_name')},\n"
            f"Your interview for '{interview.get('role')}' is confirmed:\n"
            f"• Date: {payload.interview_date}\n"
            f"• Time: {payload.interview_time}\n"
            f"• Mode: {payload.mode}\n"
            f"• Interviewer: {payload.interviewer}\n"
        )
        if payload.notes:
            msg += f"• Notes: {payload.notes}\n"
        msg += "\nPlease reply if you need to reschedule."
        notified = send_telegram_message(interview["telegram_chat_id"], msg)

    return {"ok": True, "interview": interview, "notified": notified}