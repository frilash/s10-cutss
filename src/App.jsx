import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Scissors, Calendar, Clock, Phone, User, Check, X, MessageCircle,
  ChevronRight, ChevronLeft, Lock, LayoutDashboard, Users, Settings as SettingsIcon,
  Plus, Trash2, Pencil, Sun, Moon, Search, ArrowLeft, AlertCircle, CalendarX, Ban
} from "lucide-react";
import { createClient } from "@supabase/supabase-js";

/* ---------------------------------------------------------
   SUPABASE — pega aquí la URL y la clave "anon public"
   de tu proyecto (Configuración → API en supabase.com).
   Instrucciones completas al final de la respuesta del chat.
--------------------------------------------------------- */
const SUPABASE_URL = "https://hqlbqwgueipgnsvutmsf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhxbGJxd2d1ZWlwZ25zdnV0bXNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQzNTUyODAsImV4cCI6MjA5OTkzMTI4MH0.hkVIF9DTscooAsoiIosUAV1-wWb6zoX3duVRH9vueUQ";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ---------------------------------------------------------
   CONSTANTS
--------------------------------------------------------- */
const GOLD = "#C9A227";
const WORKING_DAYS_ORDER = [2, 4, 6, 0]; // Tue, Thu, Sat, Sun
const WEEKDAY_LABELS = { 0: "Domingo", 1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado" };
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTH_NAMES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const WHATSAPP_NUMBER = "34641770719";
const DEFAULT_ADMIN_PASSWORD = "Santiagodiez2020*";

const DEFAULT_SERVICES = [
  { id: "corte", name: "Corte de Pelo", price: 7, note: "Barba incluida gratis" },
  { id: "corte-cejas", name: "Corte + Cejas", price: 8, note: "" },
  { id: "barba", name: "Solo Barba", price: 5, note: "" },
];

const DEFAULT_SETTINGS = {
  workingDays: {
    2: { enabled: true, start: "10:30", duration: 40, max: 6 },
    4: { enabled: true, start: "16:00", duration: 40, max: 6 },
    6: { enabled: true, start: "10:30", duration: 40, max: 6 },
    0: { enabled: false, start: "10:30", duration: 40, max: 6 },
  },
  blockedDates: [],
  blockedHours: {},
  adminPassword: DEFAULT_ADMIN_PASSWORD,
};

/* ---------------------------------------------------------
   HELPERS
--------------------------------------------------------- */
const toISO = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const fmtDateLong = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAY_NAMES[date.getDay()]} ${d} de ${MONTH_NAMES[m - 1]}`;
};

const weekdayOf = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
};

// Auto-generates appointment slots from a start time, duration (minutes) and max count.
function generateSlots(start, duration, max) {
  if (!start || !duration || !max) return [];
  const [h, m] = start.split(":").map(Number);
  const slots = [];
  let totalMinutes = h * 60 + m;
  for (let i = 0; i < max; i++) {
    const hh = Math.floor(totalMinutes / 60) % 24;
    const mm = totalMinutes % 60;
    slots.push(`${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`);
    totalMinutes += duration;
  }
  return slots;
}

function getUpcomingValidDates(count = 9, workingDays) {
  const dates = [];
  let cursor = new Date();
  let guard = 0;
  while (dates.length < count && guard < 180) {
    guard++;
    const cfg = workingDays ? workingDays[cursor.getDay()] : null;
    if (cfg && cfg.enabled) {
      dates.push(toISO(cursor));
    }
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
  }
  return dates;
}

// --- WhatsApp notification helpers ---
function buildBookingMessage(a) {
  return `Nueva reserva en S10 Cutss:\n${a.name} (${a.phone})\n${a.serviceName} — ${a.price}€\n${fmtDateLong(a.date)} a las ${a.time}`;
}
function buildCancelMessage(a) {
  return `Cita cancelada en S10 Cutss:\n${a.name} (${a.phone})\n${a.serviceName}\n${fmtDateLong(a.date)} a las ${a.time}`;
}
function whatsappNotifyUrl(message) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

// Estas dos funciones son el único punto de conexión con el almacenamiento.
// Antes usaban window.storage (propio de Claude); ahora usan la tabla
// "app_storage" de Supabase, con la misma firma exacta (key, value),
// así que el resto de la aplicación funciona sin ningún cambio.
async function loadJSON(key, fallback) {
  try {
    const { data, error } = await supabase
      .from("app_storage")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (error || !data) return fallback;
    return data.value ?? fallback;
  } catch (e) {
    return fallback;
  }
}
async function saveJSON(key, value) {
  try {
    const { error } = await supabase
      .from("app_storage")
      .upsert({ key, value }, { onConflict: "key" });
    if (error) {
      console.error("Supabase error:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("storage error", e);
    return false;
  }
}

/* ---------------------------------------------------------
   SCROLL REVEAL ANIMATION
--------------------------------------------------------- */
function Reveal({ children }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(28px)",
        transition: "opacity 0.9s ease, transform 0.9s ease",
      }}
    >
      {children}
    </div>
  );
}

/* ---------------------------------------------------------
   ROOT APP
--------------------------------------------------------- */
export default function App() {
  const [view, setView] = useState("site"); // site | admin
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState(DEFAULT_SERVICES);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [appointments, setAppointments] = useState([]);

  const refreshAll = useCallback(async () => {
    const [s, st, ap] = await Promise.all([
      loadJSON("services", DEFAULT_SERVICES),
      loadJSON("settings", DEFAULT_SETTINGS),
      loadJSON("appointments", []),
    ]);
    setServices(s);
    setSettings({ ...DEFAULT_SETTINGS, ...st });
    setAppointments(ap);
  }, []);

  useEffect(() => {
    (async () => {
      // seed defaults if empty
      const s = await loadJSON("services", null);
      if (!s) await saveJSON("services", DEFAULT_SERVICES);
      const st = await loadJSON("settings", null);
      if (!st) await saveJSON("settings", DEFAULT_SETTINGS);
      const ap = await loadJSON("appointments", null);
      if (!ap) await saveJSON("appointments", []);
      await refreshAll();
      setLoading(false);
    })();
  }, [refreshAll]);

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <Scissors className="mx-auto mb-3 animate-pulse" color={GOLD} size={36} />
          <p className="text-gray-300 text-sm tracking-widest uppercase">Cargando S10 Cutss…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white font-sans" style={{ backgroundColor: "#000000", color: "#ffffff", colorScheme: "dark" }}>
      <style>{`input, select, textarea { color-scheme: dark; } html { scroll-behavior: smooth; }`}</style>
      {view === "site" ? (
        <SiteView
          services={services}
          settings={settings}
          appointments={appointments}
          refreshAll={refreshAll}
          goAdmin={() => setView("admin")}
        />
      ) : (
        <AdminView
          services={services}
          settings={settings}
          appointments={appointments}
          refreshAll={refreshAll}
          setServices={setServices}
          setSettings={setSettings}
          setAppointments={setAppointments}
          goSite={() => setView("site")}
        />
      )}
      <WhatsAppFloat />
    </div>
  );
}

/* ---------------------------------------------------------
   FLOATING WHATSAPP
--------------------------------------------------------- */
function WhatsAppFloat() {
  return (
    <a
      href={`https://wa.me/${WHATSAPP_NUMBER}`}
      target="_blank"
      rel="noreferrer"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2 bg-green-500 text-black font-semibold px-4 py-3 rounded-full shadow-lg shadow-xl hover:scale-105 transition-transform"
    >
      <MessageCircle size={20} />
      <span className="hidden sm:inline text-sm">WhatsApp</span>
    </a>
  );
}

/* ===========================================================
   PUBLIC SITE
=========================================================== */
function SiteView({ services, settings, appointments, refreshAll, goAdmin }) {
  const [step, setStep] = useState(0); // 0 = landing, 1-5 booking flow
  const [selService, setSelService] = useState(null);
  const [selDate, setSelDate] = useState(null);
  const [selTime, setSelTime] = useState(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmed, setConfirmed] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showCancel, setShowCancel] = useState(false);

  const startBooking = () => {
    setStep(1);
    setTimeout(() => document.getElementById("booking")?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const reset = () => {
    setStep(0); setSelService(null); setSelDate(null); setSelTime(null);
    setName(""); setPhone(""); setConfirmed(null); setError("");
  };

  const confirmBooking = async () => {
    setError("");
    setSaving(true);
    const dayCfg = settings.workingDays[weekdayOf(selDate)] || { max: 6 };
    // race-condition mitigation: re-read latest before writing
    const latest = await loadJSON("appointments", []);
    const dayCount = latest.filter(a => a.date === selDate && a.status !== "cancelled").length;
    const taken = latest.some(a => a.date === selDate && a.time === selTime && a.status !== "cancelled");
    if (taken || dayCount >= dayCfg.max) {
      setError("Ese horario ya no está disponible. Elige otro.");
      setSaving(false);
      await refreshAll();
      setStep(3);
      return;
    }
    const newAppt = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: selDate,
      time: selTime,
      serviceId: selService.id,
      serviceName: selService.name,
      price: selService.price,
      name: name.trim(),
      phone: phone.trim(),
      status: "booked",
      createdAt: new Date().toISOString(),
    };
    const updated = [...latest, newAppt];
    const ok = await saveJSON("appointments", updated);
    setSaving(false);
    if (!ok) {
      setError("No se pudo guardar la reserva. Inténtalo de nuevo.");
      return;
    }
    await refreshAll();
    setConfirmed(newAppt);
    setStep(5);
    // Best-effort automatic notification to the barbershop's WhatsApp.
    // Browsers may block this popup since it happens after an async save;
    // a manual "Avisar por WhatsApp" button is always shown as a guaranteed fallback.
    try {
      window.open(whatsappNotifyUrl(buildBookingMessage(newAppt)), "_blank");
    } catch (e) { /* ignore popup block */ }
  };

  if (showCancel) {
    return (
      <div>
        <Nav goAdmin={goAdmin} onBook={startBooking} onCancel={() => setShowCancel(true)} />
        <CancelSection appointments={appointments} refreshAll={refreshAll} onBack={() => setShowCancel(false)} />
        <footer className="text-center py-8 text-gray-500 text-xs">
          © {new Date().getFullYear()} S10 Cutss · Reservas online
        </footer>
      </div>
    );
  }

  return (
    <div>
      <Nav goAdmin={goAdmin} onBook={startBooking} onCancel={() => setShowCancel(true)} />
      <Hero onBook={startBooking} />
      <Reveal><ServicesSection services={services} /></Reveal>
      <Reveal><CraftBanner /></Reveal>
      <Reveal><PromoSection /></Reveal>
      <div id="booking" className="relative overflow-hidden" style={{ minHeight: 280 }}>
        <div className="absolute inset-0" style={{
          backgroundImage: "url('https://images.unsplash.com/photo-1536520002442-39764a41e987?auto=format&fit=crop&w=1600&q=80')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }} />
        <div className="absolute inset-0" style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.55) 50%, rgba(0,0,0,0.68) 100%)"
        }} />
        <div className="relative">
          {step === 0 && (
            <div className="max-w-2xl mx-auto px-5 py-16 text-center">
              <p className="uppercase tracking-widest text-xs mb-3" style={{ color: GOLD }}>Reserva tu cita</p>
              <button onClick={startBooking} className="inline-flex items-center gap-2 text-black font-bold px-7 py-4 rounded-full text-sm uppercase tracking-wider hover:scale-105 transition-transform" style={{ backgroundColor: GOLD }}>
                Empezar reserva <ChevronRight size={16} />
              </button>
            </div>
          )}
          {step > 0 && (
            <BookingFlow
              step={step} setStep={setStep}
              services={services} settings={settings} appointments={appointments}
              selService={selService} setSelService={setSelService}
              selDate={selDate} setSelDate={setSelDate}
              selTime={selTime} setSelTime={setSelTime}
              name={name} setName={setName}
              phone={phone} setPhone={setPhone}
              confirmed={confirmed} error={error} saving={saving}
              confirmBooking={confirmBooking} reset={reset}
            />
          )}
        </div>
      </div>
      <Reveal><ContactSection /></Reveal>
      <footer className="text-center py-8 text-gray-500 text-xs">
        © {new Date().getFullYear()} S10 Cutss · Reservas online
      </footer>
    </div>
  );
}

function Nav({ goAdmin, onBook, onCancel }) {
  return (
    <nav className="sticky top-0 z-40 backdrop-blur bg-black bg-opacity-80 border-b border-gray-800">
      <div className="max-w-5xl mx-auto flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2">
          <Scissors size={20} color={GOLD} />
          <span className="font-bold tracking-widest text-xs uppercase">Tu corte, reservado en menos de un minuto.</span>
        </div>
        <div className="flex items-center gap-4">
          <button onClick={onCancel} className="text-xs text-gray-400 hover:text-white underline">
            Ver / Cancelar cita
          </button>
          <button onClick={onBook} className="text-xs uppercase tracking-wider px-4 py-2 rounded-full font-semibold text-black" style={{ backgroundColor: GOLD }}>
            Reservar
          </button>
          <button onClick={goAdmin} className="text-gray-400 hover:text-gray-200 transition-colors" title="Admin">
            <Lock size={16} />
          </button>
        </div>
      </div>
    </nav>
  );
}

function Hero({ onBook }) {
  return (
    <header className="relative overflow-hidden border-b border-gray-800">
      <div className="absolute inset-0" style={{
        backgroundImage: "url('https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1600&q=80')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }} />
      <div className="absolute inset-0" style={{
        background: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.65) 100%)"
      }} />
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: "repeating-linear-gradient(45deg, white 0, white 1px, transparent 1px, transparent 14px)"
      }} />
      <div className="max-w-5xl mx-auto px-5 py-24 md:py-32 relative" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.6)" }}>
        <p className="uppercase tracking-widest text-xs mb-4" style={{ color: GOLD }}>Barbería · Reservas online</p>
        <h1 className="text-4xl md:text-6xl font-black leading-tight mb-6 max-w-2xl">
          Bienvenido a <span style={{ color: GOLD }}>S10 Cutss</span>
        </h1>
        <p className="text-gray-300 max-w-md mb-8 text-sm md:text-base">
          Elige servicio, día y hora. Sin llamadas, sin esperas, sin cuentas que crear.
        </p>
        <button onClick={onBook} className="inline-flex items-center gap-2 text-black font-bold px-7 py-4 rounded-full text-sm uppercase tracking-wider hover:scale-105 transition-transform" style={{ backgroundColor: GOLD }}>
          Reservar cita <ChevronRight size={16} />
        </button>
      </div>
    </header>
  );
}

function CraftBanner() {
  return (
    <section className="relative overflow-hidden border-b border-gray-800" style={{ minHeight: 320 }}>
      <div className="absolute inset-0" style={{
        backgroundImage: "url('https://images.unsplash.com/photo-1770253980732-dfed1cfdfa43?auto=format&fit=crop&w=1600&q=80')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }} />
      <div className="absolute inset-0" style={{
        background: "linear-gradient(180deg, rgba(0,0,0,0.50) 0%, rgba(0,0,0,0.60) 100%)"
      }} />
      <div className="relative max-w-3xl mx-auto px-5 py-24 text-center" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.6)" }}>
        <p className="uppercase tracking-widest text-xs mb-4" style={{ color: GOLD }}>Nuestro oficio</p>
        <h2 className="text-2xl md:text-4xl font-bold leading-tight">
          Precisión, estilo y atención al detalle en cada corte.
        </h2>
      </div>
    </section>
  );
}

function ServicesSection({ services }) {
  return (
    <section className="max-w-5xl mx-auto px-5 py-16 border-b border-gray-800">
      <p className="uppercase tracking-widest text-xs mb-2" style={{ color: GOLD }}>Servicios</p>
      <h2 className="text-2xl md:text-3xl font-bold mb-8">Lo que ofrecemos</h2>
      <div className="grid md:grid-cols-3 gap-4">
        {services.map((s) => (
          <div key={s.id} className="border border-gray-800 rounded-2xl p-6 bg-gray-900 hover:border-gray-600 hover:scale-105 transition-transform">
            <div className="flex items-center justify-between mb-3">
              <Scissors size={18} color={GOLD} />
              <span className="text-xl font-bold">{s.price}€</span>
            </div>
            <h3 className="font-semibold mb-1">{s.name}</h3>
            {s.note && <p className="text-xs text-gray-400">{s.note}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function PromoSection() {
  return (
    <section className="max-w-5xl mx-auto px-5 py-16 border-b border-gray-800">
      <p className="uppercase tracking-widest text-xs mb-2" style={{ color: GOLD }}>Promociones</p>
      <div className="grid md:grid-cols-2 gap-4 mt-6">
        <div className="border rounded-2xl p-6" style={{ borderColor: `${GOLD}55`, backgroundColor: `${GOLD}0d` }}>
          <p className="font-semibold mb-1">Trae un cliente nuevo</p>
          <p className="text-sm text-gray-300">Recibe un descuento en tu próximo corte. Válido cada vez que traigas a alguien nuevo.</p>
        </div>
        <div className="border border-gray-800 rounded-2xl p-6 bg-gray-900">
          <p className="font-semibold mb-1">Antes de tu cita</p>
          <p className="text-sm text-gray-300">Para el mejor resultado, trae una foto del corte que quieres.</p>
        </div>
      </div>
    </section>
  );
}

function ContactSection() {
  return (
    <section className="max-w-5xl mx-auto px-5 py-16">
      <p className="uppercase tracking-widest text-xs mb-2" style={{ color: GOLD }}>Contacto</p>
      <h2 className="text-2xl font-bold mb-4">¿Dudas? Escríbenos por WhatsApp</h2>
      <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm px-5 py-3 rounded-full border border-gray-700 hover:border-gray-500 transition-colors">
        <MessageCircle size={16} color="#25D366" /> Abrir WhatsApp
      </a>
    </section>
  );
}

/* ---------------------------------------------------------
   BOOKING FLOW (steps 1-5)
--------------------------------------------------------- */
function BookingFlow(props) {
  const {
    step, setStep, services, settings, appointments,
    selService, setSelService, selDate, setSelDate, selTime, setSelTime,
    name, setName, phone, setPhone, confirmed, error, saving, confirmBooking, reset,
  } = props;

  const dates = useMemo(() => getUpcomingValidDates(9, settings.workingDays), [settings.workingDays]);

  const enabledDayNames = WORKING_DAYS_ORDER.filter(d => settings.workingDays[d]?.enabled).map(d => WEEKDAY_LABELS[d]);

  const dayInfo = useCallback((iso) => {
    const cfg = settings.workingDays[weekdayOf(iso)];
    if (!cfg || !cfg.enabled) return { blocked: true, full: true, availableSlots: [] };
    const blocked = settings.blockedDates.includes(iso);
    const bookedForDay = appointments.filter(a => a.date === iso && a.status !== "cancelled");
    const bookedTimes = new Set(bookedForDay.map(a => a.time));
    const blockedTimes = new Set(settings.blockedHours[iso] || []);
    const allSlots = generateSlots(cfg.start, cfg.duration, cfg.max);
    const availableSlots = allSlots.filter(t => !bookedTimes.has(t) && !blockedTimes.has(t));
    const full = blocked || bookedForDay.length >= cfg.max || availableSlots.length === 0;
    return { blocked, full, availableSlots };
  }, [appointments, settings]);

  return (
    <section className="max-w-2xl mx-auto px-5 py-16 border-t border-gray-800">
      {step < 5 && (
        <div className="flex items-center gap-2 mb-8 text-xs text-gray-400">
          {["Servicio", "Día", "Hora", "Tus datos"].map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center border ${step === i + 1 ? "border-transparent text-black" : "border-gray-700"}`} style={step === i + 1 ? { backgroundColor: GOLD } : {}}>
                {i + 1}
              </span>
              <span className={step === i + 1 ? "text-white" : ""}>{label}</span>
              {i < 3 && <ChevronRight size={12} />}
            </div>
          ))}
        </div>
      )}

      {step === 1 && (
        <div>
          <h3 className="text-xl font-bold mb-5">Elige tu servicio</h3>
          <div className="space-y-3">
            {services.map((s) => (
              <button key={s.id} onClick={() => { setSelService(s); setStep(2); }} className="w-full flex items-center justify-between border border-gray-800 hover:border-gray-600 rounded-xl px-5 py-4 text-left transition-colors">
                <div>
                  <p className="font-semibold">{s.name}</p>
                  {s.note && <p className="text-xs text-gray-400">{s.note}</p>}
                </div>
                <span className="font-bold" style={{ color: GOLD }}>{s.price}€</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <BackBtn onClick={() => setStep(1)} />
          <h3 className="text-xl font-bold mb-1 mt-3">Elige el día</h3>
          <p className="text-xs text-gray-400 mb-5">Solo abrimos {enabledDayNames.join(", ") || "próximamente"}</p>
          <div className="grid grid-cols-3 gap-3">
            {dates.map((iso) => {
              const { blocked, full } = dayInfo(iso);
              const disabled = blocked || full;
              return (
                <button key={iso} disabled={disabled} onClick={() => { setSelDate(iso); setStep(3); }}
                  className={`rounded-xl border px-3 py-4 text-center text-sm transition-colors ${disabled ? "border-gray-900 text-gray-600 cursor-not-allowed" : "border-gray-800 hover:border-gray-600"}`}>
                  <p className="capitalize">{fmtDateLong(iso)}</p>
                  {disabled && <p className="text-xs mt-1 uppercase tracking-wide">Completo</p>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 3 && (
        <div>
          <BackBtn onClick={() => setStep(2)} />
          <h3 className="text-xl font-bold mb-1 mt-3 capitalize">{fmtDateLong(selDate)}</h3>
          <p className="text-xs text-gray-400 mb-5">Elige una hora disponible</p>
          {error && <ErrorBox text={error} />}
          <div className="grid grid-cols-3 gap-3">
            {dayInfo(selDate).availableSlots.map((t) => (
              <button key={t} onClick={() => { setSelTime(t); setStep(4); }} className="rounded-xl border border-gray-800 hover:border-gray-600 px-3 py-4 text-center text-sm transition-colors">
                {t}
              </button>
            ))}
          </div>
          {dayInfo(selDate).availableSlots.length === 0 && (
            <p className="text-gray-400 text-sm mt-4">Completo. <button className="underline" onClick={() => setStep(2)}>Elige otro día</button>.</p>
          )}
        </div>
      )}

      {step === 4 && (
        <div>
          <BackBtn onClick={() => setStep(3)} />
          <h3 className="text-xl font-bold mb-5 mt-3">Tus datos</h3>
          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Nombre</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Teléfono</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="600 000 000" className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
            </div>
          </div>
          <div className="border border-gray-800 rounded-xl p-4 mt-5 text-sm text-gray-300 space-y-1">
            <p><strong className="text-white">{selService?.name}</strong> · {selService?.price}€</p>
            <p className="capitalize">{fmtDateLong(selDate)} a las {selTime}</p>
          </div>
          {error && <ErrorBox text={error} />}
          <button
            disabled={!name.trim() || !phone.trim() || saving}
            onClick={confirmBooking}
            className="w-full mt-5 text-black font-bold py-4 rounded-full text-sm uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ backgroundColor: GOLD }}>
            {saving ? "Confirmando…" : "Confirmar reserva"}
          </button>
        </div>
      )}

      {step === 5 && confirmed && (
        <div className="text-center">
          <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: GOLD }}>
            <Check color="black" size={26} />
          </div>
          <h3 className="text-xl font-bold mb-1">Cita confirmada</h3>
          <p className="text-gray-400 text-sm mb-6">Te esperamos en la barbería</p>
          <div className="border border-gray-800 rounded-xl p-5 text-sm text-left inline-block space-y-2">
            <p className="flex items-center gap-2"><Calendar size={14} color={GOLD} /> <span className="capitalize">{fmtDateLong(confirmed.date)}</span></p>
            <p className="flex items-center gap-2"><Clock size={14} color={GOLD} /> {confirmed.time}</p>
            <p className="flex items-center gap-2"><Scissors size={14} color={GOLD} /> {confirmed.serviceName} — {confirmed.price}€</p>
            <p className="flex items-center gap-2"><User size={14} color={GOLD} /> {confirmed.name}</p>
          </div>
          <div className="mt-5">
            <a
              href={whatsappNotifyUrl(buildBookingMessage(confirmed))}
              target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-2 text-black font-bold px-6 py-3 rounded-full text-sm bg-green-500"
            >
              <MessageCircle size={16} /> Avisar por WhatsApp
            </a>
          </div>
          <div className="border border-gray-800 rounded-xl p-4 mt-6 text-xs text-gray-400 max-w-sm mx-auto">
            ¿Necesitas cancelar? Pulsa <strong className="text-white">"Ver / Cancelar cita"</strong> arriba, introduce tu teléfono ({confirmed.phone}) y elige la cita que quieras anular. Se avisará automáticamente y tu hora quedará libre al instante.
          </div>
          <div>
            <button onClick={reset} className="mt-6 text-xs uppercase tracking-wider text-gray-400 hover:text-white underline">
              Hacer otra reserva
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function CancelSection({ appointments, refreshAll, onBack }) {
  const [phone, setPhone] = useState("");
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState(null);
  const [cancelledAppt, setCancelledAppt] = useState(null);
  const [saving, setSaving] = useState(false);

  const todayISO = toISO(new Date());
  const normalize = (p) => (p || "").replace(/\s|-/g, "");
  const myAppts = appointments
    .filter(a => normalize(a.phone) === normalize(phone) && a.status === "booked" && a.date >= todayISO)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const doCancel = async () => {
    setSaving(true);
    const latest = await loadJSON("appointments", []);
    const updated = latest.map(a => a.id === selected.id ? { ...a, status: "cancelled" } : a);
    await saveJSON("appointments", updated);
    await refreshAll();
    setSaving(false);
    setCancelledAppt(selected);
    try {
      window.open(whatsappNotifyUrl(buildCancelMessage(selected)), "_blank");
    } catch (e) { /* ignore popup block */ }
  };

  return (
    <section className="max-w-2xl mx-auto px-5 py-16">
      <BackBtn onClick={onBack} />
      {!cancelledAppt ? (
        <>
          <h3 className="text-xl font-bold mb-1 mt-3">Ver / Cancelar cita</h3>
          <p className="text-xs text-gray-400 mb-5">Introduce el teléfono con el que reservaste para ver tus citas próximas</p>
          <div className="flex gap-2 mb-5">
            <input
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setSearched(false); setSelected(null); }}
              placeholder="600 000 000"
              className="flex-1 bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500"
            />
            <button onClick={() => setSearched(true)} className="text-black font-semibold text-sm px-5 rounded-lg" style={{ backgroundColor: GOLD }}>
              Buscar
            </button>
          </div>
          {searched && myAppts.length === 0 && (
            <p className="text-gray-400 text-sm">No encontramos citas próximas con ese teléfono.</p>
          )}
          {searched && myAppts.length > 0 && (
            <div className="space-y-2">
              {myAppts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className={`w-full text-left border rounded-xl px-4 py-3 text-sm transition-colors ${selected?.id === a.id ? "border-red-500 border-opacity-50 bg-red-500 bg-opacity-10" : "border-gray-800 hover:border-gray-600"}`}
                >
                  <p className="font-semibold capitalize">{fmtDateLong(a.date)} · {a.time}</p>
                  <p className="text-gray-400 text-xs">{a.serviceName} — {a.name}</p>
                </button>
              ))}
            </div>
          )}
          {selected && (
            <button
              disabled={saving}
              onClick={doCancel}
              className="w-full mt-5 text-white font-bold py-4 rounded-full text-sm uppercase tracking-wider disabled:opacity-40 bg-red-500 bg-opacity-90"
            >
              {saving ? "Cancelando…" : "Confirmar cancelación"}
            </button>
          )}
        </>
      ) : (
        <div className="text-center">
          <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 bg-red-500 bg-opacity-90">
            <X color="white" size={26} />
          </div>
          <h3 className="text-xl font-bold mb-1">Cita cancelada</h3>
          <p className="text-gray-400 text-sm mb-6">Ese horario ya está libre para otro cliente</p>
          <a
            href={whatsappNotifyUrl(buildCancelMessage(cancelledAppt))}
            target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-2 text-black font-bold px-6 py-3 rounded-full text-sm bg-green-500"
          >
            <MessageCircle size={16} /> Avisar por WhatsApp
          </a>
        </div>
      )}
    </section>
  );
}

function BackBtn({ onClick }) {
  return (
    <button onClick={onClick} className="text-gray-400 hover:text-white text-xs flex items-center gap-1">
      <ArrowLeft size={12} /> Atrás
    </button>
  );
}

function ErrorBox({ text }) {
  return (
    <div className="flex items-center gap-2 text-red-400 bg-red-500 bg-opacity-10 border border-red-500 border-opacity-20 rounded-lg px-4 py-3 text-sm mb-4">
      <AlertCircle size={14} /> {text}
    </div>
  );
}

/* ===========================================================
   ADMIN
=========================================================== */
function AdminView({ services, settings, appointments, refreshAll, setServices, setSettings, setAppointments, goSite }) {
  const [authed, setAuthed] = useState(false);
  const [pw, setPw] = useState("");
  const [pwError, setPwError] = useState("");
  const [tab, setTab] = useState("dashboard");

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center px-5">
        <div className="max-w-sm w-full">
          <button onClick={goSite} className="text-gray-400 hover:text-white text-xs flex items-center gap-1 mb-6">
            <ArrowLeft size={12} /> Volver a la web
          </button>
          <div className="text-center mb-6">
            <Lock className="mx-auto mb-3" color={GOLD} size={28} />
            <h1 className="font-bold text-lg">Acceso administrador</h1>
          </div>
          <input
            type="password" value={pw} onChange={(e) => setPw(e.target.value)}
            placeholder="Contraseña"
            className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm outline-none focus:border-gray-400 mb-3 text-white placeholder-gray-500"
            onKeyDown={(e) => e.key === "Enter" && (pw === DEFAULT_ADMIN_PASSWORD ? setAuthed(true) : setPwError("Contraseña incorrecta"))}
          />
          {pwError && <p className="text-red-400 text-xs mb-3">{pwError}</p>}
          <button
            onClick={() => (pw === DEFAULT_ADMIN_PASSWORD ? setAuthed(true) : setPwError("Contraseña incorrecta"))}
            className="w-full text-black font-bold py-3 rounded-full text-sm uppercase tracking-wider" style={{ backgroundColor: GOLD }}>
            Entrar
          </button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: "dashboard", label: "Resumen", icon: LayoutDashboard },
    { id: "calendar", label: "Calendario", icon: Calendar },
    { id: "appointments", label: "Citas", icon: Clock },
    { id: "customers", label: "Clientes", icon: Users },
    { id: "services", label: "Servicios", icon: Scissors },
    { id: "settings", label: "Ajustes", icon: SettingsIcon },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <aside className="md:w-56 border-b md:border-b-0 md:border-r border-gray-800 p-4 flex md:flex-col gap-1 overflow-x-auto">
        <div className="hidden md:flex items-center gap-2 mb-6 px-2">
          <Scissors size={18} color={GOLD} />
          <span className="font-bold text-sm">S10 Admin</span>
        </div>
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm whitespace-nowrap ${tab === t.id ? "bg-gray-800 text-white" : "text-gray-400 hover:text-gray-200"}`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
        <button onClick={goSite} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-400 hover:text-gray-300 mt-auto">
          <ArrowLeft size={15} /> Ver web
        </button>
      </aside>
      <main className="flex-1 p-5 md:p-8 max-w-5xl">
        {tab === "dashboard" && <DashboardTab appointments={appointments} />}
        {tab === "calendar" && <CalendarTab appointments={appointments} settings={settings} />}
        {tab === "appointments" && <AppointmentsTab appointments={appointments} setAppointments={setAppointments} services={services} refreshAll={refreshAll} />}
        {tab === "customers" && <CustomersTab appointments={appointments} />}
        {tab === "services" && <ServicesTab services={services} setServices={setServices} />}
        {tab === "settings" && <SettingsTab settings={settings} setSettings={setSettings} />}
      </main>
    </div>
  );
}

function DashboardTab({ appointments }) {
  const todayISO = toISO(new Date());
  const today = appointments.filter(a => a.date === todayISO && a.status !== "cancelled");
  const upcoming = appointments.filter(a => a.date >= todayISO && a.status === "booked").length;
  const completed = appointments.filter(a => a.status === "completed").length;
  const noshow = appointments.filter(a => a.status === "no-show").length;
  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Resumen</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <Stat label="Citas hoy" value={today.length} />
        <Stat label="Próximas" value={upcoming} />
        <Stat label="Completadas" value={completed} />
        <Stat label="No presentado" value={noshow} />
      </div>
      <h2 className="font-semibold mb-3">Hoy</h2>
      {today.length === 0 && <p className="text-gray-400 text-sm">No hay citas hoy.</p>}
      <div className="space-y-2">
        {today.sort((a, b) => a.time.localeCompare(b.time)).map(a => (
          <div key={a.id} className="flex items-center justify-between border border-gray-800 rounded-lg px-4 py-3 text-sm">
            <span>{a.time} — {a.name}</span>
            <span className="text-gray-400">{a.serviceName}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="border border-gray-800 rounded-xl p-4">
      <p className="text-2xl font-bold" style={{ color: GOLD }}>{value}</p>
      <p className="text-xs text-gray-400 mt-1">{label}</p>
    </div>
  );
}

function CalendarTab({ appointments, settings }) {
  const dates = useMemo(() => getUpcomingValidDates(6, settings.workingDays), [settings.workingDays]);
  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Calendario semanal</h1>
      <div className="grid md:grid-cols-2 gap-4">
        {dates.map(iso => {
          const dayAppts = appointments.filter(a => a.date === iso && a.status !== "cancelled").sort((a, b) => a.time.localeCompare(b.time));
          const blocked = settings.blockedDates.includes(iso);
          return (
            <div key={iso} className="border border-gray-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold capitalize text-sm">{fmtDateLong(iso)}</p>
                {blocked && <span className="text-xs uppercase text-red-400 flex items-center gap-1"><Ban size={10} /> Bloqueado</span>}
              </div>
              {dayAppts.length === 0 ? (
                <p className="text-gray-500 text-xs">Sin citas</p>
              ) : (
                <div className="space-y-1">
                  {dayAppts.map(a => (
                    <div key={a.id} className="flex justify-between text-xs text-gray-300">
                      <span>{a.time}</span><span>{a.name}</span><span>{a.serviceName}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-gray-500 mt-2">{dayAppts.length}/{settings.workingDays[weekdayOf(iso)]?.max ?? "—"} ocupadas</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AppointmentsTab({ appointments, setAppointments, services, refreshAll }) {
  const [editing, setEditing] = useState(null); // appointment being edited/moved
  const [showNew, setShowNew] = useState(false);

  const persist = async (updated) => {
    setAppointments(updated);
    await saveJSON("appointments", updated);
    await refreshAll();
  };

  const updateStatus = (id, status) => {
    persist(appointments.map(a => a.id === id ? { ...a, status } : a));
  };
  const removeAppt = (id) => {
    persist(appointments.filter(a => a.id !== id));
  };

  const sorted = [...appointments].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Citas</h1>
        <button onClick={() => setShowNew(true)} className="flex items-center gap-1 text-black font-semibold text-xs px-3 py-2 rounded-full" style={{ backgroundColor: GOLD }}>
          <Plus size={14} /> Nueva cita
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-400 text-xs uppercase border-b border-gray-800">
              <th className="py-2 pr-4">Fecha</th><th className="py-2 pr-4">Hora</th><th className="py-2 pr-4">Cliente</th>
              <th className="py-2 pr-4">Teléfono</th><th className="py-2 pr-4">Servicio</th><th className="py-2 pr-4">Estado</th><th className="py-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(a => (
              <tr key={a.id} className="border-b border-gray-900">
                <td className="py-2 pr-4 capitalize">{a.date}</td>
                <td className="py-2 pr-4">{a.time}</td>
                <td className="py-2 pr-4">{a.name}</td>
                <td className="py-2 pr-4">{a.phone}</td>
                <td className="py-2 pr-4">{a.serviceName}</td>
                <td className="py-2 pr-4">
                  <StatusBadge status={a.status} />
                </td>
                <td className="py-2 flex gap-2">
                  <IconBtn onClick={() => setEditing(a)} title="Editar / mover"><Pencil size={13} /></IconBtn>
                  <IconBtn onClick={() => updateStatus(a.id, "completed")} title="Completada"><Check size={13} /></IconBtn>
                  <IconBtn onClick={() => updateStatus(a.id, "no-show")} title="No presentado"><X size={13} /></IconBtn>
                  <IconBtn onClick={() => removeAppt(a.id)} title="Eliminar"><Trash2 size={13} /></IconBtn>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && <p className="text-gray-400 text-sm py-6">No hay citas todavía.</p>}
      </div>

      {(editing || showNew) && (
        <ApptModal
          services={services}
          appt={editing}
          onClose={() => { setEditing(null); setShowNew(false); }}
          onSave={async (data) => {
            if (editing) {
              await persist(appointments.map(a => a.id === editing.id ? { ...a, ...data } : a));
            } else {
              const newAppt = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, status: "booked", createdAt: new Date().toISOString(), ...data };
              await persist([...appointments, newAppt]);
            }
            setEditing(null); setShowNew(false);
          }}
        />
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    booked: ["Reservada", "bg-blue-500 bg-opacity-20 text-blue-300"],
    completed: ["Completada", "bg-green-500 bg-opacity-20 text-green-300"],
    "no-show": ["No presentado", "bg-red-500 bg-opacity-20 text-red-300"],
    cancelled: ["Cancelada", "bg-gray-800 text-gray-400"],
  };
  const [label, cls] = map[status] || map.booked;
  return <span className={`text-xs px-2 py-1 rounded-full uppercase tracking-wide ${cls}`}>{label}</span>;
}

function IconBtn({ children, onClick, title }) {
  return (
    <button onClick={onClick} title={title} className="w-7 h-7 flex items-center justify-center rounded-md border border-gray-800 hover:border-gray-600 text-gray-300 hover:text-white">
      {children}
    </button>
  );
}

function ApptModal({ services, appt, onClose, onSave }) {
  const [date, setDate] = useState(appt?.date || "");
  const [time, setTime] = useState(appt?.time || "");
  const [name, setName] = useState(appt?.name || "");
  const [phone, setPhone] = useState(appt?.phone || "");
  const [serviceId, setServiceId] = useState(appt?.serviceId || services[0]?.id);

  const save = () => {
    const svc = services.find(s => s.id === serviceId);
    onSave({ date, time, name, phone, serviceId: svc.id, serviceName: svc.name, price: svc.price });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 px-5">
      <div className="bg-neutral-900 border border-gray-800 rounded-xl p-6 max-w-sm w-full space-y-3">
        <h3 className="font-bold mb-2">{appt ? "Editar cita" : "Nueva cita"}</h3>
        <Field label="Fecha (AAAA-MM-DD)"><input value={date} onChange={e => setDate(e.target.value)} className="input" placeholder="2026-07-21" /></Field>
        <Field label="Hora"><input value={time} onChange={e => setTime(e.target.value)} className="input" placeholder="11:30" /></Field>
        <Field label="Cliente"><input value={name} onChange={e => setName(e.target.value)} className="input" /></Field>
        <Field label="Teléfono"><input value={phone} onChange={e => setPhone(e.target.value)} className="input" /></Field>
        <Field label="Servicio">
          <select value={serviceId} onChange={e => setServiceId(e.target.value)} className="input">
            {services.map(s => <option key={s.id} value={s.id}>{s.name} — {s.price}€</option>)}
          </select>
        </Field>
        <div className="flex gap-2 pt-2">
          <button onClick={onClose} className="flex-1 py-2 rounded-full text-sm border border-gray-700 text-gray-300">Cancelar</button>
          <button onClick={save} className="flex-1 py-2 rounded-full text-sm font-semibold text-black" style={{ backgroundColor: GOLD }}>Guardar</button>
        </div>
      </div>
      <style>{`.input{width:100%;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:10px 12px;font-size:13px;color:#ffffff;outline:none}.input::placeholder{color:rgba(255,255,255,.35)}.input option{background:#111;color:#fff}`}</style>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="text-xs text-gray-400 mb-1 block">{label}</label>
      {children}
    </div>
  );
}

function CustomersTab({ appointments }) {
  const [q, setQ] = useState("");
  const [openPhone, setOpenPhone] = useState(null);

  const customers = useMemo(() => {
    const map = new Map();
    for (const a of appointments) {
      const key = a.phone || a.name;
      if (!map.has(key)) map.set(key, { name: a.name, phone: a.phone, visits: [] });
      map.get(key).visits.push(a);
    }
    return Array.from(map.values()).map(c => ({
      ...c,
      visitCount: c.visits.filter(v => v.status === "completed").length,
      lastVisit: c.visits.map(v => v.date).sort().slice(-1)[0],
    }));
  }, [appointments]);

  const filtered = customers.filter(c =>
    c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)
  );

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Clientes</h1>
      <div className="relative mb-5 max-w-xs">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o teléfono" className="w-full bg-gray-900 border border-gray-800 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
      </div>
      <div className="space-y-2">
        {filtered.map(c => (
          <div key={c.phone + c.name} className="border border-gray-800 rounded-xl p-4">
            <div className="flex items-center justify-between cursor-pointer" onClick={() => setOpenPhone(openPhone === c.phone ? null : c.phone)}>
              <div>
                <p className="font-semibold text-sm">{c.name}</p>
                <p className="text-xs text-gray-400">{c.phone}</p>
              </div>
              <div className="text-right text-xs text-gray-400">
                <p>{c.visitCount} visitas</p>
                <p>Última: {c.lastVisit || "—"}</p>
              </div>
            </div>
            {openPhone === c.phone && (
              <div className="mt-3 pt-3 border-t border-gray-800 space-y-1">
                {c.visits.sort((a, b) => b.date.localeCompare(a.date)).map(v => (
                  <div key={v.id} className="flex justify-between text-xs text-gray-400">
                    <span>{v.date} {v.time}</span><span>{v.serviceName}</span><StatusBadge status={v.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && <p className="text-gray-400 text-sm">Sin resultados.</p>}
      </div>
    </div>
  );
}

function ServicesTab({ services, setServices }) {
  const persist = async (updated) => {
    setServices(updated);
    await saveJSON("services", updated);
  };
  const update = (id, patch) => persist(services.map(s => s.id === id ? { ...s, ...patch } : s));
  const remove = (id) => persist(services.filter(s => s.id !== id));
  const add = () => persist([...services, { id: `svc-${Date.now()}`, name: "Nuevo servicio", price: 0, note: "" }]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Servicios</h1>
        <button onClick={add} className="flex items-center gap-1 text-black font-semibold text-xs px-3 py-2 rounded-full" style={{ backgroundColor: GOLD }}>
          <Plus size={14} /> Añadir
        </button>
      </div>
      <div className="space-y-3">
        {services.map(s => (
          <div key={s.id} className="border border-gray-800 rounded-xl p-4 grid md:grid-cols-4 gap-3 items-center">
            <input value={s.name} onChange={e => update(s.id, { name: e.target.value })} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
            <div className="flex items-center gap-1">
              <input type="number" value={s.price} onChange={e => update(s.id, { price: Number(e.target.value) })} className="w-20 bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
              <span className="text-gray-400 text-sm">€</span>
            </div>
            <input value={s.note} onChange={e => update(s.id, { note: e.target.value })} placeholder="Nota (opcional)" className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
            <IconBtn onClick={() => remove(s.id)} title="Eliminar"><Trash2 size={14} /></IconBtn>
          </div>
        ))}
      </div>
    </div>
  );
}

function SettingsTab({ settings, setSettings }) {
  const [local, setLocal] = useState(settings);
  const [newDate, setNewDate] = useState("");
  const [saved, setSaved] = useState(false);
  const blockDates = useMemo(() => getUpcomingValidDates(9, local.workingDays), [local.workingDays]);
  const [hourDate, setHourDate] = useState("");

  useEffect(() => setLocal(settings), [settings]);
  useEffect(() => {
    if ((!hourDate || !blockDates.includes(hourDate)) && blockDates[0]) setHourDate(blockDates[0]);
  }, [blockDates, hourDate]);

  const persist = async (updated) => {
    setLocal(updated);
    setSettings(updated);
    await saveJSON("settings", updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const updateDay = (day, patch) => {
    persist({ ...local, workingDays: { ...local.workingDays, [day]: { ...local.workingDays[day], ...patch } } });
  };

  const blockDate = () => {
    if (!newDate) return;
    if (local.blockedDates.includes(newDate)) return;
    persist({ ...local, blockedDates: [...local.blockedDates, newDate].sort() });
    setNewDate("");
  };
  const unblockDate = (d) => persist({ ...local, blockedDates: local.blockedDates.filter(x => x !== d) });

  const toggleHour = (date, time) => {
    const current = local.blockedHours[date] || [];
    const updated = current.includes(time) ? current.filter(t => t !== time) : [...current, time];
    persist({ ...local, blockedHours: { ...local.blockedHours, [date]: updated } });
  };

  const hourDateCfg = hourDate ? local.workingDays[weekdayOf(hourDate)] : null;
  const hourSlots = hourDateCfg && hourDateCfg.enabled ? generateSlots(hourDateCfg.start, hourDateCfg.duration, hourDateCfg.max) : [];
  const blockedForHourDate = local.blockedHours[hourDate] || [];

  const DayCard = ({ day }) => {
    const cfg = local.workingDays[day] || { enabled: false, start: "10:00", duration: 40, max: 6 };
    const preview = cfg.enabled ? generateSlots(cfg.start, cfg.duration, cfg.max) : [];
    return (
      <div className="border border-gray-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="font-semibold text-sm">{WEEKDAY_LABELS[day]}</p>
          <button
            onClick={() => updateDay(day, { enabled: !cfg.enabled })}
            className={`text-xs px-3 py-1 rounded-full uppercase tracking-wide ${cfg.enabled ? "text-black" : "border border-gray-700 text-gray-400"}`}
            style={cfg.enabled ? { backgroundColor: GOLD } : {}}
          >
            {cfg.enabled ? "Activo" : "Desactivado"}
          </button>
        </div>
        {cfg.enabled && (
          <>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Inicio</label>
                <input type="time" value={cfg.start} onChange={(e) => updateDay(day, { start: e.target.value })}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-gray-400 text-white" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Duración (min)</label>
                <input type="number" min="5" step="5" value={cfg.duration} onChange={(e) => updateDay(day, { duration: Number(e.target.value) || 0 })}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-gray-400 text-white" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Máx. citas</label>
                <input type="number" min="1" value={cfg.max} onChange={(e) => updateDay(day, { max: Number(e.target.value) || 0 })}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-gray-400 text-white" />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {preview.map((t) => (
                <span key={t} className="text-xs bg-gray-900 border border-gray-800 rounded-full px-2 py-1 text-gray-300">{t}</span>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Ajustes</h1>
        {saved && <span className="text-xs" style={{ color: GOLD }}>Guardado ✓</span>}
      </div>

      <p className="uppercase tracking-widest text-xs mb-3 text-gray-500">Días de trabajo</p>
      <div className="grid md:grid-cols-2 gap-4 mb-8">
        {WORKING_DAYS_ORDER.map((day) => <DayCard key={day} day={day} />)}
      </div>

      <div className="border border-gray-800 rounded-xl p-4">
        <p className="font-semibold text-sm flex items-center gap-2 mb-3"><CalendarX size={15} color={GOLD} /> Bloquear fechas</p>
        <div className="flex gap-2 mb-3">
          <input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 text-white placeholder-gray-500" />
          <button onClick={blockDate} className="text-black font-semibold text-xs px-3 py-2 rounded-lg" style={{ backgroundColor: GOLD }}>Bloquear</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {local.blockedDates.map(d => (
            <span key={d} className="flex items-center gap-2 text-xs bg-gray-900 border border-gray-800 rounded-full px-3 py-1.5 text-white placeholder-gray-500">
              {d} <button onClick={() => unblockDate(d)}><X size={11} /></button>
            </span>
          ))}
          {local.blockedDates.length === 0 && <p className="text-gray-500 text-xs">Ninguna fecha bloqueada.</p>}
        </div>
      </div>

      <div className="border border-gray-800 rounded-xl p-4 mt-4">
        <p className="font-semibold text-sm flex items-center gap-2 mb-3"><Ban size={15} color={GOLD} /> Bloquear horas sueltas</p>
        <select value={hourDate} onChange={e => setHourDate(e.target.value)} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 text-white mb-3">
          {blockDates.map(d => (
            <option key={d} value={d} className="bg-neutral-900">{fmtDateLong(d)}</option>
          ))}
        </select>
        <div className="grid grid-cols-3 gap-2">
          {hourSlots.map(t => {
            const blocked = blockedForHourDate.includes(t);
            return (
              <button key={t} onClick={() => toggleHour(hourDate, t)}
                className={`rounded-lg px-3 py-2 text-sm border transition-colors ${blocked ? "border-red-500 border-opacity-40 bg-red-500 bg-opacity-10 text-red-300" : "border-gray-800 hover:border-gray-600 text-white"}`}>
                {t} {blocked ? "· Bloqueada" : ""}
              </button>
            );
          })}
          {hourSlots.length === 0 && <p className="text-gray-500 text-xs col-span-3">Ese día no tiene horario activo.</p>}
        </div>
        <p className="text-gray-500 text-xs mt-3">Toca una hora para bloquearla o desbloquearla, sin afectar al resto del día.</p>
      </div>
    </div>
  );
}
