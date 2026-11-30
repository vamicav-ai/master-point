import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  ChevronRight,
  CirclePlay,
  Clock3,
  GraduationCap,
  LayoutDashboard,
  Library,
  LogOut,
  Search,
  Settings,
  Trophy,
  Users,
  WalletCards,
} from "lucide-react";
import { apiRequest } from "./api";
import "./App.css";

type User = { id: string; name: string; email: string; role: "student" | "teacher" | "admin"; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; status: string; students: number; progress: number; accent: string; nextClass: string };

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My batches", icon: Library },
  { label: "Lectures", icon: CirclePlay },
  { label: "Reels", icon: GraduationCap },
  { label: "Tests", icon: Trophy },
  { label: "Payments", icon: WalletCards },
];

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("student@masterpoint.com");
  const [password, setPassword] = useState("Student@123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<{ token: string; user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, deviceId: "web-demo-device" }),
      });
      localStorage.setItem("masterpoint_token", result.token);
      onLogin(result.user);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to sign in");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="brand brand-light"><span className="brand-mark">MP</span><span>Master Point</span></div>
        <div className="login-copy">
          <span className="eyebrow">Learn. Practice. Excel.</span>
          <h1>Make every study hour count.</h1>
          <p>One place for live classes, bite-sized lessons, tests, and personal progress.</p>
        </div>
        <div className="floating-card card-one"><span>Physics</span><strong>Newton's Laws</strong><div className="mini-progress"><i /></div></div>
        <div className="floating-card card-two"><Trophy size={20} /><div><strong>86%</strong><span>Average score</span></div></div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <div className="mobile-brand brand"><span className="brand-mark">MP</span><span>Master Point</span></div>
          <h2>Welcome back</h2>
          <p className="muted">Sign in to continue your learning journey</p>
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary-button" type="submit" disabled={loading}>{loading ? "Signing in..." : "Sign in"}<ChevronRight size={18} /></button>
          <div className="demo-buttons">
            <button type="button" onClick={() => { setEmail("student@masterpoint.com"); setPassword("Student@123"); }}>Student demo</button>
            <button type="button" onClick={() => { setEmail("teacher@masterpoint.com"); setPassword("Teacher@123"); }}>Teacher demo</button>
            <button type="button" onClick={() => { setEmail("admin@masterpoint.com"); setPassword("Admin@123"); }}>Admin demo</button>
          </div>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem("masterpoint_user");
    return saved ? JSON.parse(saved) as User : null;
  });
  const [activeNav, setActiveNav] = useState("Overview");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loaded, setLoaded] = useState(false);

  async function login(nextUser: User) {
    localStorage.setItem("masterpoint_user", JSON.stringify(nextUser));
    setUser(nextUser);
  }

  async function loadBatches() {
    if (loaded) return;
    try {
      const result = await apiRequest<{ data: Batch[] }>("/api/batches");
      setBatches(result.data);
    } catch {
      setBatches([
        { id: "batch-10-science", name: "Class 10 Science", description: "Complete science preparation", fee: 999, type: "paid", status: "active", students: 284, progress: 68, accent: "violet", nextClass: "Today, 5:30 PM" },
        { id: "batch-10-maths", name: "Class 10 Mathematics", description: "Concept-first maths", fee: 0, type: "free", status: "active", students: 412, progress: 54, accent: "cyan", nextClass: "Tomorrow, 4:00 PM" },
        { id: "batch-jee", name: "JEE 2027 Foundation", description: "Physics, chemistry and maths", fee: 4999, type: "paid", status: "active", students: 156, progress: 32, accent: "orange", nextClass: "Friday, 6:00 PM" },
      ]);
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    if (user) void loadBatches();
  }, [user]);

  if (!user) return <Login onLogin={login} />;

  function logout() {
    localStorage.removeItem("masterpoint_token");
    localStorage.removeItem("masterpoint_user");
    setUser(null);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div>
        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            return <button className={activeNav === item.label ? "active" : ""} key={item.label} onClick={() => setActiveNav(item.label)}><Icon size={19} /><span>{item.label}</span></button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setActiveNav("Settings")}><Settings size={19} /><span>Settings</span></button>
          <button onClick={logout}><LogOut size={19} /><span>Log out</span></button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="search"><Search size={18} /><input aria-label="Search" placeholder="Search classes, subjects..." /></div>
          <div className="top-actions"><button className="icon-button" aria-label="Notifications"><Bell size={20} /><i /></button><button className="profile-button"><span className="avatar">{user.avatar}</span><span><strong>{user.name}</strong><small>{user.role}</small></span></button></div>
        </header>

        <div className="dashboard">
          <section className="welcome-row">
            <div><p className="eyebrow">MONDAY, 30 NOVEMBER</p><h1>Good morning, {user.name.split(" ")[0]} <span>👋</span></h1></div>
            <button className="primary-button small"><CirclePlay size={18} /> Continue learning</button>
          </section>

          <section className="stats-grid">
            <article><span className="stat-icon violet"><BookOpen size={20} /></span><div><small>Batches enrolled</small><strong>3</strong></div><b>+1 this month</b></article>
            <article><span className="stat-icon cyan"><CirclePlay size={20} /></span><div><small>Lectures completed</small><strong>72</strong></div><b>82% watched</b></article>
            <article><span className="stat-icon orange"><GraduationCap size={20} /></span><div><small>Reels completed</small><strong>20</strong></div><b>5 remaining</b></article>
            <article><span className="stat-icon emerald"><Trophy size={20} /></span><div><small>Average score</small><strong>86%</strong></div><b>+4% this week</b></article>
          </section>

          <div className="content-grid">
            <section className="panel batches-panel">
              <div className="panel-heading"><div><p className="eyebrow">CONTINUE WHERE YOU LEFT OFF</p><h2>My batches</h2></div><button onClick={() => setActiveNav("My batches")}>View all <ChevronRight size={16} /></button></div>
              <div className="batch-list">
                {batches.map((batch) => (
                  <article className="batch-card" key={batch.id}>
                    <div className={`batch-art ${batch.accent}`}><span>{batch.name.split(" ").slice(-1)[0]}</span></div>
                    <div className="batch-info"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="batch-meta"><span><Users size={14} /> {batch.students} students</span><span><Clock3 size={14} /> {batch.nextClass}</span></div><div className="progress-line"><i style={{ width: `${batch.progress}%` }} /></div><small>{batch.progress}% completed</small></div>
                    <button className="round-arrow" aria-label={`Open ${batch.name}`}><ChevronRight size={18} /></button>
                  </article>
                ))}
              </div>
            </section>

            <aside className="right-column">
              <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">NEXT UP</p><h2>Today's schedule</h2></div></div><article className="schedule-card"><div className="time"><strong>5:30</strong><span>PM</span></div><div><span className="live-dot">LIVE</span><h3>Electromagnetic Waves</h3><p>Physics · Priya Singh</p></div><button><ChevronRight size={16} /></button></article><article className="schedule-card faded"><div className="time"><strong>7:00</strong><span>PM</span></div><div><h3>Organic Chemistry</h3><p>Chemistry · Amit Verma</p></div><button><ChevronRight size={16} /></button></article></section>
              <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">THIS WEEK</p><h2>Learning activity</h2></div></div><div className="activity-chart">{[44, 68, 52, 82, 64, 92, 48].map((height, index) => <div key={index}><i style={{ height: `${height}%` }} /><span>{["M","T","W","T","F","S","S"][index]}</span></div>)}</div></section>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
