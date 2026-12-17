"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownUp, ArrowDownToLine, ArrowUpFromLine, Bell, CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Download, Ellipsis, FileSpreadsheet, GraduationCap, LayoutDashboard, List, Mail, MessageCircle, MoreHorizontal, Phone, Plus, Search, Settings, SlidersHorizontal, Sparkles, SquareKanban, Users, X, Trash2, Pencil, Eye, NotebookPen, CheckCircle2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { emptyLead, LEAD_STATUSES, mapRowToLead, type Interaction, type Lead, type LeadStatus } from "@/lib/crm";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

const statusTone: Record<string, string> = {
  "New Lead": "new", Interested: "interested", "Not Interested": "quiet", "Not Picked Up": "amber",
  "Call Back Required": "amber", "Parent Discussion": "violet", "Disconnected Call": "quiet", "Wrong Number": "quiet",
  "Follow-up Required": "amber", "Brochure Sent": "blue", "Details Shared": "blue", "Course Discussion": "violet",
  "Payment Discussion": "violet", "Converted / Enrolled": "green", "Not Reachable": "quiet",
};
const navItems = [
  { name: "Dashboard", icon: LayoutDashboard, key: "Dashboard" }, { name: "All Leads", icon: Users, key: "All Leads" },
  { name: "New Leads", icon: Sparkles, key: "New Lead" }, { name: "Interested Students", icon: CheckCircle2, key: "Interested" },
  { name: "Follow-ups", icon: CalendarDays, key: "Follow-ups" }, { name: "Converted Students", icon: GraduationCap, key: "Converted / Enrolled" },
];
const shortDate = (value: string) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—";
const displayDateTime = (value: string) => value ? new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const importDate = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10); };
const onlyDigits = (phone: string) => phone.replace(/\D/g, "");
const today = () => new Date().toISOString().slice(0, 10);

export default function Home() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState("Dashboard");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("Recently Added");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterCollege, setFilterCollege] = useState("");
  const [filterCourse, setFilterCourse] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterDegree, setFilterDegree] = useState("");
  const [filterFollowUp, setFilterFollowUp] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [modal, setModal] = useState<"lead" | "detail" | "note" | "import" | "auth" | "settings" | null>(null);
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [formLead, setFormLead] = useState<Lead>(emptyLead());
  const [noteText, setNoteText] = useState("");
  const [notice, setNotice] = useState("");
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [customStatuses, setCustomStatuses] = useState<string[]>([]);
  const [customStatusInput, setCustomStatusInput] = useState("");
  const [importRows, setImportRows] = useState<Lead[]>([]);
  const [importSourceRows, setImportSourceRows] = useState<Record<string, unknown>[]>([]);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [importMapping, setImportMapping] = useState<Record<string, string>>({});
  const [importStats, setImportStats] = useState<{ imported: number; duplicates: number; skipped: number; failed: number; notesFailed: number } | null>(null);
  const [importProgress, setImportProgress] = useState<{ completed: number; total: number } | null>(null);
  const [lastImportAt, setLastImportAt] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const announce = useCallback((message: string) => { setNotice(message); window.setTimeout(() => setNotice(""), 3200); }, []);
  const fetchLeads = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data, error } = await supabase.from("leads").select("*, interactions(*)").order("created_at", { ascending: false }).limit(5000);
    if (error) announce(`Could not load leads: ${error.message}`);
    else {
      setLeads((data ?? []).map(fromDbLead));
    }
    setLoading(false);
  }, [announce]);

  useEffect(() => {
    queueMicrotask(() => {
      try { setCustomStatuses(JSON.parse(localStorage.getItem("yhills-custom-statuses") || "[]")); } catch { setCustomStatuses([]); }
    });
    if (!supabase) { queueMicrotask(() => { setLeads([]); setLoading(false); }); return; }
    let alive = true;
    let changesChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    const watchWorkspace = (ownerId: string) => {
      if (changesChannel) void supabase!.removeChannel(changesChannel);
      changesChannel = supabase!.channel(`crm-live-${ownerId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `owner_id=eq.${ownerId}` }, () => { void fetchLeads(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "interactions", filter: `owner_id=eq.${ownerId}` }, () => { void fetchLeads(); })
        .subscribe();
    };
    const init = async () => {
      const { data: { session } } = await supabase!.auth.getSession();
      if (!alive) return;
      setUser(session?.user ?? null);
      if (!session) { setLeads([]); setLoading(false); return; }
      watchWorkspace(session.user.id);
      await fetchLeads();
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session) { watchWorkspace(session.user.id); void fetchLeads(); } else { if (changesChannel) void supabase!.removeChannel(changesChannel); changesChannel = null; setLeads([]); setLoading(false); }
    });
    void init();
    return () => { alive = false; subscription.unsubscribe(); if (changesChannel) void supabase!.removeChannel(changesChannel); };
  }, [fetchLeads]);

  const stats = useMemo(() => ({
    total: leads.length,
    fresh: leads.filter(l => l.status === "New Lead").length,
    interested: leads.filter(l => l.status === "Interested").length,
    followups: leads.filter(l => l.status === "Follow-up Required" || l.status === "Call Back Required").length,
    converted: leads.filter(l => l.status === "Converted / Enrolled").length,
    today: leads.filter(l => l.nextFollowUp === today()).length,
    parents: leads.filter(l => l.status === "Parent Discussion").length,
    notInterested: leads.filter(l => l.status === "Not Interested").length,
  }), [leads]);

  const filtered = useMemo(() => {
    let result = [...leads];
    if (section === "New Lead" || section === "Interested" || section === "Converted / Enrolled") result = result.filter(l => l.status === section);
    if (section === "Follow-ups") result = result.filter(l => Boolean(l.nextFollowUp) || !l.lastFollowUp);
    if (filterStatus) result = result.filter(l => l.status === filterStatus);
    if (filterCollege) result = result.filter(l => l.college === filterCollege);
    if (filterCourse) result = result.filter(l => l.course === filterCourse);
    if (filterYear) result = result.filter(l => l.academicYear === filterYear);
    if (filterDegree) result = result.filter(l => l.degree === filterDegree);
    if (filterFollowUp === "Overdue") result = result.filter(l => l.nextFollowUp && l.nextFollowUp < today());
    if (filterFollowUp === "Today") result = result.filter(l => l.nextFollowUp === today());
    if (filterFollowUp === "Upcoming") result = result.filter(l => l.nextFollowUp > today());
    if (filterFollowUp === "Not scheduled") result = result.filter(l => !l.nextFollowUp);
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(l => [l.name, l.phone, l.email, l.college, l.course, l.degree, l.academicYear, l.status].some(v => v.toLowerCase().includes(q)));
    }
    result.sort((a, b) => {
      if (sort === "Oldest Leads") return a.createdAt.localeCompare(b.createdAt);
      if (sort === "Recently Contacted") return b.updatedAt.localeCompare(a.updatedAt);
      if (sort === "Upcoming Follow-ups") return (a.nextFollowUp || "9999").localeCompare(b.nextFollowUp || "9999");
      return (b.uploadedAt || b.createdAt).localeCompare(a.uploadedAt || a.createdAt);
    });
    return result;
  }, [leads, section, filterStatus, filterCollege, filterCourse, filterYear, filterDegree, filterFollowUp, search, sort]);

  const colleges = useMemo(() => [...new Set(leads.map(l => l.college).filter(Boolean))].sort(), [leads]);
  const courses = useMemo(() => [...new Set(leads.map(l => l.course).filter(Boolean))].sort(), [leads]);
  const years = useMemo(() => [...new Set(leads.map(l => l.academicYear).filter(Boolean))].sort(), [leads]);
  const degrees = useMemo(() => [...new Set(leads.map(l => l.degree).filter(Boolean))].sort(), [leads]);
  const statusList = [...LEAD_STATUSES, ...customStatuses];

  async function persistLead(lead: Lead) {
    if (!supabase || !user) { announce("Connect the CRM to Supabase before saving leads."); return false; }
    const payload = toDbLead(lead, user.id);
    const { error } = await supabase.from("leads").upsert(payload).select().single();
    if (error) { announce(`Save failed: ${error.message}`); return false; }
    setLeads(prev => { const exists = prev.some(l => l.id === lead.id); return exists ? prev.map(l => l.id === lead.id ? lead : l) : [lead, ...prev]; });
    return true;
  }

  async function persistInteraction(leadId: string, interaction: Interaction) {
    if (!supabase || !user) { announce("Connect the CRM to Supabase before saving interactions."); return false; }
    const { error } = await supabase.from("interactions").insert({ id: interaction.id, lead_id: leadId, owner_id: user.id, kind: interaction.kind, text: interaction.text, created_at: interaction.createdAt });
    if (error) { announce(`Could not save interaction: ${error.message}`); return false; }
    return true;
  }

  function updateStatus(id: string, status: LeadStatus) {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    const now = new Date().toISOString();
    const interaction: Interaction = { id: crypto.randomUUID(), createdAt: now, kind: "status", text: `Status changed to ${status}` };
    const updated = { ...lead, status, updatedAt: now, notes: [interaction, ...lead.notes] };
    void (async () => { const ok = await persistLead(updated); if (ok) { await persistInteraction(id, interaction); announce("Lead status updated"); } })();
  }

  async function saveLead(e: React.FormEvent) {
    e.preventDefault();
    if (!formLead.name.trim()) { announce("Student name is required"); return; }
    const duplicate = leads.find(l => l.id !== formLead.id && ((formLead.phone && onlyDigits(l.phone) === onlyDigits(formLead.phone)) || (formLead.email && l.email.toLowerCase() === formLead.email.toLowerCase())));
    if (duplicate) { announce(`Duplicate lead matches ${duplicate.name}`); return; }
    const updated = { ...formLead, updatedAt: new Date().toISOString() };
    if (await persistLead(updated)) { setModal(null); announce("Lead saved"); }
  }

  async function saveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLead || !noteText.trim()) return;
    const now = new Date().toISOString();
    const interaction: Interaction = editingNoteId ? { id: editingNoteId, createdAt: now, kind: "note", text: noteText.trim() } : { id: crypto.randomUUID(), createdAt: now, kind: "note", text: noteText.trim() };
    const updated = { ...activeLead, notes: editingNoteId ? activeLead.notes.map(note => note.id === editingNoteId ? interaction : note) : [interaction, ...activeLead.notes], lastFollowUp: today(), updatedAt: now };
    const ok = await persistLead(updated);
    if (ok) {
      if (editingNoteId && supabase) {
        const { error } = await supabase.from("interactions").update({ text: interaction.text, created_at: interaction.createdAt }).eq("id", editingNoteId);
        if (error) announce(`Note update failed: ${error.message}`);
      } else if (!editingNoteId) await persistInteraction(updated.id, interaction);
      setActiveLead(updated); setNoteText(""); setEditingNoteId(null); setModal(null); announce(editingNoteId ? "Note updated" : "Note added to interaction history");
    }
  }

  async function deleteLead(id: string) {
    const lead = leads.find(l => l.id === id);
    if (!lead || !window.confirm(`Delete ${lead.name}'s lead? This cannot be undone.`)) return;
    if (!supabase || !user) { announce("Connect the CRM to Supabase before deleting leads."); return; }
    const { error } = await supabase.from("leads").delete().eq("id", id);
    if (error) { announce(`Delete failed: ${error.message}`); return; }
    setLeads(prev => prev.filter(l => l.id !== id)); setSelected(prev => prev.filter(s => s !== id)); setModal(null); announce("Lead deleted");
  }

  async function bulkDelete() {
    if (!selected.length || !window.confirm(`Delete ${selected.length} selected leads? This cannot be undone.`)) return;
    if (!supabase || !user) { announce("Connect the CRM to Supabase before deleting leads."); return; }
    const { error } = await supabase.from("leads").delete().in("id", selected);
    if (error) { announce(`Bulk delete failed: ${error.message}`); return; }
    setLeads(prev => prev.filter(l => !selected.includes(l.id))); setSelected([]); announce("Selected leads deleted");
  }

  async function deleteAllLeads() {
    if (!leads.length || !window.confirm(`Delete all ${leads.length} leads from this workspace? This cannot be undone.`)) return;
    if (!supabase || !user) { announce("Connect the CRM to Supabase before deleting leads."); return; }
    const { error } = await supabase.from("leads").delete().eq("owner_id", user.id);
    if (error) { announce(`Could not delete all leads: ${error.message}`); return; }
    setLeads([]); setSelected([]); setActiveLead(null); setModal(null); announce("All leads deleted");
  }

  async function downloadSampleSheet() {
    const XLSX = await import("xlsx");
    const headers = ["Time & Date", "Name", "Email", "Contact Number", "College Name", "Class", "Year", "Degree / Branch", "Course", "Starting Batch", "Company Collaboration", "Status", "Follow-up Notes", "Last Follow-up Date", "Next Follow-up Date", "CRM Lead ID", "Uploaded At"];
    const sheet = XLSX.utils.aoa_to_sheet([headers]);
    sheet["!cols"] = headers.map(header => ({ wch: Math.max(16, header.length + 3) }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "YHills Leads");
    XLSX.writeFile(workbook, "yhills-sample-leads.xlsx");
    announce("Sample sheet downloaded");
  }

  async function bulkStatus(status: string) {
    const targets = leads.filter(l => selected.includes(l.id));
    for (const lead of targets) await updateStatus(lead.id, status);
    setSelected([]); announce(`Updated ${targets.length} leads`);
  }

  function openAdd() { setFormLead(emptyLead()); setModal("lead"); }
  function openEdit(lead: Lead) { setFormLead({ ...lead }); setModal("lead"); }
  function openDetail(lead: Lead) { setActiveLead(lead); setModal("detail"); }
  function openNote(lead: Lead) { setActiveLead(lead); setEditingNoteId(null); setNoteText(""); setModal("note"); }
  function openEditNote(lead: Lead, note: Interaction) { setActiveLead(lead); setEditingNoteId(note.id); setNoteText(note.text); setModal("note"); }

  async function handleImportFile(file?: File) {
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const bytes = await file.arrayBuffer();
      const workbook = XLSX.read(bytes, { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const mapped = rows.map(mapRowToLead);
      setImportSourceRows(rows);
      setImportHeaders(rows[0] ? Object.keys(rows[0]) : []);
      setImportMapping({});
      setImportRows(mapped);
      setImportStats(null);
      setModal("import");
    } catch { announce("Could not read the file. Check that it is a valid Excel or CSV file."); }
  }

  async function commitImport() {
    if (!supabase) { announce("The CRM database is not configured. Contact your administrator."); return; }
    if (!user) { announce("Sign in to your CRM account before importing leads."); setModal("auth"); return; }
    let imported = 0, duplicates = 0, skipped = 0;
    let failed = 0, notesFailed = 0;
    const uploadedAt = new Date().toISOString();
    const knownPhones = new Set(leads.map(l => onlyDigits(l.phone)).filter(Boolean));
    const knownEmails = new Set(leads.map(l => l.email.toLowerCase()).filter(Boolean));
    const valid: Lead[] = [];
    for (const row of importRows) {
      if (!row.name.trim()) { skipped++; continue; }
      const phone = onlyDigits(row.phone), email = row.email.toLowerCase();
      if ((phone && knownPhones.has(phone)) || (email && knownEmails.has(email))) { duplicates++; continue; }
      if (phone) knownPhones.add(phone); if (email) knownEmails.add(email);
      valid.push({ ...row, uploadedAt });
    }
    const batchSize = 100;
    const importedRows: Record<string, unknown>[] = [];
    const importedLeads: Lead[] = [];
    setImportProgress({ completed: 0, total: valid.length });
    try {
      for (let offset = 0; offset < valid.length; offset += batchSize) {
        const batch = valid.slice(offset, offset + batchSize);
        const { data, error } = await supabase.from("leads").insert(batch.map(l => toDbLead(l, user.id))).select();
        if (error) {
          failed = valid.length - imported;
          announce(imported ? `Imported ${imported} leads; the remaining ${failed} could not be saved: ${error.message}` : `Import failed: ${error.message}`);
          break;
        }
        const rows = data ?? [];
        const leadsById = new Map(batch.map(lead => [lead.id, lead]));
        importedLeads.push(...rows.map(row => {
          const lead = leadsById.get(String(row.id));
          return { ...fromDbLead(row), notes: lead?.notes ?? [] };
        }));
        imported += rows.length;
        setImportProgress({ completed: imported, total: valid.length });
      }

      const interactions = importedLeads.flatMap(lead => lead.notes.map(note => ({ id: note.id, owner_id: user.id, lead_id: lead.id, kind: note.kind, text: note.text, created_at: note.createdAt })));
      for (let offset = 0; offset < interactions.length; offset += batchSize) {
        const { error } = await supabase.from("interactions").insert(interactions.slice(offset, offset + batchSize));
        if (error) notesFailed += Math.min(batchSize, interactions.length - offset);
      }
      if (importedRows.length) setLeads(prev => [...importedLeads, ...prev]);
    } catch (error) {
      failed = valid.length - imported;
      announce(`Imported ${imported} leads before an unexpected error${error instanceof Error ? `: ${error.message}` : "."}`);
    } finally {
      setImportProgress(null);
    }
    setImportStats({ imported, duplicates, skipped, failed, notesFailed });
    setLastImportAt(uploadedAt);
    if (!failed && !notesFailed) announce(`${imported} imported · ${duplicates} duplicates · ${skipped} skipped`);
  }

  function applyImportMapping(field: string, header: string) {
    const nextMapping = { ...importMapping, [field]: header };
    setImportMapping(nextMapping);
    const fields = Object.keys(nextMapping);
    setImportRows(importSourceRows.map((row, index) => {
      const base = mapRowToLead(row);
      const overrides: Record<string, string> = {};
      fields.forEach(key => {
        const source = nextMapping[key];
        if (source && row[source] !== undefined && row[source] !== null) overrides[key] = String(row[source]).trim();
      });
      if (overrides.nextFollowUp) overrides.nextFollowUp = importDate(overrides.nextFollowUp);
      if (overrides.lastFollowUp) overrides.lastFollowUp = importDate(overrides.lastFollowUp);
      const merged = { ...base, ...overrides } as Lead;
      if (overrides.notes) merged.notes = [{ id: `import-note-${index}`, createdAt: new Date().toISOString(), kind: "note", text: overrides.notes }];
      return merged;
    }));
  }

  async function exportLeads() {
    const XLSX = await import("xlsx");
    const rows = filtered.map(l => ({
      "Student Name": l.name, Email: l.email, "Contact Number": l.phone, "College Name": l.college,
      "Academic Year": l.academicYear, Degree: l.degree, Course: l.course, "Starting Batch": l.startingBatch,
      "Company Collaboration": l.companyCollaboration, Status: l.status, "Last Follow-up Date": l.lastFollowUp,
      "Next Follow-up Date": l.nextFollowUp, "Created At": l.createdAt, "Uploaded At": l.uploadedAt ?? "", "Follow-up Notes": l.notes.map(n => `${new Date(n.createdAt).toLocaleString()}: ${n.text}`).join(" | "), ...l.extra,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, sheet, "YHills Leads");
    XLSX.writeFile(workbook, `yhills-leads-${today()}.xlsx`);
    announce(`${rows.length} leads exported`);
  }

  async function submitAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const identifier = authEmail.trim();
    const email = identifier.includes("@") ? identifier : `${identifier.toLowerCase().replace(/[^a-z0-9_.-]/g, "-")}@yhills.local`;
    const { error } = await supabase.auth.signInWithPassword({ email, password: authPassword });
    if (error) announce(error.message === "Invalid login credentials" ? "Username or password is incorrect." : error.message);
    else { setAuthPassword(""); setModal(null); announce("Signed in"); }
  }

  const chartData = useMemo(() => [
    { day: "Mon", leads: Math.max(1, Math.round(stats.total * .12)) }, { day: "Tue", leads: Math.max(1, Math.round(stats.total * .18)) },
    { day: "Wed", leads: Math.max(1, Math.round(stats.total * .15)) }, { day: "Thu", leads: Math.max(1, Math.round(stats.total * .23)) },
    { day: "Fri", leads: Math.max(1, Math.round(stats.total * .2)) }, { day: "Sat", leads: Math.max(1, Math.round(stats.total * .1)) }, { day: "Sun", leads: Math.max(1, Math.round(stats.total * .08)) },
  ], [stats.total]);

  const title = section === "Dashboard" ? "Dashboard" : section === "Follow-ups" ? "Follow-up center" : section === "All Leads" ? "All leads" : section === "New Lead" ? "New leads" : section === "Interested" ? "Interested students" : "Converted students";
  const todayFollowups = leads.filter(l => l.nextFollowUp === today());
  const overdueFollowups = leads.filter(l => l.nextFollowUp && l.nextFollowUp < today());
  const noContact = leads.filter(l => !l.lastFollowUp);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><span>Y</span></div><div><strong>YHills</strong><small>LEAD WORKSPACE</small></div><button className="mobile-close icon-btn" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18}/></button></div>
        <button className="workspace-switch"><div className="workspace-avatar">Y</div><div><b>YHills Academy</b><small>Education · Workspace</small></div><ChevronDown size={15}/></button>
        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">{navItems.map(item => <button key={item.name} className={`nav-item ${section === item.key ? "active" : ""}`} onClick={() => { setSection(item.key); setMobileNav(false); }}><item.icon size={17}/><span>{item.name}</span>{item.name === "Follow-ups" && stats.today > 0 && <em>{stats.today}</em>}</button>)}</nav>
        <div className="nav-label tools-label">TOOLS</div>
        <button className="nav-item" onClick={() => { if (!supabase) announce("The CRM database is not configured. Contact your administrator."); else if (!user) { announce("Sign in to your CRM account to import your spreadsheet."); setModal("auth"); } else fileRef.current?.click(); }}><ArrowUpFromLine size={17}/><span>Import Excel</span></button>
        <button className="nav-item" onClick={exportLeads}><ArrowDownToLine size={17}/><span>Export leads</span></button>
        <button className="nav-item" onClick={() => void downloadSampleSheet()}><FileSpreadsheet size={17}/><span>Download sample sheet</span></button>
        <button className="nav-item danger-text" onClick={() => void deleteAllLeads()}><Trash2 size={17}/><span>Delete all leads</span></button>
        <button className="nav-item" onClick={() => setModal("settings")}><Settings size={17}/><span>Settings</span></button>
        <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-spark"><Sparkles size={16}/></div><strong>Your pipeline, at a glance</strong><p>Keep every conversation moving forward.</p><button onClick={() => setSection("Follow-ups")}>View follow-ups <ChevronRight size={14}/></button></div><div className="user-profile"><div className="user-avatar">{user?.email?.[0]?.toUpperCase() || "Y"}</div><div className="user-info"><b>{user?.email || "YHills Admin"}</b><small>{isSupabaseConfigured ? "Administrator" : "Setup required"}</small></div><button className="icon-btn" aria-label="Profile options" onClick={() => user ? void supabase?.auth.signOut() : setModal("auth")}><Ellipsis size={18}/></button></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-btn" onClick={() => setMobileNav(true)} aria-label="Open navigation"><List size={20}/></button><div className="breadcrumb">Workspace <ChevronRight size={13}/> <b>{title}</b></div></div><div className="topbar-right"><div className="top-search"><Search size={16}/><input placeholder="Search anything..." value={search} onChange={e => setSearch(e.target.value)}/><kbd>⌘ K</kbd></div><button className="icon-btn top-icon" title="Help"><CircleHelp size={18}/></button><button className="icon-btn top-icon notification" title="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">{user?.email?.[0]?.toUpperCase() || "Y"}</div></div></header>

        <div className="page-content">
          {section === "Dashboard" && <>
            <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> MONDAY, DECEMBER 15, 2026</div><h1>Good morning, {user?.email?.split("@")[0] || "team"} <span>✦</span></h1><p>Here&apos;s what&apos;s happening with your student pipeline today.</p></div><div className="welcome-actions"><button className="button secondary" onClick={exportLeads}><Download size={16}/> Export</button><button className="button primary" onClick={openAdd}><Plus size={17}/> Add new lead</button></div></div>
            <div className="dashboard-search"><Search size={18}/><input aria-label="Search leads" placeholder="Search students by name, phone, email, college, course or status..." value={search} onChange={e => setSearch(e.target.value)}/>{search && <button className="clear-filters" onClick={() => setSearch("")}>Clear</button>}</div>
            <section className="stats-grid">
              <StatCard title="Total leads" value={stats.total} icon={<Users size={17}/>} tint="blue" sub="Across your pipeline"/>
              <StatCard title="New leads" value={stats.fresh} icon={<Sparkles size={17}/>} tint="purple" sub="Ready to connect"/>
              <StatCard title="Interested" value={stats.interested} icon={<Activity size={17}/>} tint="green" sub="Active opportunities"/>
              <StatCard title="Follow-ups due" value={stats.followups} icon={<Clock3 size={17}/>} tint="orange" sub="Needs a touchpoint"/>
              <StatCard title="Not interested" value={stats.notInterested} icon={<X size={17}/>} tint="orange" sub="Closed opportunities"/>
              <StatCard title="Parent discussions" value={stats.parents} icon={<Users size={17}/>} tint="blue" sub="Family conversations"/>
              <StatCard title="Converted" value={stats.converted} icon={<CheckCircle2 size={17}/>} tint="green" sub="Enrolled students"/>
              <StatCard title="Today's follow-ups" value={stats.today} icon={<CalendarDays size={17}/>} tint="purple" sub="Scheduled for today"/>
            </section>
            <section className="dashboard-panels"><div className="panel chart-panel"><div className="panel-heading"><div><h2>Lead activity</h2><p>Your lead generation overview</p></div><button className="select-mini">This week <ChevronDown size={13}/></button></div><div className="chart-legend"><span><i/> New leads</span><strong>{stats.total}<small> total leads</small></strong></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 8, right: 3, left: -28, bottom: 0 }}><CartesianGrid vertical={false} stroke="#eef0f4" strokeDasharray="4 5"/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#9199a8", fontSize: 11 }}/><Tooltip cursor={{ fill: "#f5f6fb" }} contentStyle={{ border: "1px solid #e8ebf1", borderRadius: 10, fontSize: 12 }}/><Bar dataKey="leads" fill="#5b5ce2" radius={[5,5,0,0]} maxBarSize={27}/></BarChart></ResponsiveContainer></div></div><div className="panel pipeline-panel"><div className="panel-heading"><div><h2>Pipeline snapshot</h2><p>Student distribution by status</p></div><button className="icon-btn" onClick={() => setSection("All Leads")} aria-label="View all leads"><MoreHorizontal size={19}/></button></div><div className="pipeline-total"><strong>{stats.total}</strong><span>total students</span><div className="pipeline-bar"><i style={{width: `${stats.total ? stats.interested / stats.total * 100 : 0}%`}}/><i style={{width: `${stats.total ? stats.followups / stats.total * 100 : 0}%`}}/><i style={{width: `${stats.total ? stats.converted / stats.total * 100 : 0}%`}}/></div></div><div className="pipeline-legend"><PipelineRow color="purple" label="Interested" count={stats.interested} total={stats.total}/><PipelineRow color="orange" label="Follow-up required" count={stats.followups} total={stats.total}/><PipelineRow color="green" label="Converted" count={stats.converted} total={stats.total}/><PipelineRow color="gray" label="Other stages" count={Math.max(0, stats.total - stats.interested - stats.followups - stats.converted)} total={stats.total}/></div></div></section>
            <div className="section-heading lead-section-heading"><div><div className="eyebrow">YOUR PIPELINE</div><h2>{search.trim() ? "Search results" : "Recently added leads"} <span className="count-pill">{search.trim() ? filtered.length : leads.length}</span></h2></div><button className="text-button" onClick={() => setSection("All Leads")}>View all leads <ChevronRight size={15}/></button></div>
            {renderLeads(search.trim() ? filtered : filtered.slice(0, 3))}
          </>}

          {section !== "Dashboard" && <>
            <div className="welcome-row compact-welcome"><div><div className="eyebrow">{section === "Follow-ups" ? "STAY IN THE LOOP" : "YOUR PIPELINE"}</div><h1>{title}</h1><p>{section === "Follow-ups" ? "Every next conversation, right on time." : "Manage student relationships from one place."}</p></div><div className="welcome-actions"><button className="button secondary" onClick={exportLeads}><Download size={16}/> Export</button><button className="button primary" onClick={openAdd}><Plus size={17}/> Add new lead</button></div></div>
            {section === "Follow-ups" && <div className="followup-overview"><div className="followup-summary overdue"><div><span>OVERDUE</span><b>{overdueFollowups.length}</b><small>Needs attention</small></div><Clock3 size={18}/></div><div className="followup-summary today"><div><span>DUE TODAY</span><b>{todayFollowups.length}</b><small>Scheduled touchpoints</small></div><CalendarDays size={18}/></div><div className="followup-summary no-contact"><div><span>NOT CONTACTED</span><b>{noContact.length}</b><small>First call pending</small></div><Phone size={18}/></div></div>}
            <div className="toolbar"><div className="toolbar-search"><Search size={16}/><input placeholder="Search by name, phone, email or college..." value={search} onChange={e => setSearch(e.target.value)}/><kbd>⌘ K</kbd></div><button className={`button secondary filter-button ${showFilters ? "selected" : ""}`} onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={15}/> Filters {(filterStatus || filterCollege || filterCourse || filterYear) && <span className="filter-count">{[filterStatus,filterCollege,filterCourse,filterYear].filter(Boolean).length}</span>}</button><label className="sort-select"><ArrowDownUp size={15}/><select value={sort} onChange={e => setSort(e.target.value)}><option>Recently Added</option><option>Oldest Leads</option><option>Recently Contacted</option><option>Upcoming Follow-ups</option></select><ChevronDown size={13}/></label><div className="view-toggle"><button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")} aria-label="Grid view"><SquareKanban size={16}/></button><button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-label="List view"><List size={16}/></button></div></div>
            {showFilters && <div className="filter-panel"><FilterSelect label="Status" value={filterStatus} values={statusList} onChange={setFilterStatus}/><FilterSelect label="College" value={filterCollege} values={colleges} onChange={setFilterCollege}/><FilterSelect label="Academic year" value={filterYear} values={years} onChange={setFilterYear}/><FilterSelect label="Degree" value={filterDegree} values={degrees} onChange={setFilterDegree}/><FilterSelect label="Course" value={filterCourse} values={courses} onChange={setFilterCourse}/><FilterSelect label="Follow-up" value={filterFollowUp} values={["Overdue", "Today", "Upcoming", "Not scheduled"]} onChange={setFilterFollowUp}/><button className="clear-filters" onClick={() => {setFilterStatus("");setFilterCollege("");setFilterYear("");setFilterCourse("");setFilterDegree("");setFilterFollowUp("");}}>Clear all</button></div>}
            {section === "Follow-ups" && <div className="followup-tabs"><button className="active">All follow-ups <span>{overdueFollowups.length + todayFollowups.length + leads.filter(l => l.nextFollowUp && l.nextFollowUp > today()).length}</span></button><button onClick={() => setSort("Upcoming Follow-ups")}>Upcoming</button><button onClick={() => setFilterStatus("Follow-up Required")}>Needs attention</button></div>}
            <div className="results-line"><span>Showing <b>{filtered.length}</b> {filtered.length === 1 ? "student" : "students"}</span><button onClick={() => {setSearch("");setFilterStatus("");setFilterCollege("");setFilterCourse("");setFilterYear("");setFilterDegree("");setFilterFollowUp("");}}>Reset filters</button></div>
            {selected.length > 0 && <div className="bulk-toolbar"><b>{selected.length} selected</b><label>Update status <select defaultValue="" onChange={e => e.target.value && void bulkStatus(e.target.value)}><option value="" disabled>Choose status...</option>{statusList.map(s => <option key={s}>{s}</option>)}</select></label><button className="danger-text" onClick={bulkDelete}><Trash2 size={15}/> Delete selected</button><button className="icon-btn" onClick={() => setSelected([])} aria-label="Clear selection"><X size={17}/></button></div>}
            {renderLeads(filtered)}
            {section === "Follow-ups" && <div className="followup-categories"><FollowupList title="Overdue follow-ups" leads={overdueFollowups} tone="red" onOpen={openDetail}/><FollowupList title="Today's follow-ups" leads={todayFollowups} tone="orange" onOpen={openDetail}/><FollowupList title="Not contacted yet" leads={noContact.slice(0, 5)} tone="blue" onOpen={openDetail}/></div>}
          </>}
        </div>
      </main>

      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={e => { void handleImportFile(e.target.files?.[0]); e.target.value = ""; }}/>
      {notice && <div className="toast"><Check size={16}/>{notice}</div>}

      {modal === "lead" && <Modal title={leads.some(l => l.id === formLead.id) ? "Edit student lead" : "Add a new lead"} subtitle="Keep student details up to date." onClose={() => setModal(null)} wide><form className="lead-form" onSubmit={saveLead}><FormField label="Student name" required><input autoFocus value={formLead.name} onChange={e => setFormLead({...formLead,name:e.target.value})} placeholder="e.g. Aarav Sharma"/></FormField><FormField label="College name"><input value={formLead.college} onChange={e => setFormLead({...formLead,college:e.target.value})} placeholder="University or college"/></FormField><FormField label="Email address"><input type="email" value={formLead.email} onChange={e => setFormLead({...formLead,email:e.target.value})} placeholder="student@email.com"/></FormField><FormField label="Mobile number"><input value={formLead.phone} onChange={e => setFormLead({...formLead,phone:e.target.value})} placeholder="+91 98765 43210"/></FormField><FormField label="Academic year"><input value={formLead.academicYear} onChange={e => setFormLead({...formLead,academicYear:e.target.value})} placeholder="e.g. 3rd Year"/></FormField><FormField label="Degree / branch"><input value={formLead.degree} onChange={e => setFormLead({...formLead,degree:e.target.value})} placeholder="e.g. B.Tech · CSE"/></FormField><FormField label="Interested course"><input value={formLead.course} onChange={e => setFormLead({...formLead,course:e.target.value})} placeholder="e.g. Data Science"/></FormField><FormField label="Starting batch"><input value={formLead.startingBatch} onChange={e => setFormLead({...formLead,startingBatch:e.target.value})} placeholder="e.g. Jan 2026"/></FormField><FormField label="Lead status"><select value={formLead.status} onChange={e => setFormLead({...formLead,status:e.target.value})}>{statusList.map(s => <option key={s}>{s}</option>)}</select></FormField><FormField label="Next follow-up"><input type="date" value={formLead.nextFollowUp} onChange={e => setFormLead({...formLead,nextFollowUp:e.target.value})}/></FormField><div className="form-actions"><button type="button" className="button secondary" onClick={() => setModal(null)}>Cancel</button><button className="button primary"><Check size={16}/> Save lead</button></div></form></Modal>}

      {modal === "note" && activeLead && <Modal title={editingNoteId ? "Edit interaction note" : "Add interaction note"} subtitle={`${editingNoteId ? "Update the interaction record for" : "Add a follow-up record for"} ${activeLead.name}.`} onClose={() => setModal(null)}><form className="note-form" onSubmit={saveNote}><label>What happened?</label><textarea autoFocus rows={5} value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Call outcome, student interest, parent discussion, brochure shared..."/><FormField label="Next follow-up date"><input type="date" value={activeLead.nextFollowUp} onChange={e => setActiveLead({...activeLead,nextFollowUp:e.target.value})}/></FormField><div className="form-actions"><button type="button" className="button secondary" onClick={() => setModal(null)}>Cancel</button><button className="button primary"><NotebookPen size={16}/> {editingNoteId ? "Update note" : "Save note"}</button></div></form></Modal>}

      {modal === "detail" && activeLead && <Modal title={activeLead.name} subtitle={`${activeLead.college || "College not added"} · ${activeLead.degree || "Degree not added"}`} onClose={() => setModal(null)} wide><div className="detail-top"><StatusBadge status={activeLead.status}/><span className="detail-date">{activeLead.uploadedAt ? "Uploaded" : "Added"} {displayDateTime(activeLead.uploadedAt || activeLead.createdAt)}</span><button className="button secondary small-button" onClick={() => openEdit(activeLead)}><Pencil size={14}/> Edit</button></div><div className="detail-grid"><DetailItem label="Email" value={activeLead.email} icon={<Mail size={15}/>}/><DetailItem label="Mobile" value={activeLead.phone} icon={<Phone size={15}/>}/><DetailItem label="Academic year" value={activeLead.academicYear} icon={<GraduationCap size={15}/>}/><DetailItem label="Interested course" value={activeLead.course} icon={<Sparkles size={15}/>}/><DetailItem label="Starting batch" value={activeLead.startingBatch} icon={<CalendarDays size={15}/>}/><DetailItem label="Next follow-up" value={shortDate(activeLead.nextFollowUp)} icon={<Clock3 size={15}/>}/></div><div className="detail-actions"><CommunicationActions lead={activeLead} announce={announce}/><button className="button secondary small-button" onClick={() => openNote(activeLead)}><NotebookPen size={14}/> Add note</button></div><div className="history-heading"><h3>Interaction history</h3><span>{activeLead.notes.length} activities</span></div><div className="history-list">{activeLead.notes.length ? activeLead.notes.map(note => <div className="history-entry" key={note.id}><div className={`history-icon ${note.kind}`}><Activity size={14}/></div><div className="history-copy"><p>{note.text}</p><time>{new Date(note.createdAt).toLocaleString()}</time></div>{note.kind === "note" && <button className="icon-btn history-edit" title="Edit note" onClick={() => openEditNote(activeLead,note)}><Pencil size={13}/></button>}</div>) : <div className="empty-history">No interactions yet. Add a note after your first conversation.</div>}</div>{Object.keys(activeLead.extra).length > 0 && <><div className="history-heading"><h3>Imported information</h3><span>Original spreadsheet fields</span></div><div className="extra-grid">{Object.entries(activeLead.extra).map(([k,v]) => <DetailItem key={k} label={k} value={String(v ?? "—")}/>)}</div></>}<div className="detail-footer"><button className="danger-text" onClick={() => void deleteLead(activeLead.id)}><Trash2 size={15}/> Delete lead</button><button className="button primary small-button" onClick={() => setModal(null)}>Done</button></div></Modal>}

      {modal === "import" && <Modal title="Import student leads" subtitle="Preview your spreadsheet before adding records." onClose={() => {if (!importProgress) {setModal(null);setImportStats(null);}}} wide>
        <div className="import-footnote">Use the <button className="text-button" onClick={() => void downloadSampleSheet()}>sample sheet</button> as your template. Keep the header row, add one student per row, and fill in Name (required). Dates should use YYYY-MM-DD; blank fields are allowed.</div>
        <div className="import-summary"><div><FileSpreadsheet size={18}/><b>{importRows.length} rows detected</b><span>All rows from the first sheet will be imported · unmatched fields preserved</span></div>{importStats && <div className="import-results"><b>{importStats.imported} imported</b><span>{importStats.duplicates} duplicates</span><span>{importStats.skipped} skipped</span>{importStats.failed > 0 && <span>{importStats.failed} failed</span>}{importStats.notesFailed > 0 && <span>{importStats.notesFailed} notes not saved</span>}<small className="import-time">Imported {displayDateTime(lastImportAt)}</small></div>}</div>
        <details className="mapping-details"><summary>Adjust column mapping <ChevronDown size={14}/></summary><p>Choose spreadsheet headings if a field was not recognized correctly. Blank mappings keep automatic detection.</p><div className="mapping-grid">{[["name","Student name"],["email","Email"],["phone","Mobile number"],["college","College"],["academicYear","Academic year"],["degree","Degree / branch"],["course","Interested course"],["startingBatch","Starting batch"],["status","Lead status"],["lastFollowUp","Last follow-up"],["nextFollowUp","Next follow-up"],["notes","Follow-up notes"]].map(([field,label])=><label key={field}>{label}<select value={importMapping[field]||""} onChange={e=>applyImportMapping(field,e.target.value)}><option value="">Automatic</option>{importHeaders.map(header=><option key={header} value={header}>{header}</option>)}</select></label>)}</div></details>
        <div className="import-table-wrap"><table className="import-table"><thead><tr><th>Name</th><th>College</th><th>Course</th><th>Phone</th><th>Email</th><th>Status</th></tr></thead><tbody>{importRows.slice(0, 8).map((l,i) => <tr key={i}><td>{l.name || <span className="muted">Missing</span>}</td><td>{l.college || "—"}</td><td>{l.course || "—"}</td><td>{l.phone || "—"}</td><td>{l.email || "—"}</td><td>{l.status}</td></tr>)}</tbody></table>{importRows.length > 8 && <div className="table-more">and {importRows.length - 8} more rows</div>}</div>
        <div className="import-footnote">Rows without a student name are skipped. Existing phone numbers and emails are treated as duplicates. Large sheets are uploaded automatically in small batches.</div>{importProgress && <div className="import-footnote" role="status">Uploading {importProgress.completed.toLocaleString()} of {importProgress.total.toLocaleString()} leads… Keep this window open until the upload finishes.</div>}<div className="form-actions"><button className="button secondary" disabled={Boolean(importProgress)} onClick={() => setModal(null)}>Cancel</button>{!importStats && <button className="button primary" disabled={Boolean(importProgress)} onClick={() => void commitImport()}><ArrowUpFromLine size={16}/>{importProgress ? ` Importing ${importProgress.completed} of ${importProgress.total}…` : ` Import all ${importRows.length} records`}</button>}{importStats && <button className="button primary" onClick={() => {setModal(null);setImportStats(null);setSection("All Leads");}}>Done</button>}</div>
      </Modal>}

      {modal === "settings" && <Modal title="Workspace settings" subtitle="Manage your YHills lead pipeline." onClose={() => setModal(null)}><form className="note-form" onSubmit={e=>{e.preventDefault();const status=customStatusInput.trim();if(!status)return;if(statusList.some(item=>item.toLowerCase()===status.toLowerCase())){announce("That status already exists");return;}const next=[...customStatuses,status];setCustomStatuses(next);localStorage.setItem("yhills-custom-statuses",JSON.stringify(next));setCustomStatusInput("");announce("Custom status added");}}><label>Custom lead statuses</label><div className="custom-status-list">{customStatuses.length?customStatuses.map(status=><span key={status}>{status}<button type="button" aria-label={`Remove ${status}`} onClick={()=>{const next=customStatuses.filter(item=>item!==status);setCustomStatuses(next);localStorage.setItem("yhills-custom-statuses",JSON.stringify(next));}}>×</button></span>):<small>No custom statuses yet.</small>}</div><input value={customStatusInput} onChange={e=>setCustomStatusInput(e.target.value)} placeholder="e.g. Scholarship Review"/><div className="form-actions"><button className="button primary"><Plus size={15}/> Add status</button></div><div className="auth-hint">Custom statuses are available in lead cards and bulk updates. Changes to leads continue to save to your selected workspace.</div></form></Modal>}

      {modal === "auth" && <Modal title="Sign in to YHills CRM" subtitle="Enter your username and password to open the workspace." onClose={() => setModal(null)}><form className="note-form" onSubmit={submitAuth}><label>Username</label><input required value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="Enter your username" autoComplete="username"/><label>Password</label><input type="password" required value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password"/><div className="auth-hint">Use the login details provided by your YHills administrator.</div><div className="form-actions"><button className="button primary">Sign in</button></div></form></Modal>}

      {!isSupabaseConfigured && <div className="auth-gate"><div className="auth-gate-card"><div className="brand-mark"><span>Y</span></div><h2>Connect your real CRM data</h2><p>This site is not connected to Supabase yet, so student records from Google Sheets cannot load. Add the Supabase project URL and public anon key to the repository Actions variables, redeploy, then configure the Sheet sync.</p><a className="button primary" href="https://github.com/MradulRaghuwanshi/Yhills-sheet-manager/blob/main/GOOGLE_SHEETS_SYNC.md" target="_blank" rel="noreferrer">Open setup guide</a></div></div>}
      {isSupabaseConfigured && !user && !modal && <div className="auth-gate"><div className="auth-gate-card"><div className="brand-mark"><span>Y</span></div><h2>Your student pipeline, in one place.</h2><p>Sign in to view and manage your YHills leads.</p><button className="button primary" onClick={() => setModal("auth")}>Sign in to workspace</button></div></div>}
    </div>
  );

  function renderLeads(items: Lead[]) {
    if (loading) return <div className="empty-state"><div className="loading-spinner"/><p>Loading your leads...</p></div>;
    if (!items.length) return <div className="empty-state"><div className="empty-icon"><Users size={24}/></div><h3>No leads found</h3><p>Try adjusting your filters, or add a new student lead.</p><button className="button primary" onClick={openAdd}><Plus size={16}/> Add new lead</button></div>;
    return <div className={view === "grid" ? "lead-grid" : "lead-list"}>{items.map(lead => <LeadCard key={lead.id} lead={lead} view={view} selected={selected.includes(lead.id)} onSelect={() => setSelected(prev => prev.includes(lead.id) ? prev.filter(id => id !== lead.id) : [...prev,lead.id])} statuses={statusList} onStatus={updateStatus} onDetail={() => openDetail(lead)} onEdit={() => openEdit(lead)} onNote={() => openNote(lead)} onDelete={() => void deleteLead(lead.id)} announce={announce}/>)}</div>;
  }
}

function fromDbLead(row: Record<string, unknown>): Lead {
  return { id: String(row.id), name: String(row.name ?? ""), email: String(row.email ?? ""), phone: String(row.phone ?? ""), college: String(row.college ?? ""), academicYear: String(row.academic_year ?? ""), degree: String(row.degree ?? ""), course: String(row.course ?? ""), startingBatch: String(row.starting_batch ?? ""), companyCollaboration: String(row.company_collaboration ?? ""), status: String(row.status ?? "New Lead"), lastFollowUp: String(row.last_follow_up ?? ""), nextFollowUp: String(row.next_follow_up ?? ""), createdAt: String(row.created_at ?? new Date().toISOString()), uploadedAt: row.uploaded_at ? String(row.uploaded_at) : undefined, updatedAt: String(row.updated_at ?? new Date().toISOString()), notes: Array.isArray(row.interactions) ? (row.interactions as Record<string, unknown>[]).map(i => ({id:String(i.id), createdAt:String(i.created_at), kind:String(i.kind) as Interaction["kind"], text:String(i.text)})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)) : [], extra: (row.extra as Record<string,unknown>) ?? {} };
}
function toDbLead(lead: Lead, ownerId: string) {
  return { id: lead.id, owner_id: ownerId, name: lead.name, email: lead.email, phone: lead.phone, college: lead.college, academic_year: lead.academicYear, degree: lead.degree, course: lead.course, starting_batch: lead.startingBatch, company_collaboration: lead.companyCollaboration, status: lead.status, last_follow_up: lead.lastFollowUp || null, next_follow_up: lead.nextFollowUp || null, created_at: lead.createdAt, uploaded_at: lead.uploadedAt ?? null, updated_at: new Date().toISOString(), extra: lead.extra };
}

function LeadCard({ lead, view, selected, onSelect, statuses, onStatus, onDetail, onEdit, onNote, onDelete, announce }: { lead: Lead; view: "grid"|"list"; selected: boolean; onSelect: () => void; statuses: string[]; onStatus: (id:string,status:string)=>void; onDetail:()=>void; onEdit:()=>void; onNote:()=>void; onDelete:()=>void; announce:(s:string)=>void }) {
  const initials = lead.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
  const overdue = Boolean(lead.nextFollowUp && lead.nextFollowUp < today());
  return <article className={`lead-card ${view === "list" ? "list-card" : ""} ${selected ? "card-selected" : ""}`}>
    <div className="card-top"><label className="select-check"><input type="checkbox" checked={selected} onChange={onSelect}/><span/></label><div className={`student-avatar avatar-${(lead.name.charCodeAt(0)||0)%5}`}>{initials || "?"}</div><div className="student-main"><button className="student-name" onClick={onDetail}>{lead.name || "Unnamed student"}</button><div className="student-college">{lead.college || "College not added"}</div></div><button className="icon-btn card-more" onClick={onEdit} aria-label="Edit lead"><MoreHorizontal size={18}/></button></div>
    <div className="card-tags"><span className="academic-tag">{lead.academicYear || "Year not added"}</span><span className="degree-tag">{lead.degree || "Degree not added"}</span></div>
    <div className="course-line"><span className="course-icon"><Sparkles size={14}/></span><span>{lead.course || "Course interest not added"}</span>{lead.startingBatch && <small>{lead.startingBatch}</small>}</div>
    <div className="uploaded-time"><CalendarDays size={12}/><span>{lead.uploadedAt ? "Uploaded" : "Added"} {displayDateTime(lead.uploadedAt || lead.createdAt)}</span></div>
    <div className="contact-lines"><a href={lead.phone ? `tel:${lead.phone}` : undefined} onClick={() => {if(!lead.phone) announce("No mobile number added");}}><Phone size={14}/><span>{lead.phone || "No phone number"}</span></a><a href={lead.email ? `mailto:${lead.email}` : undefined} onClick={() => {if(!lead.email) announce("No email address added");}}><Mail size={14}/><span>{lead.email || "No email address"}</span></a></div>
    <div className="card-footer"><div className="status-select-wrap"><span className={`status-dot ${statusTone[lead.status] || "new"}`}/><select value={lead.status} onChange={e=>onStatus(lead.id,e.target.value)} aria-label="Update lead status">{statuses.map(s=><option key={s}>{s}</option>)}</select><ChevronDown size={12}/></div><div className={`follow-date ${overdue?"overdue-text":""}`}><Clock3 size={13}/>{lead.nextFollowUp ? shortDate(lead.nextFollowUp) : "No follow-up"}</div></div>
    <div className="card-actions"><CommunicationActions lead={lead} announce={announce}/><span className="action-divider"/><button title="Add note" onClick={onNote}><NotebookPen size={15}/></button><button title="View details" onClick={onDetail}><Eye size={15}/></button><button title="Edit lead" onClick={onEdit}><Pencil size={15}/></button><button title={`Delete ${lead.name || "lead"}`} aria-label={`Delete ${lead.name || "lead"}`} onClick={onDelete}><Trash2 size={15}/></button></div>
  </article>;
}
function CommunicationActions({lead,announce}:{lead:Lead;announce:(s:string)=>void}) {
  const phone = onlyDigits(lead.phone);
  const waPhone = phone.length === 10 ? `91${phone}` : phone;
  return (
    <div className="communication-actions">
      <a title="Call student" href={lead.phone ? `tel:${lead.phone}` : undefined} onClick={event => { if (!lead.phone) { event.preventDefault(); announce("No mobile number added"); } }}><Phone size={15}/></a>
      <a title="WhatsApp student" target="_blank" rel="noreferrer" href={phone ? `https://wa.me/${waPhone}` : undefined} onClick={event => { if (!phone) { event.preventDefault(); announce("No valid mobile number added"); } }}><MessageCircle size={15}/></a>
      <a title="Email student" href={lead.email ? `mailto:${lead.email}` : undefined} onClick={event => { if (!lead.email) { event.preventDefault(); announce("No email address added"); } }}><Mail size={15}/></a>
    </div>
  );
}
function StatusBadge({status}:{status:string}) { return <span className={`status-badge ${statusTone[status]||"new"}`}><i/>{status}</span>; }
function StatCard({title,value,icon,tint,sub}:{title:string;value:number;icon:React.ReactNode;tint:string;sub:string}) { return <div className="stat-card"><div className={`stat-icon ${tint}`}>{icon}</div><div className="stat-meta"><span>{title}</span><strong>{value.toLocaleString()}</strong><small>{sub}</small></div><div className="stat-trend"><span>↗</span></div></div>; }
function PipelineRow({color,label,count,total}:{color:string;label:string;count:number;total:number}) { return <div className="pipeline-row"><span className={`pipeline-dot ${color}`}/><span>{label}</span><b>{count}</b><small>{total?Math.round(count/total*100):0}%</small></div>; }
function FilterSelect({label,value,values,onChange}:{label:string;value:string;values:string[];onChange:(v:string)=>void}) { return <label className="filter-select"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}><option value="">All {label.toLowerCase()}s</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>; }
function Modal({title,subtitle,onClose,children,wide=false}:{title:string;subtitle:string;onClose:()=>void;children:React.ReactNode;wide?:boolean}) { return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className={`modal ${wide?"modal-wide":""}`} role="dialog" aria-modal="true"><div className="modal-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-btn modal-close" onClick={onClose} aria-label="Close dialog"><X size={19}/></button></div><div className="modal-content">{children}</div></section></div>; }
function FormField({label,children,required=false}:{label:string;children:React.ReactNode;required?:boolean}) { return <label className="form-field"><span>{label}{required&&<i> *</i>}</span>{children}</label>; }
function DetailItem({label,value,icon}:{label:string;value:string;icon?:React.ReactNode}) { return <div className="detail-item">{icon&&<span>{icon}</span>}<div><small>{label}</small><b>{value||"—"}</b></div></div>; }
function FollowupList({title,leads,tone,onOpen}:{title:string;leads:Lead[];tone:string;onOpen:(l:Lead)=>void}) { return <section className="panel followup-list-panel"><div className="panel-heading"><div><h2><span className={`followup-title-dot ${tone}`}/>{title}</h2><p>{leads.length} students</p></div><ChevronRight size={17}/></div>{leads.length?leads.map(l=><button className="followup-row" key={l.id} onClick={()=>onOpen(l)}><span className={`mini-avatar avatar-${(l.name.charCodeAt(0)||0)%5}`}>{l.name.split(/\s+/).map(s=>s[0]).slice(0,2).join("")}</span><span className="followup-name"><b>{l.name}</b><small>{l.course||l.college||"Student lead"}</small></span><span className="followup-when">{shortDate(l.nextFollowUp)}</span></button>):<div className="followup-empty">All clear — no students here.</div>}</section>; }
