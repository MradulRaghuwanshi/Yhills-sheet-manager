export const LEAD_STATUSES = [
  "New Lead", "Interested", "Not Interested", "Not Picked Up", "Call Back Required",
  "Parent Discussion", "Disconnected Call", "Wrong Number", "Follow-up Required",
  "Brochure Sent", "Details Shared", "Course Discussion", "Payment Discussion",
  "Converted / Enrolled", "Not Reachable",
] as const;

export type LeadStatus = string;
export type Interaction = { id: string; createdAt: string; kind: "note" | "status" | "call" | "whatsapp" | "email"; text: string };
export type Lead = {
  id: string;
  name: string;
  email: string;
  phone: string;
  college: string;
  academicYear: string;
  degree: string;
  course: string;
  startingBatch: string;
  companyCollaboration: string;
  status: LeadStatus;
  lastFollowUp: string;
  nextFollowUp: string;
  createdAt: string;
  uploadedAt?: string;
  updatedAt: string;
  notes: Interaction[];
  extra: Record<string, unknown>;
};

export const emptyLead = (): Lead => ({
  id: crypto.randomUUID(), name: "", email: "", phone: "", college: "", academicYear: "", degree: "", course: "",
  startingBatch: "", companyCollaboration: "", status: "New Lead", lastFollowUp: "", nextFollowUp: "",
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), notes: [], extra: {},
});

export const demoLeads: Lead[] = [
  { ...emptyLead(), id: "demo-1", name: "Aarav Sharma", email: "aarav.sharma@email.com", phone: "+91 98765 43210", college: "SRM Institute of Science and Technology", academicYear: "3rd Year", degree: "B.Tech · Computer Science", course: "Full Stack Development", startingBatch: "Jan 2026", status: "Interested", lastFollowUp: "2026-12-12", nextFollowUp: "2026-12-16", createdAt: "2026-12-02T09:30:00Z", updatedAt: "2026-12-12T10:15:00Z", notes: [{ id: "n1", createdAt: "2026-12-12T10:15:00Z", kind: "note", text: "Discussed curriculum and placement support. Interested in the January batch." }], extra: {} },
  { ...emptyLead(), id: "demo-2", name: "Priya Reddy", email: "priya.reddy@email.com", phone: "+91 99887 76655", college: "VIT University", academicYear: "Final Year", degree: "BCA", course: "Data Science & AI", startingBatch: "Feb 2026", status: "Follow-up Required", lastFollowUp: "2026-12-08", nextFollowUp: "2026-12-14", createdAt: "2026-12-05T11:00:00Z", updatedAt: "2026-12-08T15:40:00Z", notes: [{ id: "n2", createdAt: "2026-12-08T15:40:00Z", kind: "note", text: "Requested a callback after speaking with her parents." }], extra: {} },
  { ...emptyLead(), id: "demo-3", name: "Rohan Mehta", email: "rohan.mehta@email.com", phone: "+91 91234 56789", college: "Christ University", academicYear: "2nd Year", degree: "B.Sc · Computer Science", course: "Machine Learning", startingBatch: "Mar 2026", status: "New Lead", lastFollowUp: "", nextFollowUp: "", createdAt: "2026-12-10T08:20:00Z", updatedAt: "2026-12-10T08:20:00Z", notes: [], extra: {} },
  { ...emptyLead(), id: "demo-4", name: "Ananya Iyer", email: "ananya.iyer@email.com", phone: "+91 97654 32100", college: "PES University", academicYear: "Final Year", degree: "B.Tech · Information Science", course: "UI/UX Design", startingBatch: "Jan 2026", status: "Parent Discussion", lastFollowUp: "2026-12-13", nextFollowUp: "2026-12-18", createdAt: "2026-11-28T13:10:00Z", updatedAt: "2026-12-13T12:05:00Z", notes: [{ id: "n4", createdAt: "2026-12-13T12:05:00Z", kind: "note", text: "Shared course brochure. Parent wants to review fee details." }], extra: {} },
  { ...emptyLead(), id: "demo-5", name: "Kabir Khan", email: "kabir.khan@email.com", phone: "+91 90909 80808", college: "BMS College of Engineering", academicYear: "3rd Year", degree: "B.E. · Information Science", course: "Cloud & DevOps", startingBatch: "Feb 2026", status: "Converted / Enrolled", lastFollowUp: "2026-12-11", nextFollowUp: "", createdAt: "2026-11-20T14:30:00Z", updatedAt: "2026-12-11T09:00:00Z", notes: [{ id: "n5", createdAt: "2026-12-11T09:00:00Z", kind: "note", text: "Enrollment confirmed. Welcome call completed." }], extra: {} },
  { ...emptyLead(), id: "demo-6", name: "Meera Nair", email: "meera.nair@email.com", phone: "+91 94444 22211", college: "Jain University", academicYear: "2nd Year", degree: "BCA", course: "Artificial Intelligence", startingBatch: "Mar 2026", status: "Not Picked Up", lastFollowUp: "2026-12-13", nextFollowUp: "2026-12-16", createdAt: "2026-12-06T09:50:00Z", updatedAt: "2026-12-13T16:10:00Z", notes: [], extra: {} },
];

export const normalizeKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function mapRowToLead(row: Record<string, unknown>): Lead {
  const normalized = new Map(Object.entries(row).map(([key, value]) => [normalizeKey(key), value]));
  const pick = (...keys: string[]) => {
    for (const key of keys) { const value = normalized.get(normalizeKey(key)); if (value !== undefined && value !== null) return String(value).trim(); }
    return "";
  };
  const mapped = new Set(["TimeDate", "Name", "Email", "ContactNumber", "Mobile", "Phone", "CollegeName", "Class", "Year", "Course", "StartingBatch", "CompanyCollaboration", "Status", "FollowupNotes", "FollowupDate", "NextFollowupDate", "LastFollowupDate", "CrmLeadId", "LeadId", "UploadedAt", "CrmUploadedAt"]);
  const name = pick("Name", "Student Name", "Full Name");
  const date = pick("Time & Date", "Date", "Created At");
  const phone = pick("Contact Number", "Mobile Number", "Mobile", "Phone", "Phone Number");
  const email = pick("Email", "Email Address");
  return {
    ...emptyLead(), name, email, phone, college: pick("College Name", "College", "Institute"),
    academicYear: pick("Academic Year", "Year", "Class"), degree: pick("Degree", "Branch", "Degree / Branch", "Program"),
    course: pick("Course Interested In", "Interested Course", "Course"), startingBatch: pick("Starting Batch", "Batch"),
    companyCollaboration: pick("Company Collaboration"), status: pick("Status", "Lead Status") || "New Lead",
    lastFollowUp: toISODate(pick("Last Follow-up Date", "Follow-up Date", "Last Contacted")),
    nextFollowUp: toISODate(pick("Next Follow-up Date", "Next Follow-up")),
    createdAt: toISODateTime(date) || new Date().toISOString(), uploadedAt: toISODateTime(pick("Uploaded At", "CRM Uploaded At")) || undefined, updatedAt: new Date().toISOString(),
    notes: pick("Follow-up Notes", "Notes", "Followup Notes") ? [{ id: crypto.randomUUID(), createdAt: new Date().toISOString(), kind: "note", text: pick("Follow-up Notes", "Notes", "Followup Notes") }] : [],
    extra: Object.fromEntries(Object.entries(row).filter(([key]) => !mapped.has(normalizeKey(key)))),
  };
}

function toISODate(value: string) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
}
function toISODateTime(value: string) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}
