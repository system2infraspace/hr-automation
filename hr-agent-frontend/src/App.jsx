import { useEffect, useState } from "react";
import InterviewSchedule from "./InterviewSchedule";

const API_URL = "https://hr-automation-hr-agent-backend.vercel.app";

const getInitials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";

export default function App() {
  const [activeTab, setActiveTab] = useState("requisitions");
  const [requisitions, setRequisitions] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);

  // Candidate Screening Form State
  const [form, setForm] = useState({
    name: "",
    phone: "",
    req_code: "",
    role: "Billing Engineer",
    required_skills: "AutoCAD, BBS, Billing",
    salary_min: 20000,
    salary_max: 35000,
    expected_ctc: 28000,
    location: "Rajkot",
    resume_text: "",
  });
  const [scoring, setScoring] = useState(false);
  const [scoreResult, setScoreResult] = useState(null);

  const fetchRequisitions = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/requisitions`);
      const data = await res.json();
      setRequisitions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load requisitions:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCandidates = async () => {
    try {
      const res = await fetch(`${API_URL}/candidates`);
      const data = await res.json();
      setCandidates(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load candidates:", err);
    }
  };

  useEffect(() => {
    fetchRequisitions();
    fetchCandidates();
  }, []);

  const handleDecision = async (reqCode, action) => {
    try {
      await fetch(`${API_URL}/requisitions/${reqCode}/decision?action=${action}`, {
        method: "POST",
      });
      fetchRequisitions();
    } catch (err) {
      console.error("Decision failed:", err);
    }
  };

  const handleCandidateDecision = async (candidateId, status) => {
    try {
      const res = await fetch(
        `${API_URL}/candidates/${candidateId}/decision?status=${status}&reviewer=HR`,
        { method: "POST" }
      );
      if (res.ok) {
        setCandidates((prev) =>
          prev.map((c) => (c.id === candidateId ? { ...c, decision: status } : c))
        );
      } else {
        console.error("Failed to update candidate decision:", res.status);
      }
    } catch (err) {
      console.error("Candidate decision failed:", err);
    }
  };

  const handleScoreSubmit = async (e) => {
    e.preventDefault();
    setScoring(true);
    setScoreResult(null);
    try {
      const res = await fetch(`${API_URL}/score-candidate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          salary_min: Number(form.salary_min),
          salary_max: Number(form.salary_max),
          expected_ctc: Number(form.expected_ctc),
        }),
      });
      const data = await res.json();
      setScoreResult(data);
      fetchCandidates();
    } catch (err) {
      console.error("Scoring failed:", err);
    } finally {
      setScoring(false);
    }
  };

  const statusBadge = (status) => {
    const styles = {
      OPEN: "bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-600/10",
      SHORTLISTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
      AI_SHORTLISTED: "bg-blue-50 text-blue-700 border-blue-200",
      PENDING_APPROVAL: "bg-amber-50 text-amber-700 border-amber-200",
      HR_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
      REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
    };
    return styles[status] || "bg-slate-100 text-slate-700 border-slate-200";
  };

  const statusDot = (status) => {
    const dots = {
      OPEN: "bg-emerald-500",
      SHORTLISTED: "bg-emerald-500",
      AI_SHORTLISTED: "bg-blue-500",
      PENDING_APPROVAL: "bg-amber-500",
      HR_REVIEW: "bg-amber-500",
      REJECTED: "bg-rose-500",
    };
    return dots[status] || "bg-slate-400";
  };

  // KPI Metrics
  const openReqsCount = requisitions.filter((r) => r.status === "OPEN").length;
  const pendingApprovalsCount = requisitions.filter(
    (r) => r.status === "PENDING_APPROVAL"
  ).length;
  const shortlistedCount = candidates.filter(
    (c) => c.decision === "SHORTLISTED"
  ).length;

  const scoreBar = (label, value, max) => {
    const pct = Math.min(100, Math.round(((value || 0) / max) * 100));
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">{label}</span>
          <span className="font-semibold text-slate-900">
            {value ?? 0}/{max}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  };

  const inputClass =
    "w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-700 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm shadow-blue-600/20">
              HT
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  Hi-Tech Infraspace
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  HR Automation
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Manpower Requisitions, AI Screening &amp; Interview Scheduling
              </p>
            </div>
          </div>

          {/* Segmented Navigation */}
          <nav className="inline-flex p-1 rounded-xl bg-slate-100/90 border border-slate-200/80 self-start lg:self-auto">
            {[
              {
                id: "requisitions",
                label: "Requisitions",
                count: requisitions.length,
              },
              {
                id: "screening",
                label: "Candidate Screening",
                count: candidates.length,
              },
              {
                id: "interviews",
                label: "Interview Schedule",
                count: shortlistedCount,
              },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    active
                      ? "bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/70"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md ${
                      active
                        ? "bg-blue-50 text-blue-700"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-7 space-y-6">
        {/* Clickable KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            onClick={() => setActiveTab("requisitions")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-blue-200 transition group"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Open Requisitions
              </p>
              <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {openReqsCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              of {requisitions.length} total roles
            </p>
          </button>

          <button
            onClick={() => setActiveTab("requisitions")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-amber-200 transition group"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Pending Approvals
              </p>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-105 transition">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {pendingApprovalsCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Awaiting management review</p>
          </button>

          <button
            onClick={() => setActiveTab("screening")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-indigo-200 transition group"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Screened Candidates
              </p>
              <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:scale-105 transition">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {candidates.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">Evaluated by Gemini AI</p>
          </button>

          <button
            onClick={() => setActiveTab("interviews")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-emerald-200 transition group"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Shortlisted Pipeline
              </p>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {shortlistedCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Ready for interview slot</p>
          </button>
        </section>

        {/* TAB 1: REQUISITIONS */}
        {activeTab === "requisitions" && (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-slate-900 text-base">
                  Manpower Requisitions
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review and approve department hiring requests
                </p>
              </div>
              <button
                onClick={fetchRequisitions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition"
              >
                <svg className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200/80">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold">Code</th>
                    <th className="px-6 py-3.5 font-semibold">Role</th>
                    <th className="px-6 py-3.5 font-semibold">Count</th>
                    <th className="px-6 py-3.5 font-semibold">Location</th>
                    <th className="px-6 py-3.5 font-semibold">Skills</th>
                    <th className="px-6 py-3.5 font-semibold">Status</th>
                    <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requisitions.map((req) => (
                    <tr
                      key={req.req_code}
                      className="hover:bg-blue-50/30 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs font-semibold px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200/70">
                          {req.req_code}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        {req.role}
                      </td>
                      <td className="px-6 py-4 text-slate-700">
                        {req.positions_count}
                      </td>
                      <td className="px-6 py-4 text-slate-600">{req.location}</td>
                      <td className="px-6 py-4 text-slate-600 max-w-xs truncate">
                        {req.skills || "—"}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full border ${statusBadge(
                            req.status
                          )}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${statusDot(req.status)}`} />
                          {req.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                        {req.status === "PENDING_APPROVAL" ? (
                          <>
                            <button
                              onClick={() => handleDecision(req.req_code, "APPROVE")}
                              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 shadow-xs transition"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleDecision(req.req_code, "REJECT")}
                              className="px-3 py-1.5 text-xs font-semibold bg-white text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 transition"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">
                            Completed
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {requisitions.length === 0 && (
                    <tr>
                      <td colSpan="7" className="px-6 py-14 text-center">
                        <div className="max-w-xs mx-auto space-y-1">
                          <p className="text-sm font-medium text-slate-600">
                            No requisitions yet
                          </p>
                          <p className="text-xs text-slate-400">
                            New manpower requests from your team will appear here automatically.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: CANDIDATE SCREENING */}
        {activeTab === "screening" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Form (7 cols) */}
              <form
                onSubmit={handleScoreSubmit}
                className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5"
              >
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="font-semibold text-slate-900 text-base">
                    Score New Candidate
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Evaluate a resume against role skills, experience, location, and CTC fit
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Candidate Name *
                    </label>
                    <input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g., Rahul Patel"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Phone (Optional)
                    </label>
                    <input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="98XXXXXXXX"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Role *
                    </label>
                    <input
                      required
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Requisition Code (Optional)
                    </label>
                    <input
                      value={form.req_code}
                      onChange={(e) => setForm({ ...form, req_code: e.target.value })}
                      placeholder="e.g., REQ-2912"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Required Skills (comma-separated) *
                  </label>
                  <input
                    required
                    value={form.required_skills}
                    onChange={(e) =>
                      setForm({ ...form, required_skills: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Min Salary (₹)
                    </label>
                    <input
                      type="number"
                      value={form.salary_min}
                      onChange={(e) =>
                        setForm({ ...form, salary_min: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Max Salary (₹)
                    </label>
                    <input
                      type="number"
                      value={form.salary_max}
                      onChange={(e) =>
                        setForm({ ...form, salary_max: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Expected CTC (₹)
                    </label>
                    <input
                      type="number"
                      value={form.expected_ctc}
                      onChange={(e) =>
                        setForm({ ...form, expected_ctc: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Candidate Location
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Resume Summary / Text *
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={form.resume_text}
                    onChange={(e) =>
                      setForm({ ...form, resume_text: e.target.value })
                    }
                    placeholder="Paste candidate experience, qualification, and skills here..."
                    className={inputClass}
                  />
                </div>

                <button
                  type="submit"
                  disabled={scoring}
                  className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold rounded-xl hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 text-sm shadow-sm shadow-blue-600/20 transition"
                >
                  {scoring ? "Evaluating with AI..." : "Score & Save Candidate"}
                </button>
              </form>

              {/* Result Card (5 cols) */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 flex flex-col">
                <div className="border-b border-slate-100 pb-4 mb-4">
                  <h2 className="font-semibold text-slate-900 text-base">
                    AI Evaluation Result
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live breakdown &amp; recommended screening questions
                  </p>
                </div>

                {!scoreResult ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                      </svg>
                    </div>
                    <p className="text-sm font-medium text-slate-700">
                      Waiting for evaluation
                    </p>
                    <p className="text-xs text-slate-400 mt-1 max-w-xs">
                      Submit a candidate on the left to view the weighted score, decision badge, and 3 screening questions.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          Total Match Score
                        </p>
                        <p className="text-3xl font-bold text-slate-900 mt-0.5">
                          {scoreResult.total_score}
                          <span className="text-base font-medium text-slate-400">
                            {" "}/ 100
                          </span>
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border ${statusBadge(
                          scoreResult.decision
                        )}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusDot(scoreResult.decision)}`} />
                        {scoreResult.decision}
                      </span>
                    </div>

                    <div className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Score Breakdown
                      </p>
                      {scoreBar("Skills Match", scoreResult.breakdown?.skills, 40)}
                      {scoreBar("Experience", scoreResult.breakdown?.experience, 25)}
                      {scoreBar("Qualification", scoreResult.breakdown?.qualification, 15)}
                      {scoreBar("Location", scoreResult.breakdown?.location, 10)}
                      {scoreBar("Salary Fit", scoreResult.breakdown?.salary_fit, 10)}
                    </div>

                    {scoreResult.highlights?.length > 0 && (
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                          Key Highlights
                        </p>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {scoreResult.highlights.map((item, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-2 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {scoreResult.whatsapp_questions?.length > 0 && (
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                          3 Screening Questions
                        </p>
                        <ol className="space-y-2 text-xs text-slate-700">
                          {scoreResult.whatsapp_questions.map((q, i) => (
                            <li
                              key={i}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70"
                            >
                              <span className="font-semibold text-blue-600 mr-1.5">
                                Q{i + 1}.
                              </span>
                              {q}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Scored Candidates Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-slate-900 text-base">
                    Saved Candidates
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click Shortlist to send a notification and add them to the Interview Schedule
                  </p>
                </div>
                <button
                  onClick={fetchCandidates}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition"
                >
                  Refresh
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200/80">
                    <tr>
                      <th className="px-6 py-3.5 font-semibold">Candidate</th>
                      <th className="px-6 py-3.5 font-semibold">Role</th>
                      <th className="px-6 py-3.5 font-semibold">Location</th>
                      <th className="px-6 py-3.5 font-semibold">Expected CTC</th>
                      <th className="px-6 py-3.5 font-semibold">Score</th>
                      <th className="px-6 py-3.5 font-semibold">Decision</th>
                      <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {candidates.map((c, idx) => {
                      const name = c.full_name || c.name || "Unknown";
                      return (
                        <tr
                          key={c.id || idx}
                          className="hover:bg-blue-50/30 transition-colors"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-700 border border-blue-200/60 flex items-center justify-center text-xs font-bold shrink-0">
                                {getInitials(name)}
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900">
                                  {name}
                                </div>
                                {c.phone && (
                                  <div className="text-xs text-slate-400">
                                    {c.phone}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-slate-700">{c.role}</td>
                          <td className="px-6 py-4 text-slate-600">
                            {c.location || "—"}
                          </td>
                          <td className="px-6 py-4 font-medium text-slate-800">
                            ₹{Number(c.expected_ctc || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {c.score}
                              </span>
                              <span className="text-xs text-slate-400">/100</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full border ${statusBadge(
                                c.decision
                              )}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${statusDot(c.decision)}`} />
                              {c.decision}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              onClick={() =>
                                handleCandidateDecision(c.id, "SHORTLISTED")
                              }
                              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 shadow-xs transition"
                            >
                              Shortlist
                            </button>
                            <button
                              onClick={() =>
                                handleCandidateDecision(c.id, "REJECTED")
                              }
                              className="px-3 py-1.5 text-xs font-semibold bg-white text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 transition"
                            >
                              Reject
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {candidates.length === 0 && (
                      <tr>
                        <td colSpan="7" className="px-6 py-12 text-center text-slate-400">
                          No candidates scored yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: INTERVIEW SCHEDULE */}
        {activeTab === "interviews" && <InterviewSchedule />}
      </main>
    </div>
  );
}
