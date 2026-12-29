import os
import re
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from supabase import Client, create_client

router = APIRouter(prefix="/interviews", tags=["Interviews"])

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
WHATSAPP_PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
WHATSAPP_ACCESS_TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


class InterviewUpdateRequest(BaseModel):
    interview_date: Optional[str] = None
    interview_time: Optional[str] = "11:00 AM"
    mode: Optional[str] = "In-Person (Rajkot Office)"
    interviewer: Optional[str] = "HR / Department Head"
    status: Optional[str] = "SCHEDULED"
    notes: Optional[str] = ""
    notify_candidate: bool = True


def normalize_phone(phone: str) -> str:
    """Keep digits only; prepend 91 if it's a 10-digit Indian number."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 10:
        return f"91{digits}"
    return digits


def send_whatsapp_message(to_phone: str, text: str) -> bool:
    to_number = normalize_phone(to_phone)
    if not to_number or not WHATSAPP_PHONE_NUMBER_ID or not WHATSAPP_ACCESS_TOKEN:
        return False
    url = f"https://graph.facebook.com/v21.0/{WHATSAPP_PHONE_NUMBER_ID}/messages"
    headers = {
        "Authorization": f"Bearer {WHATSAPP_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }
    payload = {
        "messaging_product": "whatsapp",
        "to": to_number,
        "type": "text",
        "text": {"body": text},
    }
    try:
        resp = httpx.post(url, headers=headers, json=payload, timeout=15.0)
        if resp.status_code >= 400:
            print(f"WhatsApp API error ({resp.status_code}): {resp.text}")
            return False
        return True
    except Exception as e:
        print(f"Failed to send WhatsApp notification: {e}")
        return False


def create_interview_if_missing(
    candidate_id: str, name: str, role: str, phone: str = ""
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
                "phone": normalize_phone(phone),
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
        and interview.get("phone")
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
        notified = send_whatsapp_message(interview["phone"], msg)

    return {"ok": True, "interview": interview, "notified": notified}
