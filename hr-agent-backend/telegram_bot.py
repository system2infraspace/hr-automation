import asyncio
import os
import httpx
from dotenv import load_dotenv
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.error import BadRequest
from telegram.ext import (
    ApplicationBuilder,
    CommandHandler,
    MessageHandler,
    CallbackQueryHandler,
    ContextTypes,
    filters,
)

load_dotenv()

TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
APPROVAL_TOKEN = os.getenv("APPROVAL_BOT_TOKEN")
MANAGEMENT_CHAT_IDS = [
    x.strip()
    for x in os.getenv("MANAGEMENT_CHAT_ID", "9075076996").split(",")
    if x.strip()
]
API_BASE = "http://127.0.0.1:8000"

# Remembers which requester submitted each REQ code so Bot 1 can notify them
REQUESTER_CHATS: dict[str, int] = {}

hr_app = None
approval_app = None


async def start_hr(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "Hi-Tech Infraspace HR Automation Agent is ready!\n\n"
        "• Send a manpower request message, e.g.:\n"
        '  "Need 1 Developer for Rajkot office, Python and SQL experience"\n'
        "• Candidates can send their resume (PDF/DOCX/TXT) directly here.\n"
        "• HR can send /shortlist to view the top-ranked candidates."
    )


async def start_approval(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "Hi-Tech Management Approval Bot is active!\n"
        "All new manpower requests will arrive here with Approve / Reject buttons."
    )


async def handle_message(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text = update.message.text.strip()
    sender = update.effective_user.first_name or "Manager"
    requester_chat_id = update.effective_chat.id

    await update.message.reply_text("Parsing request with Gemini AI...")

    async with httpx.AsyncClient(timeout=30.0) as client:
        create_res = await client.post(
            f"{API_BASE}/create-requisition",
            json={"sender_name": sender, "message_text": text},
        )
        if create_res.status_code != 200:
            await update.message.reply_text(
                f"Failed to process request (HTTP {create_res.status_code})."
            )
            return

        result = create_res.json()

        if not result.get("saved"):
            reply = result.get("parsed", {}).get("reply_suggestion") or "Not a manpower request."
            await update.message.reply_text(reply)
            return

        req_code = result["req_code"]
        parsed = result.get("parsed", {})
        data = parsed.get("extracted_data", {})
        role = data.get("role") or "Unknown Role"
        count = data.get("positions_count") or 1
        location = data.get("location") or "Head Office"
        skills = data.get("skills") or ""
        skills_text = ", ".join(skills) if isinstance(skills, list) else str(skills)

    # Save requester's chat ID so we can notify them once Management decides
    REQUESTER_CHATS[req_code] = requester_chat_id

    keyboard = InlineKeyboardMarkup([
        [
            InlineKeyboardButton("Approve", callback_data=f"APPROVE:{req_code}"),
            InlineKeyboardButton("Reject", callback_data=f"REJECT:{req_code}"),
        ]
    ])

    approval_text = (
        f"New Manpower Request: {req_code}\n"
        f"Requested by: {sender}\n"
        f"Role: {role}\n"
        f"Count: {count}\n"
        f"Location: {location}\n"
        f"Skills: {skills_text}\n"
        f"Status: PENDING_APPROVAL"
    )

    # Send Approve/Reject buttons via the SEPARATE Approval Bot
    target_bot = approval_app.bot if approval_app else context.bot
    if MANAGEMENT_CHAT_IDS:
        for chat_id in MANAGEMENT_CHAT_IDS:
            await target_bot.send_message(
                chat_id=int(chat_id),
                text=approval_text,
                reply_markup=keyboard,
            )
        await update.message.reply_text(
            f"Your manpower request {req_code} ({role}) has been sent to Management for approval."
        )
    else:
        await update.message.reply_text(
            f"{approval_text}\n\n"
            "(Note: MANAGEMENT_CHAT_ID is not set in .env yet — add it to separate approvals.)"
        )


async def handle_resume_document(update: Update, context: ContextTypes.DEFAULT_TYPE):
    doc = update.message.document
    filename = doc.file_name or "resume.pdf"
    if not filename.lower().endswith((".pdf", ".docx", ".txt")):
        await update.message.reply_text("Please send your resume as a PDF, DOCX, or TXT file.")
        return

    caption = (update.message.caption or "").strip()
    await update.message.reply_text("Receiving and screening your resume, please wait...")

    tg_file = await context.bot.get_file(doc.file_id)
    file_bytes = await tg_file.download_as_bytearray()

    matched_role = caption
    matched_skills = ""
    matched_req_code = ""

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            req_res = await client.get(f"{API_BASE}/requisitions")
            if req_res.status_code == 200:
                open_reqs = [r for r in req_res.json() if r.get("status") == "OPEN"]
                if caption:
                    for r in open_reqs:
                        if caption.lower() in (r.get("role") or "").lower():
                            matched_role = r.get("role") or caption
                            matched_skills = r.get("skills") or ""
                            matched_req_code = r.get("req_code") or ""
                            break
                elif open_reqs:
                    latest = open_reqs[0]
                    matched_role = latest.get("role") or "General Role"
                    matched_skills = latest.get("skills") or ""
                    matched_req_code = latest.get("req_code") or ""

            res = await client.post(
                f"{API_BASE}/score-bulk-resumes",
                data={
                    "role": matched_role,
                    "required_skills": matched_skills,
                    "req_code": matched_req_code,
                    "telegram_chat_id": str(update.effective_chat.id),
                },
                files={
                    "files": (filename, bytes(file_bytes), doc.mime_type or "application/pdf")
                },
            )
    except httpx.ReadTimeout:
        await update.message.reply_text(
            "Screening is taking longer than usual. Your resume may still be processing—please check in a moment."
        )
        return

    if res.status_code != 200:
        await update.message.reply_text(
            f"Sorry, could not process your resume right now (HTTP {res.status_code})."
        )
        return

    data = res.json()
    candidate = data["results"][0]
    applied_role = candidate.get("role") or matched_role or "Open Position"
    await update.message.reply_text(
        f"Thank you, {candidate['name']}!\n"
        f"Your resume for '{applied_role}' has been received and logged.\n"
        f"Our HR team will contact you if shortlisted."
    )


async def show_shortlist(update: Update, context: ContextTypes.DEFAULT_TYPE):
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(f"{API_BASE}/candidates")

    if res.status_code != 200:
        await update.message.reply_text("Could not fetch candidates.")
        return

    candidates = res.json()
    if not candidates:
        await update.message.reply_text("No resumes collected yet.")
        return

    candidates.sort(key=lambda c: c.get("score") or 0, reverse=True)
    top = candidates[:5]

    msg = "Top Shortlisted Candidates:\n\n"
    for idx, c in enumerate(top, 1):
        name = c.get("full_name") or c.get("name") or "Unknown"
        score = c.get("score", 0)
        decision = c.get("decision", "HR_REVIEW")
        phone = c.get("phone") or "N/A"
        ctc = c.get("expected_ctc")
        ctc_text = f"₹{int(ctc)}" if ctc and ctc > 0 else "Not specified"
        msg += (
            f"{idx}. {name} — {score}/100 ({decision})\n"
            f"   Role: {c.get('role')} | CTC: {ctc_text} | Ph: {phone}\n\n"
        )

    await update.message.reply_text(msg)


async def handle_decision(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if not query.message or not query.message.text:
        await query.answer()
        return

    if MANAGEMENT_CHAT_IDS and str(query.from_user.id) not in MANAGEMENT_CHAT_IDS:
        await query.answer("Only Management can approve or reject requests.", show_alert=True)
        return

    await query.answer()

    action, req_code = query.data.split(":", 1)
    approver = query.from_user.first_name or "Management"

    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.post(
            f"{API_BASE}/requisitions/{req_code}/decision",
            params={"action": action, "approver": approver},
        )

    if res.status_code == 200:
        new_status = "OPEN" if action == "APPROVE" else "REJECTED"
        new_text = f"{query.message.text}\n\nDecision: {new_status} by {approver}"

        # Notify the original requester via the HR Bot (Bot 1)
        requester_id = REQUESTER_CHATS.pop(req_code, None)
        if requester_id and hr_app:
            await hr_app.bot.send_message(
                chat_id=requester_id,
                text=f"Update: Your manpower request {req_code} has been {new_status} by {approver}.",
            )
    else:
        new_text = f"{query.message.text}\n\nError updating status (HTTP {res.status_code})."

    try:
        await query.edit_message_text(new_text)
    except BadRequest as e:
        if "Message is not modified" not in str(e):
            raise


async def run_both_bots():
    global hr_app, approval_app
    if not TOKEN:
        raise ValueError("TELEGRAM_BOT_TOKEN is missing in .env")
    if not APPROVAL_TOKEN:
        raise ValueError("APPROVAL_BOT_TOKEN is missing in .env")

    # Bot 1: HR / Requester / Candidate bot
    hr_app = ApplicationBuilder().token(TOKEN).build()
    hr_app.add_handler(CommandHandler("start", start_hr))
    hr_app.add_handler(CommandHandler("shortlist", show_shortlist))
    hr_app.add_handler(MessageHandler(filters.Document.ALL, handle_resume_document))
    hr_app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))

    # Bot 2: Separate Management Approval bot
    approval_app = ApplicationBuilder().token(APPROVAL_TOKEN).build()
    approval_app.add_handler(CommandHandler("start", start_approval))
    approval_app.add_handler(CallbackQueryHandler(handle_decision))

    await hr_app.initialize()
    await approval_app.initialize()
    await hr_app.start()
    await approval_app.start()
    await hr_app.updater.start_polling()
    await approval_app.updater.start_polling()

    print("Both bots are running (HR Bot + Management Approval Bot)... Press Ctrl+C to stop.")
    try:
        await asyncio.Event().wait()
    finally:
        await hr_app.updater.stop()
        await approval_app.updater.stop()
        await hr_app.stop()
        await approval_app.stop()
        await hr_app.shutdown()
        await approval_app.shutdown()


if __name__ == "__main__":
    asyncio.run(run_both_bots())