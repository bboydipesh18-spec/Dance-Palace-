import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Search,
  Plus,
  Check,
  AlertTriangle,
  Ticket,
  LayoutDashboard,
  Sparkles,
  X,
  Loader2,
  RotateCcw,
  Trash2,
  Ban,
  Undo2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  User,
  Lock,
  KeyRound,
  LogOut,
  Users,
  CalendarDays,
  Download,
  Upload,
  MessageCircle,
  BellRing,
} from "lucide-react";
import { storage, docStore } from "./storage";

/* ---------------------------------------------------------------
   DANCE PALACE — Vadodara
   Token system:
   - Color: charcoal ground (#14110F), warm ember surface (#221B15),
     hairline (#3A2E22), ivory text (#F6F1E6), amber signal (#D9A441),
     neon red-pink alarm (#FF3E6C), muted sage confirm (#63C58C)
   - Type: "Bebas Neue" (display, poster energy) + "Inter" (UI) +
     "JetBrains Mono" (tabular data)
   - Layout: registration = ticket stub; workshops = public poster
     wall (the "advertisement") with a lightweight join form; admin
     = a PIN-locked ledger for everything personal (fees, contacts,
     payment status, participant lists)
   - Signature: the perforated "ADMIT ONE" ticket-stub card
------------------------------------------------------------------ */

const FONT_LINK_ID = "dp-fonts";

function useFonts() {
  useEffect(() => {
    if (document.getElementById(FONT_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = FONT_LINK_ID;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap";
    document.head.appendChild(link);
  }, []);
}

const COLORS = {
  bg: "#14110F",
  surface: "#1D1712",
  surfaceAlt: "#241C15",
  hairline: "#3A2E22",
  hairlineSoft: "#2A2119",
  ivory: "#F6F1E6",
  ivoryDim: "#B8AD9B",
  amber: "#D9A441",
  amberDim: "#8A6B2C",
  pink: "#FF3E6C",
  pinkDim: "#5C1B2C",
  sage: "#63C58C",
  sageDim: "#1E3A2A",
};

const DEFAULT_BATCHES = [
  { id: "morning-fitness", time: "8:00 – 9:00 AM", period: "Morning", name: "Dance Fitness", tag: "", monthly: 1300, packages: [], active: true },
  { id: "evening-bollywood", time: "6:00 – 7:00 PM", period: "Evening", name: "Bollywood Choreography", tag: "Adults Only", monthly: 1200, packages: [{ id: "pkg-3mo", months: 3, price: 3000 }], active: true },
  { id: "evening-kids", time: "7:00 – 8:00 PM", period: "Evening", name: "Kids Dance", tag: "", monthly: 1000, packages: [], active: true },
  { id: "evening-fitness", time: "8:00 – 9:00 PM", period: "Evening", name: "Dance Fitness", tag: "", monthly: 1300, packages: [], active: true },
];

// Supports both the new `packages: [{months, price}]` array and the
// older single-package fields (hasPackage/packageMonths/packagePrice)
// so existing saved batches keep working without a manual migration.
function getPackages(batch) {
  if (!batch) return [];
  if (Array.isArray(batch.packages)) return batch.packages;
  if (batch.hasPackage) return [{ id: "legacy", months: batch.packageMonths, price: batch.packagePrice }];
  return [];
}

const TRIAL_OPTIONS = [
  { id: "new", label: "New Admission", sub: "Full fee due today" },
  { id: "day1", label: "Day 1 Trial", sub: "Free — no charge" },
  { id: "day2", label: "Day 2 Trial", sub: "₹200 · not adjustable against tuition" },
];

const POLICY_LINES = [
  "Fees must be paid in full at the time of admission. No entry without payment.",
  "If partial payment is permitted by management, the agreed firm due date must be met. Missed due dates result in immediate suspension of classes until cleared.",
  "Fees are non-refundable and non-transferable.",
  "For 3-month or other multi-month packages, no extension beyond one week past the package end date will be given.",
];

const DEFAULT_PIN = "1234";

function money(n) {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}
function addMonths(dateStr, months) {
  const d = new Date(dateStr);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}
function addDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
// Every student should always have a usable next-due date, even a free
// trial (used as a "follow up by" date) or a legacy record missing one.
function computeNextDue(startDate, cycleMonths) {
  const base = startDate || todayStr();
  if (cycleMonths > 0) return addMonths(base, cycleMonths);
  return addDays(base, 3); // trial / zero-cycle: follow up in 3 days
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function fmtDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
// What one billing cycle is for this student's plan: a package (e.g. 3
// months) renews every N months at the package price; plain "monthly"
// renews every 1 month at the batch's monthly fee.
function getCycleMonths(student, batch) {
  const pkgs = getPackages(batch);
  const matchedPkg = student?.plan && student.plan !== "monthly" ? pkgs.find((p) => p.id === student.plan) : null;
  return (matchedPkg ? matchedPkg.months : 1) || 1;
}
function getCycleFee(student, batch) {
  const pkgs = getPackages(batch);
  const matchedPkg = student?.plan && student.plan !== "monthly" ? pkgs.find((p) => p.id === student.plan) : null;
  return matchedPkg ? matchedPkg.price || 0 : batch?.monthly || 0;
}

// The due date for a student's CURRENT billing cycle, counted purely from
// their admission date — never a stored value that can go stale. Every
// time this runs (every page load, every month that passes) it recomputes
// fresh, so it always reflects "admission date + however many whole
// cycles have happened since," with no admin action required.
function deriveCurrentDueDate(student, batch) {
  // A trial student (day1/day2) who hasn't been converted into a paying
  // admission yet isn't on a billing cycle at all — keep showing their
  // short follow-up window instead of pretending they're on a monthly
  // cycle. The moment they're marked paid, they're flipped to a regular
  // admission (trial: "new") and the real cycle math below takes over.
  if (student?.trial === "day1" || student?.trial === "day2") {
    return student?.nextDueDate || computeNextDue(student?.startDate, 0);
  }
  const months = getCycleMonths(student, batch);
  if (!student?.startDate) return student?.nextDueDate || student?.firmDueDate || null;
  const today = todayStr();
  let d = addMonths(student.startDate, months); // the first-ever due date for this student
  let safety = 0;
  while (safety < 600) {
    const next = addMonths(d, months);
    if (next > today) break;
    d = next;
    safety++;
  }
  return d; // the most recent cycle boundary that has arrived (or the first one, if it's still upcoming)
}

function computeStatus(student, batch) {
  const paid = Number(student.amountPaid) || 0;
  const due = Number(student.totalFeeDue) || 0;
  // A trial (day1/day2) that hasn't been converted yet isn't on a billing
  // cycle — its "due date" is just a short follow-up window for the
  // admin, so judge it the simple way instead of by cycle math.
  if (student.trial === "day1" || student.trial === "day2") {
    const dueDate = student.nextDueDate || computeNextDue(student.startDate, 0);
    if (dueDate && todayStr() > dueDate) return "Overdue";
    if (paid >= due && due > 0) return "Paid";
    if (paid > 0) return "Partial";
    return "Pending";
  }
  const derivedDue = deriveCurrentDueDate(student, batch);
  // "nextDueDate" is used as the paid-through marker: the last cycle date
  // that was actually confirmed paid via "Mark Paid". If that's at or past
  // the current cycle's due date, this cycle is covered.
  const paidThrough = student.nextDueDate || null;
  const coveredForNow = paidThrough && derivedDue && paidThrough >= derivedDue;
  if (coveredForNow) return "Paid";
  if (derivedDue && todayStr() >= derivedDue) return "Overdue";
  if (paid > 0) return "Partial";
  return "Pending";
}

// A student is "inactive" either because the admin explicitly marked them
// as left/not-coming, or because their whole batch was cancelled (e.g. a
// Garba season that's over). Either way their data stays, but they should
// stop cluttering the regular active roster, due-date panel and reminders.
function isInactiveStudent(student, batchLookup) {
  if (student.active === false) return true;
  const b = batchLookup ? batchLookup[student.batchId] : null;
  if (b && b.active === false) return true;
  return false;
}

const STATUS_STYLE = {
  Paid: { color: COLORS.sage, bg: COLORS.sageDim, label: "PAID" },
  Partial: { color: COLORS.amber, bg: COLORS.amberDim, label: "PARTIAL" },
  Pending: { color: COLORS.ivoryDim, bg: COLORS.hairlineSoft, label: "PENDING" },
  Overdue: { color: COLORS.pink, bg: COLORS.pinkDim, label: "OVERDUE" },
};

const inputStyle = { background: COLORS.bg, color: COLORS.ivory, border: `1px solid ${COLORS.hairline}`, fontFamily: "Inter" };

/* ---------------- backup + reminder helpers ---------------- */

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvEscape(val) {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function rowsToCSV(headers, rows) {
  return [headers.join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

function whatsappLink(phone, message) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = "91" + digits;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = (new Date(dateStr) - new Date(todayStr())) / (1000 * 60 * 60 * 24);
  return Math.round(diff);
}

/* ---------------- image helper ---------------- */

function resizeImageFile(file, maxDim = 360, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Not an image"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------------- generic storage hook ---------------- */

function useCollection(key, seed) {
  const [items, setItems] = useState(seed);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await storage.get(key);
        setItems(res ? JSON.parse(res.value) : seed);
      } catch (e) {
        setItems(seed);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const persist = useCallback(
    async (next) => {
      const previous = items;
      setItems(next);
      try {
        const res = await storage.set(key, JSON.stringify(next));
        if (!res) {
          setError("Save didn't go through — check your connection and try again.");
          setItems(previous);
        } else {
          setError(null);
        }
      } catch (e) {
        const msg = e && e.message ? e.message : "Unknown error";
        setError(`Save failed: ${msg}. Try again in a moment — if it keeps happening, the data for this section may be too large.`);
        setItems(previous);
      }
    },
    [key, items]
  );

  return { items, setItems: persist, loading, error };
}

// Like useCollection, but each record is its own Firestore document
// instead of the whole list being crammed into one document. Required
// for students/workshops since records include base64 photos, and
// Firestore hard-caps a single document at 1MB — one shared document
// for every student silently stops saving once combined photo data
// crosses that limit.
function useDocCollection(collectionName) {
  const [items, setItemsState] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const all = await docStore.getAll(collectionName);
        all.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setItemsState(all);
      } catch (e) {
        setItemsState([]);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionName]);

  const addItem = useCallback(
    async (item) => {
      setItemsState((prev) => [item, ...prev]);
      try {
        await docStore.setOne(collectionName, item.id, item);
        setError(null);
      } catch (e) {
        const msg = e && e.message ? e.message : "Unknown error";
        setError(`Save failed: ${msg}. This record may be too large (try a smaller photo) or check your connection.`);
        setItemsState((prev) => prev.filter((i) => i.id !== item.id));
      }
    },
    [collectionName]
  );

  const updateItem = useCallback(
    async (id, patch) => {
      let updated = null;
      setItemsState((prev) =>
        prev.map((i) => {
          if (i.id === id) {
            updated = { ...i, ...patch };
            return updated;
          }
          return i;
        })
      );
      if (!updated) return;
      try {
        await docStore.setOne(collectionName, id, updated);
        setError(null);
      } catch (e) {
        const msg = e && e.message ? e.message : "Unknown error";
        setError(`Save failed: ${msg}. This record may be too large (try a smaller photo) or check your connection.`);
      }
    },
    [collectionName]
  );

  const removeItem = useCallback(
    async (id) => {
      const prevItems = items;
      setItemsState((prev) => prev.filter((i) => i.id !== id));
      try {
        await docStore.deleteOne(collectionName, id);
        setError(null);
      } catch (e) {
        setError("Could not delete — check your connection and try again.");
        setItemsState(prevItems);
      }
    },
    [collectionName, items]
  );

  // Bulk replace (used by "Restore from full backup")
  const replaceAll = useCallback(
    async (newItems) => {
      setItemsState(newItems);
      try {
        await docStore.replaceAll(collectionName, newItems);
        setError(null);
      } catch (e) {
        setError("Restore failed — check your connection and try again.");
      }
    },
    [collectionName]
  );

  return { items, addItem, updateItem, removeItem, replaceAll, loading, error };
}

/* ---------------- shared bits ---------------- */

function Perforation({ vertical }) {
  const style = vertical
    ? { width: 1, backgroundImage: `radial-gradient(circle, ${COLORS.bg} 2.5px, transparent 2.6px)`, backgroundSize: "1px 14px", backgroundRepeat: "repeat-y" }
    : { height: 1, backgroundImage: `radial-gradient(circle, ${COLORS.bg} 2.5px, transparent 2.6px)`, backgroundSize: "14px 1px", backgroundRepeat: "repeat-x" };
  return <div style={style} className={vertical ? "self-stretch" : "w-full"} />;
}

function Field({ label, children, required }) {
  return (
    <label className="block">
      <span className="block text-xs tracking-widest uppercase mb-1.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
        {label} {required && <span style={{ color: COLORS.pink }}>*</span>}
      </span>
      {children}
    </label>
  );
}

function NavButton({ active, onClick, icon, children }) {
  return (
    <button
      onClick={onClick}
      className="px-4 py-2 text-sm flex items-center gap-1.5"
      style={{ background: active ? COLORS.amber : "transparent", color: active ? COLORS.bg : COLORS.ivoryDim, fontFamily: "Inter", fontWeight: 600 }}
    >
      {icon} {children}
    </button>
  );
}

function PassportPhoto({ photo, onChange, width = 88 }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const height = Math.round(width * 1.25);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await resizeImageFile(file, 360, 0.72);
      onChange(dataUrl);
    } catch (err) {
      // ignore bad files
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div
        onClick={() => inputRef.current?.click()}
        className="relative rounded-lg overflow-hidden cursor-pointer flex items-center justify-center shrink-0"
        style={{ width, height, background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}
      >
        {photo ? (
          <img src={photo} alt="" className="w-full h-full object-cover" />
        ) : busy ? (
          <Loader2 className="animate-spin" size={16} color={COLORS.amber} />
        ) : (
          <User size={Math.round(width * 0.4)} color={COLORS.hairline} />
        )}
        <div className="absolute bottom-0 left-0 right-0 text-center py-0.5" style={{ background: `${COLORS.bg}D9`, color: COLORS.amber, fontFamily: "Inter", fontSize: 9, letterSpacing: 0.4 }}>
          {photo ? "CHANGE" : "ADD PHOTO"}
        </div>
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

function ProofUpload({ proof, onChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await resizeImageFile(file, 700, 0.82);
      onChange(dataUrl);
    } catch (err) {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {proof && (
        <img src={proof} alt="Payment proof" className="w-full max-w-xs rounded-lg mb-2" style={{ border: `1px solid ${COLORS.hairline}` }} />
      )}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm"
        style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
      >
        {busy ? <Loader2 size={14} className="animate-spin" color={COLORS.amber} /> : <ImagePlus size={14} color={COLORS.amber} />}
        {proof ? "Change screenshot" : "Upload payment screenshot"}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

function QRUpload({ qr, onChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await resizeImageFile(file, 500, 0.85);
      onChange(dataUrl);
    } catch (err) {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm"
        style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
      >
        {busy ? <Loader2 size={14} className="animate-spin" color={COLORS.amber} /> : <ImagePlus size={14} color={COLORS.amber} />}
        {qr ? "Change QR code" : "Upload QR code"}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

/* ---------------- PIN gate for admin area ---------------- */

function AdminGate({ pin, unlocked, onUnlock, children }) {
  const [entry, setEntry] = useState("");
  const [wrong, setWrong] = useState(false);

  if (unlocked) return children;

  const submit = () => {
    if (entry === pin) {
      onUnlock();
      setEntry("");
      setWrong(false);
    } else {
      setWrong(true);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-16 text-center px-4">
      <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center" style={{ background: COLORS.surfaceAlt }}>
        <Lock size={22} color={COLORS.amber} />
      </div>
      <h2 className="text-3xl mb-1" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 1 }}>
        Admin Access Only
      </h2>
      <p className="text-sm mb-5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
        Student and payment data is private. Enter the studio PIN to continue.
      </p>
      <input
        type="password"
        inputMode="numeric"
        value={entry}
        onChange={(e) => {
          setEntry(e.target.value);
          setWrong(false);
        }}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="PIN"
        className="w-full text-center tracking-[0.5em] rounded-lg px-3 py-3 text-lg outline-none"
        style={{ ...inputStyle, fontFamily: "JetBrains Mono" }}
      />
      {wrong && (
        <p className="text-xs mt-2" style={{ color: COLORS.pink, fontFamily: "Inter" }}>
          Incorrect PIN. Try again.
        </p>
      )}
      <button onClick={submit} className="w-full mt-3 py-3 rounded-lg text-sm font-bold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
        Unlock
      </button>
    </div>
  );
}

/* ---------------- Registration ticket form (public) ---------------- */

function RegistrationForm({ batches, settings, students, onSubmit }) {
  const activeBatches = batches.filter((b) => b.active);
  const [form, setForm] = useState({
    name: "",
    age: "",
    gender: "",
    phone: "",
    email: "",
    address: "",
    occupation: "",
    emergency: "",
    description: "",
    photo: null,
    paymentMethod: "online",
    paymentProof: null,
    batchId: activeBatches[0]?.id || "",
    plan: "monthly",
    trial: "new",
    startDate: todayStr(),
    agree: false,
  });
  const [submitted, setSubmitted] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const batch = batches.find((b) => b.id === form.batchId);

  const packages = getPackages(batch);

  const selectedPackage = form.plan !== "monthly" ? packages.find((p) => p.id === form.plan) : null;
  const selectedPackageUsed = selectedPackage ? (students || []).filter((s) => s.batchId === batch?.id && s.plan === selectedPackage.id).length : 0;
  const selectedPackageSoldOut = selectedPackage?.limit ? selectedPackageUsed >= selectedPackage.limit : false;

  const fee = useMemo(() => {
    if (!batch) return { amount: 0, label: "—", cycleMonths: 0 };
    if (form.trial === "day1") return { amount: 0, label: "Free trial", cycleMonths: 0 };
    if (form.trial === "day2") return { amount: 200, label: "Second trial day", cycleMonths: 0 };
    if (form.plan !== "monthly") {
      const pkg = packages.find((p) => p.id === form.plan);
      if (pkg) return { amount: pkg.price, label: pkg.name ? `${pkg.name} (${pkg.months}-month)` : `${pkg.months}-month package`, cycleMonths: pkg.months };
    }
    return { amount: batch.monthly, label: "Monthly tuition", cycleMonths: 1 };
  }, [form.trial, form.plan, batch, packages]);

  const cleanPhone = form.phone.trim();
  const trialOverrides = settings?.trialOverrides || {};
  const hasUsedTrial = useMemo(() => {
    if (!cleanPhone) return false;
    if (trialOverrides[cleanPhone]) return false;
    return (students || []).some((s) => s.phone === cleanPhone && s.trial === "day1");
  }, [cleanPhone, students, trialOverrides]);

  const valid =
    form.name.trim() &&
    form.gender &&
    cleanPhone.length >= 10 &&
    form.age.toString().trim() &&
    form.email.trim() &&
    form.address.trim() &&
    form.startDate &&
    form.paymentMethod &&
    !selectedPackageSoldOut &&
    (form.paymentMethod === "cash" || form.paymentProof) &&
    form.agree &&
    batch &&
    !(form.trial === "day1" && hasUsedTrial);

  const handleSubmit = () => {
    setAttempted(true);
    if (!valid) return;
    const nextDueDate = computeNextDue(form.startDate, fee.cycleMonths);
    onSubmit({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: form.name.trim(),
      age: form.age,
      gender: form.gender,
      phone: cleanPhone,
      email: form.email.trim(),
      address: form.address.trim(),
      occupation: form.occupation.trim(),
      emergency: form.emergency.trim(),
      description: form.description.trim(),
      photo: form.photo,
      paymentMethod: form.paymentMethod,
      paymentProof: form.paymentProof,
      batchId: form.batchId,
      plan: form.plan,
      trial: form.trial,
      admissionDate: form.startDate,
      startDate: form.startDate,
      formFilledOn: todayStr(),
      totalFeeDue: fee.amount,
      amountPaid: 0,
      nextDueDate,
      firmDueDate: nextDueDate,
      scheduledDueDate: nextDueDate,
      createdAt: new Date().toISOString(),
    });
    setSubmitted(true);
  };

  if (activeBatches.length === 0) {
    return <div className="max-w-md mx-auto mt-10 text-center" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No active batches right now — check back soon.</div>;
  }

  if (submitted) {
    return (
      <div className="max-w-md mx-auto mt-10 rounded-2xl p-8 text-center" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
        {form.photo ? (
          <img src={form.photo} alt="" className="w-16 h-20 object-cover rounded-lg mx-auto mb-4" style={{ border: `1px solid ${COLORS.hairline}` }} />
        ) : (
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center" style={{ background: COLORS.sageDim }}>
            <Check size={26} color={COLORS.sage} />
          </div>
        )}
        <h3 className="text-2xl mb-2" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 1 }}>
          Admission Recorded
        </h3>
        <p className="text-sm mb-6" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
          {form.name.split(" ")[0]}'s ticket has been sent to the studio.
        </p>
        <button
          onClick={() => {
            setForm({
              name: "", age: "", gender: "", phone: "", email: "", address: "", occupation: "", emergency: "", description: "",
              photo: null, paymentMethod: "online", paymentProof: null, batchId: activeBatches[0]?.id || "", plan: "monthly", trial: "new", startDate: todayStr(), agree: false,
            });
            setSubmitted(false);
            setAttempted(false);
          }}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold"
          style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}
        >
          Register another student
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto mt-6">
      <div className="rounded-2xl overflow-hidden flex flex-col md:flex-row shadow-2xl" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
        <div className="flex-1 p-6 md:p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-xs tracking-[0.3em] uppercase" style={{ color: COLORS.amber, fontFamily: "Inter" }}>Dance Palace · Vadodara</p>
              <h1 className="text-4xl leading-none mt-1" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 1 }}>Admission Ticket</h1>
            </div>
            <Ticket size={28} color={COLORS.amberDim} className="shrink-0" />
          </div>

          <div className="space-y-4">
            <div className="flex gap-4">
              <PassportPhoto photo={form.photo} onChange={(photo) => setForm((f) => ({ ...f, photo }))} width={84} />
              <div className="flex-1 grid grid-cols-2 gap-4">
                <Field label="Full name" required>
                  <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Name, Surname, Father's/Husband's Name" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
                </Field>
                <Field label="Age" required>
                  <input value={form.age} onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))} placeholder="Age" inputMode="numeric" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
                </Field>
              </div>
            </div>

            <Field label="Gender" required>
              <div className="grid grid-cols-3 gap-2">
                {["Female", "Male", "Other"].map((g) => (
                  <button
                    type="button"
                    key={g}
                    onClick={() => setForm((f) => ({ ...f, gender: g }))}
                    className="rounded-lg px-3 py-2.5 text-sm"
                    style={{ background: form.gender === g ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.gender === g ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Phone number" required>
                <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile" inputMode="tel" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
              </Field>
              <Field label="Emergency contact">
                <input value={form.emergency} onChange={(e) => setForm((f) => ({ ...f, emergency: e.target.value }))} placeholder="10-digit mobile" inputMode="tel" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Email address" required>
                <input value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@email.com" type="email" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
              </Field>
              <Field label="Occupation">
                <input value={form.occupation} onChange={(e) => setForm((f) => ({ ...f, occupation: e.target.value }))} placeholder="Student / Job / Business" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
              </Field>
            </div>

            <Field label="Full address" required>
              <textarea value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="House / street / area / city / pincode" rows={2} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none resize-none" style={inputStyle} />
            </Field>

            <Field label="Description">
              <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Anything the studio should know (health notes, prior dance experience, etc.)" rows={2} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none resize-none" style={inputStyle} />
            </Field>

            <Field label="Batch" required>
              <div className="grid grid-cols-1 gap-2">
                {activeBatches.map((b) => (
                  <button
                    type="button"
                    key={b.id}
                    onClick={() => setForm((f) => ({ ...f, batchId: b.id, plan: "monthly" }))}
                    className="text-left rounded-lg px-3 py-2.5 text-sm flex items-center justify-between transition-colors"
                    style={{ background: form.batchId === b.id ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.batchId === b.id ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
                  >
                    <span>
                      <span style={{ fontFamily: "JetBrains Mono", color: COLORS.ivoryDim }}>{b.time}</span> · {b.name} {b.tag && <span style={{ color: COLORS.amber }}>({b.tag})</span>}
                    </span>
                    <span style={{ fontFamily: "JetBrains Mono" }}>{money(b.monthly)}/mo</span>
                  </button>
                ))}
              </div>
            </Field>

            {packages.length > 0 && (
              <Field label="Plan">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button type="button" onClick={() => setForm((f) => ({ ...f, plan: "monthly" }))} className="rounded-lg px-3 py-2.5 text-sm" style={{ background: form.plan === "monthly" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.plan === "monthly" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}>
                    Monthly — {money(batch.monthly)}
                  </button>
                  {packages.map((pkg) => {
                    const used = (students || []).filter((s) => s.batchId === batch.id && s.plan === pkg.id).length;
                    const remaining = pkg.limit ? pkg.limit - used : null;
                    const soldOut = pkg.limit ? remaining <= 0 : false;
                    const label = pkg.name ? `${pkg.name} · ${pkg.months}mo` : `${pkg.months}-Month Package`;
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        disabled={soldOut}
                        onClick={() => !soldOut && setForm((f) => ({ ...f, plan: pkg.id }))}
                        className="rounded-lg px-3 py-2.5 text-sm text-left"
                        style={{
                          background: soldOut ? COLORS.hairlineSoft : form.plan === pkg.id ? COLORS.amberDim : COLORS.bg,
                          border: `1px solid ${soldOut ? COLORS.hairline : form.plan === pkg.id ? COLORS.amber : COLORS.hairline}`,
                          color: soldOut ? COLORS.ivoryDim : COLORS.ivory,
                          fontFamily: "Inter",
                          opacity: soldOut ? 0.6 : 1,
                          cursor: soldOut ? "not-allowed" : "pointer",
                        }}
                      >
                        {label} — {money(pkg.price)}
                        {soldOut ? (
                          <span className="block text-xs mt-0.5" style={{ color: COLORS.pink }}>Sold out</span>
                        ) : pkg.limit ? (
                          <span className="block text-xs mt-0.5" style={{ color: COLORS.ivoryDim }}>{remaining} slot{remaining !== 1 ? "s" : ""} left</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs mt-1.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Package pricing applies only to this batch. All other batches are strictly monthly.</p>
              </Field>
            )}

            <Field label="Trial status" required>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {TRIAL_OPTIONS.map((t) => {
                  const blocked = t.id === "day1" && hasUsedTrial;
                  return (
                    <button
                      type="button"
                      key={t.id}
                      disabled={blocked}
                      onClick={() => !blocked && setForm((f) => ({ ...f, trial: t.id }))}
                      className="text-left rounded-lg px-3 py-2.5"
                      style={{
                        background: form.trial === t.id ? COLORS.amberDim : COLORS.bg,
                        border: `1px solid ${form.trial === t.id ? COLORS.amber : COLORS.hairline}`,
                        opacity: blocked ? 0.45 : 1,
                        cursor: blocked ? "not-allowed" : "pointer",
                      }}
                    >
                      <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter", fontWeight: 600 }}>{t.label}</p>
                      <p className="text-xs mt-0.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{t.sub}</p>
                    </button>
                  );
                })}
              </div>
              {form.trial === "day1" && hasUsedTrial && (
                <p className="text-xs mt-1.5" style={{ color: COLORS.pink, fontFamily: "Inter" }}>
                  This phone number has already used its free trial. Contact the studio if you need approval for another.
                </p>
              )}
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Joining date" required>
                <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono", colorScheme: "dark" }} />
              </Field>
              <Field label="Form filled on">
                <div className="w-full rounded-lg px-3 py-2.5 text-sm" style={{ ...inputStyle, fontFamily: "JetBrains Mono", opacity: 0.7 }}>
                  {fmtDate(todayStr())}
                </div>
              </Field>
            </div>

            <Field label="Payment method" required>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, paymentMethod: "online" }))}
                  className="rounded-lg px-3 py-2.5 text-sm"
                  style={{ background: form.paymentMethod === "online" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.paymentMethod === "online" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
                >
                  Paid Online (UPI/GPay)
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, paymentMethod: "cash" }))}
                  className="rounded-lg px-3 py-2.5 text-sm"
                  style={{ background: form.paymentMethod === "cash" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.paymentMethod === "cash" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
                >
                  Paid in Cash
                </button>
              </div>
            </Field>

            {form.paymentMethod === "online" ? (
              <>
                {settings?.paymentQR && (
                  <Field label="Scan to pay">
                    <div className="rounded-lg p-3 flex flex-col items-center" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
                      <img src={settings.paymentQR} alt="Payment QR code" className="w-48 h-48 object-contain rounded-lg" />
                      <p className="text-xs mt-2 text-center" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                        Scan with any UPI app to pay {money(fee.amount)}, then upload your screenshot below.
                      </p>
                    </div>
                  </Field>
                )}

                <Field label="Payment proof" required>
                  <p className="text-xs mb-2" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                    Once payment is done, upload a screenshot of the transaction — make sure the date is visible in it.
                  </p>
                  <ProofUpload proof={form.paymentProof} onChange={(paymentProof) => setForm((f) => ({ ...f, paymentProof }))} />
                </Field>
              </>
            ) : (
              <div className="rounded-lg p-3" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
                <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                  No screenshot needed for cash payments. Please hand the cash directly to the studio — your admission will show as pending until the studio confirms it was received.
                </p>
              </div>
            )}

            <div className="rounded-lg p-4 space-y-2" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
              {POLICY_LINES.map((line, i) => (
                <p key={i} className="text-xs leading-relaxed" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{i + 1}. {line}</p>
              ))}
              <label className="flex items-start gap-2 pt-2 cursor-pointer">
                <input type="checkbox" checked={form.agree} onChange={(e) => setForm((f) => ({ ...f, agree: e.target.checked }))} className="mt-0.5" style={{ accentColor: COLORS.amber }} />
                <span className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>I have read and agree to the studio's admission and payment policies.</span>
              </label>
              {attempted && !form.agree && <p className="text-xs" style={{ color: COLORS.pink, fontFamily: "Inter" }}>You must accept the policies to continue.</p>}
            </div>
          </div>
        </div>

        <div className="hidden md:flex"><Perforation vertical /></div>
        <div className="flex md:hidden"><Perforation /></div>

        <div className="md:w-56 p-6 flex md:flex-col justify-between gap-4" style={{ background: COLORS.surfaceAlt }}>
          <div>
            <p className="text-xs tracking-widest uppercase" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Admit</p>
            <p className="text-3xl" style={{ fontFamily: "Bebas Neue", color: COLORS.amber }}>ONE</p>
          </div>
          <div>
            <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{fee.label}</p>
            <p className="text-3xl" style={{ fontFamily: "JetBrains Mono", color: COLORS.ivory, fontWeight: 700 }}>{money(fee.amount)}</p>
            {form.trial === "day2" && <p className="text-xs mt-1" style={{ color: COLORS.pink, fontFamily: "Inter" }}>Non-adjustable</p>}
          </div>
          <button onClick={handleSubmit} className="w-full py-3 rounded-lg text-sm font-bold tracking-wide" style={{ background: valid ? COLORS.amber : COLORS.hairline, color: valid ? COLORS.bg : COLORS.ivoryDim, fontFamily: "Inter", cursor: valid ? "pointer" : "not-allowed" }}>
            Confirm Admission
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Public Workshops & Events (the "advertisement") ---------------- */

function PublicWorkshopCard({ workshop, settings, onRegister }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    gender: "",
    age: "",
    phone: "",
    email: "",
    address: "",
    occupation: "",
    emergency: "",
    description: "",
    photo: null,
    paymentMethod: "online",
    paymentProof: null,
    agree: false,
  });
  const [done, setDone] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const valid =
    form.name.trim() &&
    form.gender &&
    form.phone.trim().length >= 10 &&
    form.age.toString().trim() &&
    form.email.trim() &&
    form.address.trim() &&
    form.agree &&
    (form.paymentMethod === "cash" || form.paymentProof);

  const submit = () => {
    setAttempted(true);
    if (!valid) return;
    onRegister({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: form.name.trim(),
      gender: form.gender,
      age: form.age,
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      occupation: form.occupation.trim(),
      emergency: form.emergency.trim(),
      description: form.description.trim(),
      photo: form.photo,
      paymentMethod: form.paymentMethod,
      paymentProof: form.paymentProof,
      registeredOn: todayStr(),
      paid: false,
    });
    setDone(true);
  };

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
      <div className="w-full" style={{ aspectRatio: "16/9", background: COLORS.hairlineSoft }}>
        {workshop.poster ? (
          <img src={workshop.poster} alt={workshop.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Sparkles size={26} color={COLORS.hairline} />
          </div>
        )}
      </div>
      <div className="p-5">
        <p className="text-xs tracking-widest uppercase" style={{ color: COLORS.amber, fontFamily: "Inter" }}>
          {workshop.date ? fmtDate(workshop.date) : "Date TBA"} {workshop.time && `· ${workshop.time}`}
        </p>
        <h3 className="text-2xl leading-tight mt-0.5" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 0.5 }}>{workshop.title}</h3>
        {workshop.description && <p className="text-sm mt-2" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{workshop.description}</p>}
        <p className="text-lg mt-3" style={{ fontFamily: "JetBrains Mono", color: COLORS.ivory, fontWeight: 700 }}>{money(workshop.fee)}</p>

        {done ? (
          <p className="text-sm mt-4 flex items-center gap-1.5" style={{ color: COLORS.sage, fontFamily: "Inter" }}>
            <Check size={14} /> You're registered — the studio will confirm your spot.
          </p>
        ) : open ? (
          <div className="mt-4 space-y-3" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}`, paddingTop: 12 }}>
            <div className="flex items-end gap-2">
              <PassportPhoto photo={form.photo} onChange={(photo) => setForm((f) => ({ ...f, photo }))} width={56} />
              <div className="flex-1 space-y-2">
                <input placeholder="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
                <input placeholder="Age" value={form.age} onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))} inputMode="numeric" className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {["Female", "Male", "Other"].map((g) => (
                <button
                  type="button"
                  key={g}
                  onClick={() => setForm((f) => ({ ...f, gender: g }))}
                  className="rounded-lg px-2 py-2 text-xs"
                  style={{ background: form.gender === g ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.gender === g ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
                >
                  {g}
                </button>
              ))}
            </div>

            <input placeholder="Phone number" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} inputMode="tel" className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
            <input placeholder="Email address" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} type="email" className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
            <textarea placeholder="Full address" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} rows={2} className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none" style={inputStyle} />
            <input placeholder="Occupation (optional)" value={form.occupation} onChange={(e) => setForm((f) => ({ ...f, occupation: e.target.value }))} className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
            <input placeholder="Emergency contact (optional)" value={form.emergency} onChange={(e) => setForm((f) => ({ ...f, emergency: e.target.value }))} inputMode="tel" className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
            <textarea placeholder="Description / notes (optional)" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none" style={inputStyle} />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, paymentMethod: "online" }))}
                className="rounded-lg px-2 py-2 text-xs"
                style={{ background: form.paymentMethod === "online" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.paymentMethod === "online" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
              >
                Paid Online
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, paymentMethod: "cash" }))}
                className="rounded-lg px-2 py-2 text-xs"
                style={{ background: form.paymentMethod === "cash" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${form.paymentMethod === "cash" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}
              >
                Paid in Cash
              </button>
            </div>

            {form.paymentMethod === "online" ? (
              <>
                {settings?.paymentQR && (
                  <div className="rounded-lg p-3 flex flex-col items-center" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
                    <img src={settings.paymentQR} alt="Payment QR code" className="w-36 h-36 object-contain rounded-lg" />
                    <p className="text-xs mt-2 text-center" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                      Scan to pay {money(workshop.fee)}, then upload your screenshot below.
                    </p>
                  </div>
                )}
                <ProofUpload proof={form.paymentProof} onChange={(paymentProof) => setForm((f) => ({ ...f, paymentProof }))} />
              </>
            ) : (
              <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                No screenshot needed — hand the cash to the studio directly.
              </p>
            )}

            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={form.agree} onChange={(e) => setForm((f) => ({ ...f, agree: e.target.checked }))} className="mt-0.5" style={{ accentColor: COLORS.amber }} />
              <span className="text-xs" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>I agree to the studio's admission and payment policies.</span>
            </label>
            {attempted && !valid && (
              <p className="text-xs" style={{ color: COLORS.pink, fontFamily: "Inter" }}>Please fill all required fields before submitting.</p>
            )}

            <button onClick={submit} className="w-full py-2.5 rounded-lg text-sm font-bold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
              Confirm Registration
            </button>
          </div>
        ) : (
          <button onClick={() => setOpen(true)} className="mt-4 w-full py-2.5 rounded-lg text-sm font-bold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
            Register Interest
          </button>
        )}
      </div>
    </div>
  );
}

function PublicWorkshops({ workshops, settings, addParticipant }) {
  if (workshops.length === 0) {
    return <div className="max-w-md mx-auto mt-10 text-center" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No workshops or events posted right now — check back soon.</div>;
  }
  return (
    <div className="max-w-4xl mx-auto mt-6 px-4 pb-16 grid grid-cols-1 md:grid-cols-2 gap-4">
      {workshops.map((w) => (
        <PublicWorkshopCard key={w.id} workshop={w} settings={settings} onRegister={(p) => addParticipant(w.id, p)} />
      ))}
    </div>
  );
}

/* ---------------- Batch management (admin) ---------------- */

function PackageEditor({ packages, setPackages }) {
  const [name, setName] = useState("");
  const [months, setMonths] = useState("");
  const [price, setPrice] = useState("");
  const [limit, setLimit] = useState("");

  const addTier = () => {
    if (!months || !price) return;
    setPackages([
      ...packages,
      {
        id: `pkg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: name.trim(),
        months: Number(months),
        price: Number(price),
        limit: limit ? Number(limit) : null,
      },
    ]);
    setName("");
    setMonths("");
    setPrice("");
    setLimit("");
  };
  const removeTier = (id) => setPackages(packages.filter((p) => p.id !== id));

  return (
    <div className="col-span-2">
      <p className="text-xs tracking-widest uppercase mb-1.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Package tiers (optional — add as many as you like, even duplicate durations with different offers)</p>
      {packages.length > 0 && (
        <div className="space-y-1.5 mb-2">
          {packages.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg px-3 py-1.5" style={{ background: COLORS.surfaceAlt, border: `1px solid ${COLORS.hairline}` }}>
              <span className="text-sm" style={{ color: COLORS.ivory, fontFamily: "JetBrains Mono" }}>
                {p.name ? `${p.name} · ` : ""}{p.months}-month — {money(p.price)}{p.limit ? ` · limit ${p.limit}` : ""}
              </span>
              <button onClick={() => removeTier(p.id)} style={{ color: COLORS.pink }}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <input placeholder="Plan name (optional) e.g. Festive Offer" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
        <input placeholder="Months e.g. 3" type="number" value={months} onChange={(e) => setMonths(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
        <input placeholder="Price ₹" type="number" value={price} onChange={(e) => setPrice(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
        <input placeholder="Limit (optional) e.g. 10" type="number" value={limit} onChange={(e) => setLimit(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
        <button type="button" onClick={addTier} className="flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: COLORS.amberDim, color: COLORS.ivory, fontFamily: "Inter" }}>
          <Plus size={14} /> Add tier
        </button>
      </div>
      <p className="text-xs mt-1.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Leave limit blank for unlimited. Once a limited plan fills up, it shows as "Sold out" on the form.</p>
    </div>
  );
}

function BatchEditForm({ batch, onSave, onCancel }) {
  const [draft, setDraft] = useState({
    time: batch.time,
    period: batch.period,
    name: batch.name,
    tag: batch.tag || "",
    monthly: batch.monthly,
  });
  const [packages, setPackages] = useState(getPackages(batch));

  const save = () => {
    if (!draft.time.trim() || !draft.name.trim() || !draft.monthly) return;
    onSave({
      time: draft.time.trim(),
      period: draft.period,
      name: draft.name.trim(),
      tag: draft.tag.trim(),
      monthly: Number(draft.monthly),
      packages,
      hasPackage: undefined,
      packageMonths: undefined,
      packagePrice: undefined,
    });
  };

  return (
    <div className="rounded-lg px-3 py-3" style={{ background: COLORS.bg, border: `1px solid ${COLORS.amber}` }}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <input placeholder="Time" value={draft.time} onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
        <select value={draft.period} onChange={(e) => setDraft((d) => ({ ...d, period: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
          <option>Morning</option>
          <option>Evening</option>
        </select>
        <input placeholder="Monthly fee ₹" type="number" value={draft.monthly} onChange={(e) => setDraft((d) => ({ ...d, monthly: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
        <input placeholder="Batch name" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
        <input placeholder="Tag (optional)" value={draft.tag} onChange={(e) => setDraft((d) => ({ ...d, tag: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
        <PackageEditor packages={packages} setPackages={setPackages} />
      </div>
      <p className="text-xs mt-2" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
        Changing the fee here only affects new admissions going forward — existing students keep whatever amount was recorded when they joined.
      </p>
      <div className="flex gap-2 mt-2">
        <button onClick={save} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
          Save changes
        </button>
        <button onClick={onCancel} className="px-4 py-2 rounded-lg text-sm" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function ManageBatches({ batches, setBatches, saveError }) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ time: "", period: "Evening", name: "", tag: "", monthly: "" });
  const [newPackages, setNewPackages] = useState([]);

  const addBatch = () => {
    if (!draft.time.trim() || !draft.name.trim() || !draft.monthly) return;
    setBatches([...batches, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time: draft.time.trim(), period: draft.period, name: draft.name.trim(), tag: draft.tag.trim(), monthly: Number(draft.monthly), packages: newPackages, active: true }]);
    setDraft({ time: "", period: "Evening", name: "", tag: "", monthly: "" });
    setNewPackages([]);
  };
  const toggleActive = (id) => setBatches(batches.map((b) => (b.id === id ? { ...b, active: !b.active } : b)));
  const saveEdit = (id, patch) => {
    setBatches(batches.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setEditingId(null);
  };
  const deleteBatch = (id) => {
    if (window.confirm("Remove this batch permanently? Existing student records will keep showing its name.")) setBatches(batches.filter((b) => b.id !== id));
  };

  return (
    <div className="rounded-xl mb-6" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-4 py-3" style={{ color: COLORS.ivory, fontFamily: "Inter", fontWeight: 600 }}>
        <span className="flex items-center gap-2 text-sm">
          Manage Batches
          <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: COLORS.hairlineSoft, color: COLORS.ivoryDim }}>{batches.filter((b) => b.active).length} active</span>
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}` }}>
          {saveError && (
            <p className="text-xs pt-3" style={{ color: COLORS.pink, fontFamily: "Inter" }}>
              Batch changes: {saveError}
            </p>
          )}
          <div className="pt-3 space-y-2">
            {batches.map((b) =>
              editingId === b.id ? (
                <BatchEditForm key={b.id} batch={b} onSave={(patch) => saveEdit(b.id, patch)} onCancel={() => setEditingId(null)} />
              ) : (
                <div key={b.id} className="flex items-center justify-between rounded-lg px-3 py-2.5" style={{ background: b.active ? COLORS.bg : COLORS.hairlineSoft, border: `1px solid ${COLORS.hairline}`, opacity: b.active ? 1 : 0.6 }}>
                  <div>
                    <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>
                      <span style={{ fontFamily: "JetBrains Mono", color: COLORS.ivoryDim }}>{b.time}</span> · {b.name} {b.tag && <span style={{ color: COLORS.amber }}>({b.tag})</span>}
                      {!b.active && <span className="ml-2 text-xs" style={{ color: COLORS.pink }}>CANCELLED</span>}
                    </p>
                    <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>
                      {money(b.monthly)}/mo{getPackages(b).map((p) => ` · ${p.months}mo pkg ${money(p.price)}`).join("")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setEditingId(b.id)} title="Edit fee / details" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold" style={{ background: COLORS.surfaceAlt, color: COLORS.amber, fontFamily: "Inter" }}>
                      Edit
                    </button>
                    <button onClick={() => toggleActive(b.id)} title={b.active ? "Cancel batch" : "Reactivate batch"} className="p-2 rounded-lg" style={{ background: COLORS.surfaceAlt, color: b.active ? COLORS.pink : COLORS.sage }}>
                      {b.active ? <Ban size={14} /> : <Undo2 size={14} />}
                    </button>
                    <button onClick={() => deleteBatch(b.id)} title="Delete permanently" className="p-2 rounded-lg" style={{ background: COLORS.surfaceAlt, color: COLORS.ivoryDim }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
          <div className="pt-2" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}` }}>
            <p className="text-xs tracking-widest uppercase mt-3 mb-2" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Add new batch</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <input placeholder="Time e.g. 5:00 – 6:00 PM" value={draft.time} onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
              <select value={draft.period} onChange={(e) => setDraft((d) => ({ ...d, period: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
                <option>Morning</option>
                <option>Evening</option>
              </select>
              <input placeholder="Monthly fee ₹" type="number" value={draft.monthly} onChange={(e) => setDraft((d) => ({ ...d, monthly: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
              <input placeholder="Batch name e.g. Hip-Hop" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
              <input placeholder="Tag (optional)" value={draft.tag} onChange={(e) => setDraft((d) => ({ ...d, tag: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={inputStyle} />
              <PackageEditor packages={newPackages} setPackages={setNewPackages} />
            </div>
            <button onClick={addBatch} className="mt-3 flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
              <Plus size={14} /> Add batch
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Admin: Students ledger ---------------- */

function RemindButton({ name, phone, amountDue, dueDate, context }) {
  // Show this whenever there's money owed OR a due date to renew for —
  // a student who paid their last cycle in full still needs a reminder
  // once that cycle's due date arrives, even though their balance is ₹0.
  if (!phone) return null;
  if (amountDue <= 0 && !dueDate) return null;
  const message =
    amountDue > 0
      ? `Hi ${name}, this is a reminder from Dance Palace. Your ${context} fee balance of ${money(amountDue)} is${
          dueDate ? ` due by ${fmtDate(dueDate)}` : " pending"
        }. Please clear it at your earliest convenience. Thank you!`
      : `Hi ${name}, this is a reminder from Dance Palace. Your ${context} membership is due for renewal${
          dueDate ? ` on ${fmtDate(dueDate)}` : ""
        }. Please confirm so we can continue your classes without interruption. Thank you!`;
  return (
    <a
      href={whatsappLink(phone, message)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold"
      style={{ background: COLORS.sageDim, color: COLORS.sage, fontFamily: "Inter" }}
    >
      <MessageCircle size={11} /> Remind
    </a>
  );
}

function DueSoonPanel({ students, batchLookup }) {
  const flagged = useMemo(() => {
    return students
      .filter((s) => !isInactiveStudent(s, batchLookup))
      .map((s) => {
        const batch = batchLookup[s.batchId];
        const dueDate = deriveCurrentDueDate(s, batch);
        return { ...s, status: computeStatus(s, batch), dueDate, daysLeft: daysUntil(dueDate) };
      })
      .filter((s) => (s.status === "Overdue" || s.status === "Pending" || s.status === "Partial") && s.dueDate && s.daysLeft <= 3)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [students, batchLookup]);

  if (flagged.length === 0) return null;

  return (
    <div className="rounded-xl p-4 mb-6" style={{ background: COLORS.pinkDim, border: `1px solid ${COLORS.pink}55` }}>
      <p className="text-sm font-semibold flex items-center gap-1.5 mb-3" style={{ color: COLORS.pink, fontFamily: "Inter" }}>
        <BellRing size={14} /> Due today or overdue — {flagged.length}
      </p>
      <div className="space-y-2">
        {flagged.map((s) => {
          const balance = Number(s.totalFeeDue) - Number(s.amountPaid);
          return (
            <div key={s.id} className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: COLORS.bg }}>
              <div>
                <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>{s.name}</p>
                <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>
                  {money(balance)} · {s.daysLeft < 0 ? `${Math.abs(s.daysLeft)}d overdue` : s.daysLeft === 0 ? "due today" : `due in ${s.daysLeft}d`}
                </p>
              </div>
              <RemindButton name={s.name} phone={s.phone} amountDue={balance} dueDate={s.dueDate} context={batchLookup[s.batchId]?.name || "class"} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusChip({ status }) {
  const s = STATUS_STYLE[status];
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tracking-wide" style={{ background: s.bg, color: s.color, fontFamily: "Inter" }}>
      {status === "Overdue" && <AlertTriangle size={11} />}
      {s.label}
    </span>
  );
}

function EditRow({ student, batch, batches, settings, setSettings, onSave, onClose }) {
  const [amountPaid, setAmountPaid] = useState(student.amountPaid);
  const [firmDueDate, setFirmDueDate] = useState(student.firmDueDate || student.nextDueDate || deriveCurrentDueDate(student, batch));
  const [photo, setPhoto] = useState(student.photo || null);
  const [batchId, setBatchId] = useState(student.batchId);
  const [paymentMethod, setPaymentMethod] = useState(student.paymentMethod || "online");
  const [showConfirmMsg, setShowConfirmMsg] = useState(false);
  const [message, setMessage] = useState("");

  const trialOverrides = settings?.trialOverrides || {};
  const overrideActive = !!trialOverrides[student.phone];

  const toggleTrialOverride = () => {
    if (!settings || !setSettings) return;
    const next = { ...trialOverrides };
    if (overrideActive) delete next[student.phone];
    else next[student.phone] = true;
    setSettings({ ...settings, trialOverrides: next });
  };

  const buildConfirmMessage = () => {
    const pkgs = getPackages(batch);
    const matchedPkg = student.plan && student.plan !== "monthly" ? pkgs.find((p) => p.id === student.plan) : null;
    const planLabel = matchedPkg ? `${matchedPkg.months}-month package` : "monthly plan";
    return `Hi ${student.name}, this is Dance Palace. We've received and confirmed your payment of ${money(student.totalFeeDue)} for the ${batch?.name || "class"} (${planLabel}). Welcome aboard — see you in class!`;
  };

  const openConfirmMessage = () => {
    setMessage(buildConfirmMessage());
    setShowConfirmMsg(true);
  };

  // Marking this cycle paid always leaves the student with the correct due
  // date already showing — counted automatically from their admission
  // date, never from a date that can go stale. "nextDueDate" is used as
  // the paid-through marker: as soon as the calendar rolls past it without
  // a new "Mark Paid", the student flips back to Overdue on its own.
  const approvePayment = () => {
    // Marking a trial student paid converts them into a regular admission,
    // so from here on their due date follows the real monthly/package
    // cycle instead of the short trial follow-up window.
    const converted = student.trial === "day1" || student.trial === "day2" ? { ...student, trial: "new" } : student;
    const fee = getCycleFee(converted, batch);
    const currentDue = deriveCurrentDueDate(converted, batch);
    onSave({
      trial: converted.trial,
      amountPaid: fee,
      totalFeeDue: fee,
      firmDueDate: currentDue,
      nextDueDate: currentDue,
      photo,
      batchId,
      paymentMethod,
    });
    openConfirmMessage();
  };

  return (
    <tr style={{ background: COLORS.surfaceAlt }}>
      <td colSpan={10} className="p-4">
        <div className="rounded-lg p-3 mb-4" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
          <p className="text-xs tracking-widest uppercase mb-2" style={{ color: COLORS.amber, fontFamily: "Inter" }}>Full Registration Details</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
            {[
              ["Full name", student.name],
              ["Gender", student.gender],
              ["Age", student.age],
              ["Phone", student.phone],
              ["Email", student.email],
              ["Occupation", student.occupation],
              ["Emergency contact", student.emergency],
              ["Date of admission", fmtDate(student.admissionDate || student.startDate)],
              ["Form filled on", fmtDate(student.formFilledOn)],
              ["Payment method", student.paymentMethod === "cash" ? "Cash" : "Online"],
              ["Trial status", TRIAL_OPTIONS.find((t) => t.id === student.trial)?.label || "—"],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{label}</p>
                <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>{value || "—"}</p>
              </div>
            ))}
          </div>
          <div className="mt-2">
            <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Full address</p>
            <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>{student.address || "—"}</p>
          </div>
          {student.description && (
            <div className="mt-2">
              <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Description / notes</p>
              <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>{student.description}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="text-xs mb-1" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Photo</p>
            <PassportPhoto photo={photo} onChange={setPhoto} width={64} />
          </div>
          <div>
            <p className="text-xs mb-1" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Batch</p>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
              {batches.map((b) => (<option key={b.id} value={b.id}>{b.time} · {b.name}{!b.active ? " (cancelled)" : ""}</option>))}
            </select>
          </div>
          <div>
            <p className="text-xs mb-1" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Payment method</p>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setPaymentMethod("online")} className="px-3 py-2 rounded-lg text-xs" style={{ background: paymentMethod === "online" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${paymentMethod === "online" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}>
                Online
              </button>
              <button type="button" onClick={() => setPaymentMethod("cash")} className="px-3 py-2 rounded-lg text-xs" style={{ background: paymentMethod === "cash" ? COLORS.amberDim : COLORS.bg, border: `1px solid ${paymentMethod === "cash" ? COLORS.amber : COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}>
                Cash
              </button>
            </div>
          </div>
          <div>
            <p className="text-xs mb-1" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Amount paid</p>
            <input type="number" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} className="rounded-lg px-3 py-2 text-sm w-32 outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
          </div>
          <div>
            <p className="text-xs mb-1" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
              Paid through (auto-counted from their admission date — only change this for a manual override, e.g. a grace extension)
            </p>
            <div className="flex flex-wrap gap-2">
              <input type="date" value={firmDueDate} onChange={(e) => setFirmDueDate(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono", colorScheme: "dark" }} />
              <button
                type="button"
                onClick={() => setFirmDueDate(deriveCurrentDueDate(student, batch))}
                className="px-3 py-2 rounded-lg text-xs font-semibold"
                style={{ background: COLORS.hairlineSoft, color: COLORS.ivory, fontFamily: "Inter" }}
              >
                Reset to current cycle
              </button>
            </div>
          </div>
          <button onClick={() => onSave({ amountPaid: Number(amountPaid) || 0, firmDueDate, nextDueDate: firmDueDate, photo, batchId, paymentMethod })} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
            Save
          </button>
          <button
            onClick={approvePayment}
            className="px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5"
            style={{ background: COLORS.sageDim, color: COLORS.sage, fontFamily: "Inter" }}
          >
            <Check size={14} /> Mark Paid
          </button>
          {student.paymentProof ? (
            <a href={student.paymentProof} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-lg text-xs" style={{ background: COLORS.hairlineSoft, color: COLORS.ivoryDim, fontFamily: "Inter" }}>
              View payment screenshot
            </a>
          ) : student.paymentMethod === "cash" ? (
            <span className="px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: COLORS.amberDim, color: COLORS.amber, fontFamily: "Inter" }}>
              Cash payment — no screenshot
            </span>
          ) : null}
          <button
            onClick={toggleTrialOverride}
            className="px-3 py-2 rounded-lg text-xs font-semibold"
            style={{ background: overrideActive ? COLORS.sageDim : COLORS.hairlineSoft, color: overrideActive ? COLORS.sage : COLORS.ivoryDim, fontFamily: "Inter" }}
          >
            {overrideActive ? "2nd free trial approved" : "Approve 2nd free trial"}
          </button>
          <button onClick={onClose} className="px-3 py-2 rounded-lg text-sm ml-auto" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
            <X size={16} />
          </button>
        </div>

        {showConfirmMsg && (
          <div className="mt-4 rounded-lg p-3" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
            <p className="text-xs mb-1.5" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Payment confirmation message — edit if needed, then send</p>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
              style={inputStyle}
            />
            <div className="flex gap-2 mt-2">
              <a
                href={whatsappLink(student.phone, message)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5"
                style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}
              >
                <MessageCircle size={14} /> Send via WhatsApp
              </a>
              <button onClick={() => setShowConfirmMsg(false)} className="px-3 py-2 rounded-lg text-sm" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
                Close
              </button>
            </div>
          </div>
        )}
      </td>
    </tr>
  );
}

function AddStudent({ batches, onAdd }) {
  const [open, setOpen] = useState(false);
  const activeBatches = batches.filter((b) => b.active);
  const [draft, setDraft] = useState({
    name: "",
    phone: "",
    age: "",
    batchId: activeBatches[0]?.id || "",
    startDate: todayStr(),
    totalFeeDue: "",
    amountPaid: "",
  });

  const batch = batches.find((b) => b.id === draft.batchId);

  const add = () => {
    if (!draft.name.trim() || !draft.phone.trim() || !draft.batchId) return;
    const fee = draft.totalFeeDue !== "" ? Number(draft.totalFeeDue) : batch?.monthly || 0;
    const paid = Number(draft.amountPaid) || 0;
    const nextDueDate = addMonths(draft.startDate, 1);
    onAdd({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: draft.name.trim(),
      age: draft.age,
      phone: draft.phone.trim(),
      emergency: "",
      photo: null,
      batchId: draft.batchId,
      plan: "monthly",
      trial: "new",
      startDate: draft.startDate,
      totalFeeDue: fee,
      amountPaid: paid,
      nextDueDate,
      firmDueDate: nextDueDate,
      createdAt: new Date().toISOString(),
    });
    setDraft({ name: "", phone: "", age: "", batchId: activeBatches[0]?.id || "", startDate: todayStr(), totalFeeDue: "", amountPaid: "" });
    setOpen(false);
  };

  return (
    <div className="rounded-xl mb-6" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-4 py-3" style={{ color: COLORS.ivory, fontFamily: "Inter", fontWeight: 600 }}>
        <span className="text-sm flex items-center gap-1.5"><Plus size={14} color={COLORS.amber} /> Add Student Manually</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}` }}>
          <div className="grid grid-cols-2 gap-2 pt-3">
            <input placeholder="Name" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
            <input placeholder="Phone" value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))} inputMode="tel" className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
            <input placeholder="Age (optional)" value={draft.age} onChange={(e) => setDraft((d) => ({ ...d, age: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle} />
            <select value={draft.batchId} onChange={(e) => setDraft((d) => ({ ...d, batchId: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
              {activeBatches.map((b) => (<option key={b.id} value={b.id}>{b.time} · {b.name}</option>))}
            </select>
            <input type="date" value={draft.startDate} onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono", colorScheme: "dark" }} />
            <input placeholder={`Total fee ₹ (default ${money(batch?.monthly || 0)})`} type="number" value={draft.totalFeeDue} onChange={(e) => setDraft((d) => ({ ...d, totalFeeDue: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
            <input placeholder="Amount already paid ₹" type="number" value={draft.amountPaid} onChange={(e) => setDraft((d) => ({ ...d, amountPaid: e.target.value }))} className="rounded-lg px-3 py-2 text-sm outline-none col-span-2" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
          </div>
          <button onClick={add} className="mt-2 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
            Add student
          </button>
        </div>
      )}
    </div>
  );
}

function StudentLedger({ students, updateStudent, removeStudent, addStudent, batches, setBatches, batchError, studentError, settings, setSettings }) {
  const [query, setQuery] = useState("");
  const [batchFilter, setBatchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewFilter, setViewFilter] = useState("active"); // active | left | all
  const [openRow, setOpenRow] = useState(null);

  const batchLookup = useMemo(() => Object.fromEntries(batches.map((b) => [b.id, b])), [batches]);

  const filtered = useMemo(() => {
    return students
      .map((s) => {
        const batch = batchLookup[s.batchId];
        return { ...s, status: computeStatus(s, batch), dueDate: deriveCurrentDueDate(s, batch), inactive: isInactiveStudent(s, batchLookup) };
      })
      .filter((s) => {
      if (viewFilter === "active" && s.inactive) return false;
      if (viewFilter === "left" && !s.inactive) return false;
      if (batchFilter !== "all" && s.batchId !== batchFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (query) {
        const q = query.toLowerCase();
        if (!s.name.toLowerCase().includes(q) && !s.phone.includes(q)) return false;
      }
      return true;
    });
  }, [students, batchFilter, statusFilter, viewFilter, query, batchLookup]);

  const counts = useMemo(() => {
    const c = { Paid: 0, Partial: 0, Pending: 0, Overdue: 0 };
    students.filter((s) => !isInactiveStudent(s, batchLookup)).forEach((s) => (c[computeStatus(s, batchLookup[s.batchId])] += 1));
    return c;
  }, [students, batchLookup]);

  const leftCount = useMemo(() => students.filter((s) => isInactiveStudent(s, batchLookup)).length, [students, batchLookup]);

  // Due dates are now always counted automatically from each student's own
  // admission date, so this only ever matters for very old records that
  // have neither an admission date nor any saved due date at all.
  const missingDueCount = useMemo(() => students.filter((s) => !s.startDate && !s.nextDueDate && !s.firmDueDate).length, [students]);
  const [fixingDue, setFixingDue] = useState(false);

  const fixMissingDueDates = async () => {
    setFixingDue(true);
    try {
      for (const s of students) {
        if (!s.startDate && !s.nextDueDate && !s.firmDueDate) {
          const d = computeNextDue(s.startDate, 1);
          await updateStudent(s.id, { nextDueDate: d, firmDueDate: s.firmDueDate || d });
        }
      }
    } finally {
      setFixingDue(false);
    }
  };

  return (
    <div>
      <ManageBatches batches={batches} setBatches={setBatches} saveError={batchError} />
      <AddStudent batches={batches} onAdd={addStudent} />
      {missingDueCount > 0 && (
        <div className="rounded-xl p-4 mb-6 flex items-center justify-between flex-wrap gap-3" style={{ background: COLORS.amberDim, border: `1px solid ${COLORS.amber}55` }}>
          <p className="text-sm" style={{ color: COLORS.amber, fontFamily: "Inter" }}>
            {missingDueCount} student{missingDueCount > 1 ? "s have" : " has"} no due date saved — fix them in one tap.
          </p>
          <button onClick={fixMissingDueDates} disabled={fixingDue} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
            {fixingDue ? "Fixing…" : `Fix ${missingDueCount} due date${missingDueCount > 1 ? "s" : ""}`}
          </button>
        </div>
      )}
      <DueSoonPanel students={students} batchLookup={batchLookup} />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {Object.entries(counts).map(([status, n]) => {
          const s = STATUS_STYLE[status];
          return (
            <div key={status} className="rounded-xl p-4" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
              <p className="text-xs tracking-widest uppercase" style={{ color: s.color, fontFamily: "Inter" }}>{status}</p>
              <p className="text-3xl mt-1" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory }}>{n}</p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-2 rounded-lg px-3 py-2 flex-1 min-w-[200px]" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
          <Search size={15} color={COLORS.ivoryDim} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or phone" className="bg-transparent outline-none text-sm w-full" style={{ color: COLORS.ivory, fontFamily: "Inter" }} />
        </div>
        <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
          <option value="all">All batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.time} · {b.name}{!b.active ? " (cancelled)" : ""}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
          <option value="all">All statuses</option>
          {Object.keys(STATUS_STYLE).map((s) => (<option key={s} value={s}>{s}</option>))}
        </select>
        <select value={viewFilter} onChange={(e) => setViewFilter(e.target.value)} className="rounded-lg px-3 py-2 text-sm outline-none" style={inputStyle}>
          <option value="active">Active students</option>
          <option value="left">Left / not coming{leftCount > 0 ? ` (${leftCount})` : ""}</option>
          <option value="all">All (active + left)</option>
        </select>
      </div>

      <div className="rounded-xl overflow-hidden" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ fontFamily: "Inter" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.hairline}` }}>
                {["Photo", "Name", "Batch", "Contact", "Start Date", "Total Due", "Paid", "Status", "Next Due", ""].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs tracking-widest uppercase" style={{ color: COLORS.ivoryDim }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-10 text-center" style={{ color: COLORS.ivoryDim }}>No students match this view.</td></tr>
              )}
              {filtered.map((s) => {
                const b = batchLookup[s.batchId];
                const isOpen = openRow === s.id;
                return (
                  <React.Fragment key={s.id}>
                    <tr onClick={() => setOpenRow(isOpen ? null : s.id)} className="cursor-pointer transition-colors" style={{ borderBottom: `1px solid ${COLORS.hairlineSoft}` }}>
                      <td className="px-4 py-3">
                        {s.photo ? (
                          <img src={s.photo} alt="" className="w-9 h-11 object-cover rounded" style={{ border: `1px solid ${COLORS.hairline}` }} />
                        ) : (
                          <div className="w-9 h-11 rounded flex items-center justify-center" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }}>
                            <User size={14} color={COLORS.hairline} />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivory, fontWeight: 600 }}>
                        {s.name}
                        {s.active === false && (
                          <span className="ml-2 px-1.5 py-0.5 rounded text-xs" style={{ background: COLORS.hairlineSoft, color: COLORS.ivoryDim, fontFamily: "Inter" }}>LEFT</span>
                        )}
                      </td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivoryDim }}>
                        {b ? b.time : "—"}<br />
                        <span style={{ color: COLORS.ivory }}>{b ? b.name : "Deleted batch"}</span>
                        {b && !b.active && <span style={{ color: COLORS.pink }}> (cancelled)</span>}
                      </td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>{s.phone}</td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>{fmtDate(s.startDate)}</td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivory, fontFamily: "JetBrains Mono" }}>{money(s.totalFeeDue)}</td>
                      <td className="px-4 py-3" style={{ color: COLORS.ivory, fontFamily: "JetBrains Mono" }}>{money(s.amountPaid)}</td>
                      <td className="px-4 py-3"><StatusChip status={s.status} /></td>
                      <td className="px-4 py-3" style={{ color: s.status === "Overdue" ? COLORS.pink : COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>{fmtDate(s.dueDate)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {s.status !== "Paid" && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                // Marking a trial student paid converts them into a
                                // regular admission (so future due dates use the real
                                // monthly/package cycle instead of the trial follow-up window).
                                const converted = { ...s, trial: "new" };
                                const fee = getCycleFee(converted, b);
                                const dueDate = deriveCurrentDueDate(converted, b);
                                updateStudent(s.id, { trial: "new", amountPaid: fee, totalFeeDue: fee, nextDueDate: dueDate, firmDueDate: dueDate });
                              }}
                              title="Mark this cycle as paid — moves their due date to the next cycle automatically"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold"
                              style={{ background: COLORS.sageDim, color: COLORS.sage, fontFamily: "Inter" }}
                            >
                              <Check size={11} /> Mark Paid
                            </button>
                          )}
                          <RemindButton name={s.name} phone={s.phone} amountDue={Number(s.totalFeeDue) - Number(s.amountPaid)} dueDate={s.dueDate} context={b?.name || "class"} />
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateStudent(s.id, { active: s.active === false ? true : false });
                            }}
                            title={s.active === false ? "Mark as active again" : "Mark as left / not coming — keeps their data"}
                            className="p-1.5 rounded-lg"
                            style={{ background: COLORS.hairlineSoft, color: s.active === false ? COLORS.sage : COLORS.amber }}
                          >
                            {s.active === false ? <Undo2 size={12} /> : <Ban size={12} />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Remove ${s.name} from the ledger? This cannot be undone.`)) removeStudent(s.id);
                            }}
                            title="Remove student"
                            className="p-1.5 rounded-lg"
                            style={{ background: COLORS.hairlineSoft, color: COLORS.pink }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <EditRow
                        student={s}
                        batch={b}
                        batches={batches}
                        settings={settings}
                        setSettings={setSettings}
                        onClose={() => setOpenRow(null)}
                        onSave={(patch) => { updateStudent(s.id, patch); setOpenRow(null); }}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {students.length > 0 && (
        <button
          onClick={() => { if (window.confirm("Clear all student records? This cannot be undone.")) students.forEach((s) => removeStudent(s.id)); }}
          className="mt-4 flex items-center gap-1.5 text-xs"
          style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}
        >
          <RotateCcw size={12} /> Reset all student data
        </button>
      )}
    </div>
  );
}

/* ---------------- Admin: Workshop management ---------------- */

function PosterUpload({ poster, onChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await resizeImageFile(file, 900, 0.82);
      onChange(dataUrl);
    } catch (err) {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative w-full" style={{ aspectRatio: "16/9", background: poster ? undefined : COLORS.hairlineSoft, borderBottom: `1px solid ${COLORS.hairline}` }}>
      {poster ? <img src={poster} alt="" className="w-full h-full object-cover" /> : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1">
          <ImagePlus size={22} color={COLORS.ivoryDim} />
          <span className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No poster yet</span>
        </div>
      )}
      <button onClick={() => inputRef.current?.click()} disabled={busy} className="absolute bottom-2 right-2 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold" style={{ background: `${COLORS.bg}E6`, color: COLORS.amber, fontFamily: "Inter" }}>
        {busy ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />}
        {poster ? "Change poster" : "Add poster"}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

function AdminWorkshopCard({ workshop, allParticipants, updateParticipantItem, removeParticipantItem, onUpdate, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const participants = allParticipants.filter((p) => p.workshopId === workshop.id);
  const paidCount = participants.filter((p) => p.paid).length;

  const togglePaid = (id, current) => updateParticipantItem(id, { paid: !current });
  const removeParticipant = (id) => removeParticipantItem(id);

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
      <PosterUpload poster={workshop.poster} onChange={(poster) => onUpdate({ poster })} />
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs tracking-widest uppercase" style={{ color: COLORS.amber, fontFamily: "Inter" }}>
              {workshop.date ? fmtDate(workshop.date) : "Date TBA"} {workshop.time && `· ${workshop.time}`}
            </p>
            <h3 className="text-2xl leading-tight mt-0.5" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 0.5 }}>{workshop.title}</h3>
          </div>
          <button onClick={onDelete} className="p-1.5 rounded-lg shrink-0" style={{ color: COLORS.ivoryDim }}><Trash2 size={14} /></button>
        </div>
        {workshop.description && <p className="text-sm mt-2" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>{workshop.description}</p>}
        <div className="flex items-center justify-between mt-4">
          <p className="text-lg" style={{ fontFamily: "JetBrains Mono", color: COLORS.ivory, fontWeight: 700 }}>{money(workshop.fee)}</p>
          <button onClick={() => setExpanded(!expanded)} className="text-xs flex items-center gap-1 px-3 py-1.5 rounded-full" style={{ background: COLORS.hairlineSoft, color: COLORS.ivoryDim, fontFamily: "Inter" }}>
            {participants.length} registered · {paidCount} paid {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>
      {expanded && (
        <div className="px-5 pb-5 space-y-2" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}`, paddingTop: 12 }}>
          {participants.length === 0 && <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No registrations yet.</p>}
          {participants.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: COLORS.bg }}>
              <div className="flex items-center gap-3">
                {p.photo ? <img src={p.photo} alt="" className="w-8 h-10 object-cover rounded" style={{ border: `1px solid ${COLORS.hairline}` }} /> : (
                  <div className="w-8 h-10 rounded flex items-center justify-center" style={{ background: COLORS.surfaceAlt }}><User size={12} color={COLORS.hairline} /></div>
                )}
                <div>
                  <p className="text-sm" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>{p.name}</p>
                  {p.phone && <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "JetBrains Mono" }}>{p.phone}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!p.paid && <RemindButton name={p.name} phone={p.phone} amountDue={workshop.fee} dueDate={workshop.date} context={workshop.title} />}
                <button onClick={() => togglePaid(p.id, p.paid)} className="text-xs px-2.5 py-1 rounded-full font-bold" style={{ background: p.paid ? COLORS.sageDim : COLORS.hairlineSoft, color: p.paid ? COLORS.sage : COLORS.ivoryDim, fontFamily: "Inter" }}>
                  {p.paid ? "PAID" : "UNPAID"}
                </button>
                <button onClick={() => removeParticipant(p.id)} style={{ color: COLORS.ivoryDim }}><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AdminWorkshops({ workshops, addWorkshop, updateWorkshopItem, removeWorkshopItem, participants, updateParticipantItem, removeParticipantItem }) {
  const [draft, setDraft] = useState({ title: "", date: "", time: "", fee: "", description: "" });

  const createWorkshop = () => {
    if (!draft.title.trim()) return;
    addWorkshop({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: draft.title.trim(), date: draft.date, time: draft.time.trim(), fee: Number(draft.fee) || 0, description: draft.description.trim(), poster: null, createdAt: new Date().toISOString() });
    setDraft({ title: "", date: "", time: "", fee: "", description: "" });
  };
  const updateWorkshop = (id, patch) => updateWorkshopItem(id, patch);
  const deleteWorkshop = (id) => { if (window.confirm("Delete this workshop/event and its registrations?")) removeWorkshopItem(id); };

  return (
    <div>
      <div className="rounded-2xl p-6 mb-6" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
        <div className="flex items-center gap-2 mb-4">
          <Sparkles size={18} color={COLORS.amber} />
          <h2 className="text-2xl" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 1 }}>New Workshop / Event</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Title" required>
            <input placeholder="e.g. Contemporary Choreography Intensive" value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
          </Field>
          <Field label="Fee">
            <input type="number" placeholder="₹" value={draft.fee} onChange={(e) => setDraft((d) => ({ ...d, fee: e.target.value }))} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
          </Field>
          <Field label="Date">
            <input type="date" value={draft.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={{ ...inputStyle, fontFamily: "JetBrains Mono", colorScheme: "dark" }} />
          </Field>
          <Field label="Time">
            <input placeholder="e.g. 5:00 – 8:00 PM" value={draft.time} onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none" style={inputStyle} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Details">
              <textarea placeholder="Choreographer, theme, level, anything worth noting" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} rows={2} className="w-full rounded-lg px-3 py-2.5 text-sm outline-none resize-none" style={inputStyle} />
            </Field>
          </div>
        </div>
        <p className="text-xs mt-3" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Add or swap the poster after creating — it's what students see publicly, everything else here stays private.</p>
        <button onClick={createWorkshop} className="mt-3 flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
          <Plus size={14} /> Publish workshop
        </button>
      </div>

      {workshops.length === 0 ? (
        <p className="text-center text-sm py-10" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No workshops or events yet — create one above.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workshops.map((w) => (
            <AdminWorkshopCard
              key={w.id}
              workshop={w}
              allParticipants={participants}
              updateParticipantItem={updateParticipantItem}
              removeParticipantItem={removeParticipantItem}
              onUpdate={(patch) => updateWorkshop(w.id, patch)}
              onDelete={() => deleteWorkshop(w.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Admin area (PIN-gated) ---------------- */

function RecoverOldData({ students, addStudent }) {
  const [checking, setChecking] = useState(false);
  const [found, setFound] = useState(null); // null = not checked, [] = checked & empty, [...] = found records
  const [recovering, setRecovering] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  const checkOldData = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await storage.get("dp-students");
      const old = res ? JSON.parse(res.value) : [];
      setFound(Array.isArray(old) ? old : []);
    } catch (e) {
      setError("Could not check — try again in a moment.");
    } finally {
      setChecking(false);
    }
  };

  const recover = async () => {
    if (!found || found.length === 0) return;
    setRecovering(true);
    setError(null);
    try {
      const existingIds = new Set(students.map((s) => s.id));
      for (const old of found) {
        if (!existingIds.has(old.id)) {
          await addStudent(old);
        }
      }
      setDone(true);
    } catch (e) {
      setError("Some records may not have transferred — check your Students list.");
    } finally {
      setRecovering(false);
    }
  };

  return (
    <div className="mt-6 pt-5" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}` }}>
      <h3 className="text-sm font-semibold mb-1" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>Recover Older Records</h3>
      <p className="text-xs mb-3" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
        If students from before a recent update aren't showing in your list, they may still be saved under the old storage format. Check here to bring them back.
      </p>
      {found === null && (
        <button onClick={checkOldData} disabled={checking} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>
          {checking ? "Checking…" : "Check for older records"}
        </button>
      )}
      {found !== null && found.length === 0 && !done && (
        <p className="text-xs" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>No older records found — nothing to recover.</p>
      )}
      {found !== null && found.length > 0 && !done && (
        <div>
          <p className="text-xs mb-2" style={{ color: COLORS.amber, fontFamily: "Inter" }}>
            Found {found.length} older record{found.length > 1 ? "s" : ""}. Recovering will add any that aren't already in your current list.
          </p>
          <button onClick={recover} disabled={recovering} className="px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5" style={{ background: COLORS.sageDim, color: COLORS.sage, fontFamily: "Inter" }}>
            {recovering ? "Recovering…" : `Recover ${found.length} record${found.length > 1 ? "s" : ""}`}
          </button>
        </div>
      )}
      {done && <p className="text-xs" style={{ color: COLORS.sage, fontFamily: "Inter" }}>Done — check your Students list.</p>}
      {error && <p className="text-xs mt-2" style={{ color: COLORS.pink, fontFamily: "Inter" }}>{error}</p>}
    </div>
  );
}

function BackupPanel({ students, batches, workshops, participants, settings, replaceStudents, setBatches, replaceWorkshops, replaceParticipants, setSettings }) {
  const fileRef = useRef(null);
  const [restored, setRestored] = useState(false);
  const [importError, setImportError] = useState(null);

  const exportStudentsCSV = () => {
    const headers = ["Name", "Age", "Phone", "Emergency Contact", "Batch", "Plan", "Start Date", "Total Fee Due", "Amount Paid", "Payment Status", "Next Due Date"];
    const rows = students.map((s) => {
      const b = batches.find((x) => x.id === s.batchId);
      return [s.name, s.age, s.phone, s.emergency, b ? `${b.time} ${b.name}` : "—", s.plan, fmtDate(s.startDate), s.totalFeeDue, s.amountPaid, computeStatus(s, b), fmtDate(deriveCurrentDueDate(s, b))];
    });
    downloadBlob(`dance-palace-students-${todayStr()}.csv`, rowsToCSV(headers, rows), "text/csv");
  };

  const exportWorkshopsCSV = () => {
    const headers = ["Workshop", "Date", "Time", "Fee", "Participant Name", "Participant Phone", "Paid"];
    const rows = [];
    workshops.forEach((w) => {
      const wParticipants = participants.filter((p) => p.workshopId === w.id);
      wParticipants.forEach((p) => rows.push([w.title, fmtDate(w.date), w.time, w.fee, p.name, p.phone, p.paid ? "Yes" : "No"]));
      if (wParticipants.length === 0) rows.push([w.title, fmtDate(w.date), w.time, w.fee, "—", "—", "—"]);
    });
    downloadBlob(`dance-palace-workshops-${todayStr()}.csv`, rowsToCSV(headers, rows), "text/csv");
  };

  const exportFullBackup = () => {
    const data = { exportedAt: new Date().toISOString(), students, batches, workshops, participants, settings };
    downloadBlob(`dance-palace-backup-${todayStr()}.json`, JSON.stringify(data, null, 2), "application/json");
  };

  const handleRestore = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!window.confirm("This will replace all current students, batches, and workshops with the backup file. Continue?")) return;
        if (Array.isArray(data.students)) replaceStudents(data.students);
        if (Array.isArray(data.batches)) setBatches(data.batches);
        if (Array.isArray(data.workshops)) replaceWorkshops(data.workshops);
        if (Array.isArray(data.participants)) replaceParticipants(data.participants);
        if (data.settings) setSettings(data.settings);
        setRestored(true);
        setTimeout(() => setRestored(false), 2500);
      } catch (err) {
        setImportError("That file doesn't look like a valid Dance Palace backup.");
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="max-w-sm rounded-xl p-5 mt-4" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
      <h3 className="text-sm font-semibold mb-1" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>Backup & Restore</h3>
      <p className="text-xs mb-3" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Download copies of your data. Keep the full backup somewhere safe — it's the only way to restore everything if something goes wrong.</p>
      <div className="space-y-2">
        <button onClick={exportStudentsCSV} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}>
          <Download size={14} color={COLORS.amber} /> Export students (CSV)
        </button>
        <button onClick={exportWorkshopsCSV} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}`, color: COLORS.ivory, fontFamily: "Inter" }}>
          <Download size={14} color={COLORS.amber} /> Export workshops (CSV)
        </button>
        <button onClick={exportFullBackup} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold" style={{ background: COLORS.amberDim, border: `1px solid ${COLORS.amber}`, color: COLORS.ivory, fontFamily: "Inter" }}>
          <Download size={14} /> Full backup (JSON — includes photos)
        </button>
        <button onClick={() => fileRef.current?.click()} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}`, color: COLORS.ivoryDim, fontFamily: "Inter" }}>
          <Upload size={14} /> Restore from full backup
        </button>
        <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={handleRestore} />
      </div>
      {restored && <p className="text-xs mt-2" style={{ color: COLORS.sage, fontFamily: "Inter" }}>Backup restored.</p>}
      {importError && <p className="text-xs mt-2" style={{ color: COLORS.pink, fontFamily: "Inter" }}>{importError}</p>}
    </div>
  );
}

function AdminArea({ students, updateStudent, removeStudent, addStudent, replaceStudents, batches, setBatches, workshops, addWorkshop, updateWorkshopItem, removeWorkshopItem, replaceWorkshops, participants, updateParticipantItem, removeParticipantItem, replaceParticipants, settings, setSettings, onLock, studentError, batchError }) {
  const [section, setSection] = useState("students");
  const [pinDraft, setPinDraft] = useState("");
  const [pinSaved, setPinSaved] = useState(false);

  const savePin = () => {
    if (pinDraft.trim().length < 4) return;
    setSettings({ ...settings, pin: pinDraft.trim() });
    setPinDraft("");
    setPinSaved(true);
    setTimeout(() => setPinSaved(false), 2000);
  };

  return (
    <div className="max-w-6xl mx-auto mt-6 px-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${COLORS.hairline}` }}>
          <NavButton active={section === "students"} onClick={() => setSection("students")} icon={<Users size={14} />}>Students</NavButton>
          <NavButton active={section === "workshops"} onClick={() => setSection("workshops")} icon={<CalendarDays size={14} />}>Workshops</NavButton>
          <NavButton active={section === "settings"} onClick={() => setSection("settings")} icon={<KeyRound size={14} />}>Settings</NavButton>
        </div>
        <button onClick={onLock} className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg" style={{ color: COLORS.ivoryDim, background: COLORS.surface, border: `1px solid ${COLORS.hairline}`, fontFamily: "Inter" }}>
          <LogOut size={12} /> Lock admin
        </button>
      </div>

      {section === "students" && (
        <StudentLedger
          students={students}
          updateStudent={updateStudent}
          removeStudent={removeStudent}
          addStudent={addStudent}
          batches={batches}
          setBatches={setBatches}
          batchError={batchError}
          studentError={studentError}
          settings={settings}
          setSettings={setSettings}
        />
      )}
      {section === "workshops" && (
        <AdminWorkshops
          workshops={workshops}
          addWorkshop={addWorkshop}
          updateWorkshopItem={updateWorkshopItem}
          removeWorkshopItem={removeWorkshopItem}
          participants={participants}
          updateParticipantItem={updateParticipantItem}
          removeParticipantItem={removeParticipantItem}
        />
      )}
      {section === "settings" && (
        <div className="max-w-sm rounded-xl p-5" style={{ background: COLORS.surface, border: `1px solid ${COLORS.hairline}` }}>
          <h3 className="text-sm font-semibold mb-1" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>Change Admin PIN</h3>
          <p className="text-xs mb-3" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>Current PIN is required by anyone before they can see student or payment data. At least 4 digits.</p>
          <input type="password" inputMode="numeric" value={pinDraft} onChange={(e) => setPinDraft(e.target.value)} placeholder="New PIN" className="w-full rounded-lg px-3 py-2.5 text-sm outline-none mb-2" style={{ ...inputStyle, fontFamily: "JetBrains Mono" }} />
          <button onClick={savePin} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: COLORS.amber, color: COLORS.bg, fontFamily: "Inter" }}>Update PIN</button>
          {pinSaved && <p className="text-xs mt-2" style={{ color: COLORS.sage, fontFamily: "Inter" }}>PIN updated.</p>}

          <div className="mt-6 pt-5" style={{ borderTop: `1px solid ${COLORS.hairlineSoft}` }}>
            <h3 className="text-sm font-semibold mb-1" style={{ color: COLORS.ivory, fontFamily: "Inter" }}>Payment QR Code</h3>
            <p className="text-xs mb-3" style={{ color: COLORS.ivoryDim, fontFamily: "Inter" }}>
              Upload your GPay / UPI QR code screenshot — this shows on the public admission form so students know where to pay before uploading their proof.
            </p>
            {settings.paymentQR && (
              <img src={settings.paymentQR} alt="Payment QR" className="w-40 h-40 object-contain rounded-lg mb-2" style={{ background: COLORS.bg, border: `1px solid ${COLORS.hairline}` }} />
            )}
            <QRUpload qr={settings.paymentQR} onChange={(paymentQR) => setSettings({ ...settings, paymentQR })} />
          </div>

          <RecoverOldData students={students} addStudent={addStudent} />

          <BackupPanel
            students={students}
            batches={batches}
            workshops={workshops}
            participants={participants}
            settings={settings}
            replaceStudents={replaceStudents}
            setBatches={setBatches}
            replaceWorkshops={replaceWorkshops}
            replaceParticipants={replaceParticipants}
            setSettings={setSettings}
          />
        </div>
      )}
    </div>
  );
}

/* ---------------- App ---------------- */

export default function App() {
  useFonts();
  const [tab, setTab] = useState("form");
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef(null);

  const handleSecretTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 2000);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setTab("admin");
    }
  };

  const { items: students, addItem: addStudent, updateItem: updateStudent, removeItem: removeStudent, replaceAll: replaceStudents, loading: loadingStudents, error: studentError } = useDocCollection("dp-students-items");
  const { items: batches, setItems: setBatches, loading: loadingBatches, error: batchError } = useCollection("dp-batches", DEFAULT_BATCHES);
  const { items: workshops, addItem: addWorkshop, updateItem: updateWorkshopItem, removeItem: removeWorkshopItem, replaceAll: replaceWorkshops, loading: loadingWorkshops, error: workshopError } = useDocCollection("dp-workshops-items");
  const { items: participants, addItem: addParticipantItem, updateItem: updateParticipantItem, removeItem: removeParticipantItem, replaceAll: replaceParticipants, loading: loadingParticipants, error: participantError } = useDocCollection("dp-participants-items");
  const { items: settings, setItems: setSettings, loading: loadingSettings, error: settingsError } = useCollection("dp-settings", { pin: DEFAULT_PIN });

  const addWorkshopParticipant = (workshopId, participant) => {
    addParticipantItem({ ...participant, workshopId });
  };

  const loading = loadingStudents || loadingBatches || loadingWorkshops || loadingParticipants || loadingSettings;
  const error = studentError || batchError || workshopError || participantError || settingsError;

  return (
    <div className="min-h-screen" style={{ background: COLORS.bg }}>
      <div className="sticky top-0 z-10 backdrop-blur" style={{ background: `${COLORS.bg}E6`, borderBottom: `1px solid ${COLORS.hairline}` }}>
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div onClick={handleSecretTap} className="select-none" style={{ cursor: "default" }}>
            <p className="text-xs tracking-[0.3em] uppercase" style={{ color: COLORS.amber, fontFamily: "Inter" }}>Vadodara, Gujarat</p>
            <h1 className="text-2xl leading-none" style={{ fontFamily: "Bebas Neue", color: COLORS.ivory, letterSpacing: 1 }}>Dance Palace</h1>
          </div>
          <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${COLORS.hairline}` }}>
            <NavButton active={tab === "form"} onClick={() => setTab("form")} icon={<Ticket size={14} />}>Registration</NavButton>
            <NavButton active={tab === "workshops"} onClick={() => setTab("workshops")} icon={<Sparkles size={14} />}>Workshops & Events</NavButton>
          </div>
        </div>
      </div>

      {error && (
        <div className="max-w-6xl mx-auto mt-4 mx-4 px-4 py-2 rounded-lg text-xs" style={{ background: COLORS.pinkDim, color: COLORS.pink, fontFamily: "Inter" }}>{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-24"><Loader2 className="animate-spin" color={COLORS.amber} /></div>
      ) : tab === "form" ? (
        <RegistrationForm batches={batches} settings={settings} students={students} onSubmit={addStudent} />
      ) : tab === "workshops" ? (
        <PublicWorkshops workshops={workshops} settings={settings} addParticipant={addWorkshopParticipant} />
      ) : (
        <AdminGate pin={settings.pin || DEFAULT_PIN} unlocked={adminUnlocked} onUnlock={() => setAdminUnlocked(true)}>
          <AdminArea
            students={students}
            updateStudent={updateStudent}
            removeStudent={removeStudent}
            addStudent={addStudent}
            replaceStudents={replaceStudents}
            batches={batches}
            setBatches={setBatches}
            workshops={workshops}
            addWorkshop={addWorkshop}
            updateWorkshopItem={updateWorkshopItem}
            removeWorkshopItem={removeWorkshopItem}
            replaceWorkshops={replaceWorkshops}
            participants={participants}
            updateParticipantItem={updateParticipantItem}
            removeParticipantItem={removeParticipantItem}
            replaceParticipants={replaceParticipants}
            settings={settings}
            setSettings={setSettings}
            studentError={studentError}
            batchError={batchError}
            onLock={() => {
              setAdminUnlocked(false);
              setTab("form");
            }}
          />
        </AdminGate>
      )}

      <div className="text-center pb-8 pt-4">
        <p className="text-xs" style={{ color: COLORS.hairlineSoft, fontFamily: "Inter" }}>Dance Palace, Vadodara</p>
      </div>
    </div>
  );
}
