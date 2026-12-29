import { useEffect, useState } from "react";

const API_BASE = "https://hr-automation-hr-agent-backend.vercel.app";

const getInitials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";

export default function InterviewSchedule() {
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [edits, setEdits] = useState({});
  const [toast, setToast] = useState(null);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchInterviews = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/interviews`);
      const data = await res.json();
      const rows = Array.isArray(data) ? data : [];
      setInterviews(rows);
      const initialEdits = {};
      rows.forEach((item) => {
        initialEdits[item.id] = {
          interview_date: item.interview_date || "",
          interview_time: item.interview_time || "11:00 AM",
          mode: item.mode || "In-Person (Rajkot Office)",
          interviewer: item.interviewer || "HR / Department Head",
          status: item.status || "SCHEDULED",
          notes: item.notes || "",
        };
      });
      setEdits(initialEdits);
    } catch (err) {
      console.error("Failed to fetch interviews:", err);
      showToast("error", "Could not load interviews. Check backend connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInterviews();
  }, []);

  const updateField = (id, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const saveAndNotify = async (id) => {
    const payload = {
      ...edits[id],
      status: edits[id].interview_date ? "SCHEDULED" : edits[id].status,
      notify_candidate: true,
    };
    setSavingId(id);
    try {
      const res = await fetch(`${API_BASE}/interviews/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(
          "success",
          data.notified
            ? "Interview saved and notification sent to candidate!"
            : "Interview schedule saved!"
        );
        fetchInterviews();
      } else {
        showToast("error", "Failed to save interview.");
      }
    } catch (err) {
      console.error("Error saving interview:", err);
      showToast("error", "Error connecting to backend.");
    } finally {
      setSavingId(null);
    }
  };

  const fieldClass =
    "bg-slate-50/70 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition";

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Interview Schedule
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shortlisted candidates appear here automatically. Assign a slot and notify them.
          </p>
        </div>
        <button
          onClick={fetchInterviews}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition self-start sm:self-auto"
        >
          <svg
            className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`mx-6 mt-4 px-4 py-2.5 rounded-xl text-xs font-medium border flex items-center justify-between ${
            toast.type === "success"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
        >
          <span>{toast.text}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-4 font-bold opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}

      {interviews.length === 0 ? (
        <div className="text-center py-16 px-6">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p className="text-sm font-medium text-slate-700">
            No shortlisted interviews yet
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Click <strong>Shortlist</strong> on a candidate in Candidate Screening to add them here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200/80">
              <tr>
                <th className="px-6 py-3.5 font-semibold">Candidate</th>
                <th className="px-4 py-3.5 font-semibold">Role</th>
                <th className="px-4 py-3.5 font-semibold">Date</th>
                <th className="px-4 py-3.5 font-semibold">Time</th>
                <th className="px-4 py-3.5 font-semibold">Mode</th>
                <th className="px-4 py-3.5 font-semibold">Interviewer</th>
                <th className="px-4 py-3.5 font-semibold">Status</th>
                <th className="px-6 py-3.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {interviews.map((item) => {
                const e = edits[item.id] || {};
                const isScheduled = item.status === "SCHEDULED";
                return (
                  <tr
                    key={item.id}
                    className="align-middle hover:bg-blue-50/30 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/60 flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(item.candidate_name)}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">
                            {item.candidate_name}
                          </div>
                          {item.phone && (
                            <div className="text-xs text-slate-400">
                              {item.phone}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-700 whitespace-nowrap">
                      {item.role}
                    </td>
                    <td className="px-4 py-4">
                      <input
                        type="date"
                        value={e.interview_date || ""}
                        onChange={(ev) =>
                          updateField(item.id, "interview_date", ev.target.value)
                        }
                        className={fieldClass}
                      />
                    </td>
                    <td className="px-4 py-4">
                      <input
                        type="text"
                        value={e.interview_time || ""}
                        onChange={(ev) =>
                          updateField(item.id, "interview_time", ev.target.value)
                        }
                        placeholder="11:00 AM"
                        className={`${fieldClass} w-24`}
                      />
                    </td>
                    <td className="px-4 py-4">
                      <select
                        value={e.mode || "In-Person (Rajkot Office)"}
                        onChange={(ev) =>
                          updateField(item.id, "mode", ev.target.value)
                        }
                        className={fieldClass}
                      >
                        <option>In-Person (Rajkot Office)</option>
                        <option>Phone Call</option>
                        <option>Google Meet</option>
                      </select>
                    </td>
                    <td className="px-4 py-4">
                      <input
                        type="text"
                        value={e.interviewer || ""}
                        onChange={(ev) =>
                          updateField(item.id, "interviewer", ev.target.value)
                        }
                        className={`${fieldClass} w-40`}
                      />
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                          isScheduled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isScheduled ? "bg-emerald-500" : "bg-amber-500"
                          }`}
                        />
                        {item.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => saveAndNotify(item.id)}
                        disabled={savingId === item.id}
                        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 py-2 rounded-lg shadow-xs transition"
                      >
                        {savingId === item.id ? "Saving..." : "Save & Notify"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
