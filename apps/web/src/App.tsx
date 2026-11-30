import { useEffect, useState, type FormEvent } from "react";
import {
  Bell, BookOpen, ChevronRight, CirclePlay, Clock3, FileText, GraduationCap,
  LayoutDashboard, Library, LogOut, Radio, ReceiptIndianRupee, Search, Settings,
  Trophy, UserRound, Users, WalletCards,
} from "lucide-react";
import { apiRequest } from "./api";
import "./App.css";

type Role = "student" | "teacher" | "admin";
type User = { id: string; name: string; email: string; role: Role; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; status: string; students: number; progress: number; accent: string; nextClass: string };

const defaultBatches: Batch[] = [
  { id:"batch-10-science", name:"Class 10 Science", description:"Complete science preparation for boards", fee:999, type:"paid", status:"active", students:284, progress:68, accent:"violet", nextClass:"Today, 5:30 PM" },
  { id:"batch-10-maths", name:"Class 10 Mathematics", description:"Concept-first maths for every chapter", fee:0, type:"free", status:"active", students:412, progress:54, accent:"cyan", nextClass:"Tomorrow, 4:00 PM" },
  { id:"batch-jee", name:"JEE 2027 Foundation", description:"Physics, chemistry and maths for JEE", fee:4999, type:"paid", status:"active", students:156, progress:32, accent:"orange", nextClass:"Friday, 6:00 PM" },
];

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const result = await apiRequest<{token:string;user:User}>("/api/auth/login",{method:"POST",body:JSON.stringify({email,password,deviceId:"web-device"})});
      localStorage.setItem("masterpoint_token",result.token);
      onLogin(result.user);
    } catch(failure) { setError(failure instanceof Error ? failure.message : "Unable to sign in"); }
    finally { setLoading(false); }
  }
  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="brand brand-light"><span className="brand-mark">MP</span><span>Master Point</span></div>
        <div className="login-copy"><span className="eyebrow">LEARN. PRACTICE. EXCEL.</span><h1>Make every study hour count.</h1><p>One place for live classes, bite-sized lessons, tests and personal progress.</p></div>
        <div className="floating-card card-one"><span>Physics</span><strong>Newton&apos;s Laws</strong><div className="mini-progress"><i /></div></div>
        <div className="floating-card card-two"><Trophy size={20}/><div><strong>86%</strong><span>Average score</span></div></div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <div className="mobile-brand brand"><span className="brand-mark">MP</span><span>Master Point</span></div>
          <h2>Welcome back</h2><p className="muted">Sign in to continue your learning journey</p>
          <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary-button" type="submit" disabled={loading}>{loading?"Signing in...":"Sign in"}<ChevronRight size={18}/></button>
          <p className="login-help">Forgot your password? Ask your administrator to send you a secure reset link.</p>
        </form>
      </section>
    </main>
  );
}

function PasswordReset({token,onDone}:{token:string;onDone:()=>void}) {
  const [password,setPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(password!==confirmPassword){setError("The passwords do not match.");return}
    if(password.length<10){setError("Use at least 10 characters.");return}
    setLoading(true);setError("");
    try {
      await apiRequest("/api/auth/reset-password",{method:"POST",body:JSON.stringify({token,password})});
      onDone();
    } catch(failure) {setError(failure instanceof Error?failure.message:"Unable to reset password")}
    finally {setLoading(false)}
  }
  return <main className="reset-page"><form className="reset-card" onSubmit={submit}><div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div><h1>Choose a new password</h1><p className="muted">Create a new password for your account. Reset links expire after 30 minutes.</p><label>New password<input type="password" autoComplete="new-password" minLength={10} value={password} onChange={event=>setPassword(event.target.value)} required/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={10} value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} required/></label>{error&&<div className="form-error">{error}</div>}<button className="primary-button" disabled={loading}>{loading?"Updating password...":"Update password"}</button></form></main>;
}

function PageHeader({eyebrow,title,action}: {eyebrow:string;title:string;action?:string}) {
  return <div className="module-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action&&<button className="primary-button small">+ {action}</button>}</div>;
}

function Overview({user,batches,setActiveNav}:{user:User;batches:Batch[];setActiveNav:(name:string)=>void}) {
  const adminStats=[["Total students","2,486",Users,"violet"],["Total teachers","42",UserRound,"cyan"],["Active batches","18",Library,"orange"],["Revenue","₹8.42L",WalletCards,"emerald"]] as const;
  const teacherStats=[["My batches","6",Library,"violet"],["My subjects","12",BookOpen,"cyan"],["Students","486",Users,"orange"],["Pending reviews","18",FileText,"emerald"]] as const;
  const studentStats=[["Batches enrolled","3",Library,"violet"],["Lectures completed","72",CirclePlay,"cyan"],["Reels completed","20",GraduationCap,"orange"],["Average score","86%",Trophy,"emerald"]] as const;
  const stats=user.role==="admin"?adminStats:user.role==="teacher"?teacherStats:studentStats;
  return <>
    <section className="stats-grid">{stats.map(([label,value,Icon,color])=><article key={label}><span className={`stat-icon ${color}`}><Icon size={20}/></span><div><small>{label}</small><strong>{value}</strong></div></article>)}</section>
    <div className="content-grid">
      <section className="panel batches-panel"><div className="panel-heading"><div><p className="eyebrow">{user.role==="admin"?"PLATFORM COURSES":"CONTINUE WHERE YOU LEFT OFF"}</p><h2>{user.role==="admin"?"All batches":"My batches"}</h2></div><button onClick={()=>setActiveNav("My batches")}>View all <ChevronRight size={16}/></button></div>
        <div className="batch-list">{batches.map(batch=><article className="batch-card" key={batch.id}><div className={`batch-art ${batch.accent}`}><span>{batch.name.split(" ").slice(-1)[0]}</span></div><div className="batch-info"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="batch-meta"><span><Users size={14}/> {batch.students} students</span><span><Clock3 size={14}/> {batch.nextClass}</span></div><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div><small>{batch.progress}% completed</small></div><button className="round-arrow" aria-label={`Open ${batch.name}`}><ChevronRight size={18}/></button></article>)}</div>
      </section>
      <aside className="right-column"><Schedule/><Activity/></aside>
    </div>
  </>;
}

function Schedule() {
  return <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">NEXT UP</p><h2>Today&apos;s schedule</h2></div></div><article className="schedule-card"><div className="time"><strong>5:30</strong><span>PM</span></div><div><span className="live-dot">LIVE</span><h3>Electromagnetic Waves</h3><p>Physics · Priya Singh</p></div><button><ChevronRight size={16}/></button></article><article className="schedule-card faded"><div className="time"><strong>7:00</strong><span>PM</span></div><div><h3>Organic Chemistry</h3><p>Chemistry · Amit Verma</p></div><button><ChevronRight size={16}/></button></article></section>;
}
function Activity() {
  return <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">THIS WEEK</p><h2>Learning activity</h2></div></div><div className="activity-chart">{[44,68,52,82,64,92,48].map((height,index)=><div key={index}><i style={{height:`${height}%`}}/><span>{["M","T","W","T","F","S","S"][index]}</span></div>)}</div></section>;
}

function BatchesView({batches,user}:{batches:Batch[];user:User}) {
  return <><PageHeader eyebrow="COURSE CATALOG" title="My batches" action={user.role==="admin"?"Create batch":undefined}/><section className="module-grid">{batches.map(batch=><article className="course-card" key={batch.id}><div className={`course-cover ${batch.accent}`}><span>{batch.name}</span></div><div className="course-body"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="course-facts"><span><Users size={15}/>{batch.students} students</span><span>{batch.fee?`₹${batch.fee}`:"Free"}</span></div><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div></div></article>)}</section></>;
}

function LecturesView() {
  const lectures=[["Newton's Laws of Motion","Physics · Chapter 1","18:24",100],["Work, Energy and Power","Physics · Chapter 2","24:10",68],["Reflection and Refraction","Physics · Chapter 3","32:45",0],["Electric Current","Physics · Chapter 4","27:38",24]];
  return <><PageHeader eyebrow="RECORDED CLASSES" title="Lectures" action="Upload lecture"/><section className="table-panel"><div className="module-tabs"><button className="active">All lectures</button><button>Physics</button><button>Chemistry</button><button>Biology</button></div>{lectures.map((lecture)=><article className="lecture-row" key={lecture[0]}><div className="lecture-thumb"><CirclePlay size={22}/><span>{lecture[2]}</span></div><div className="lecture-info"><h3>{lecture[0]}</h3><p>{lecture[1]}</p><div className="progress-line"><i style={{width:`${lecture[3]}%`}}/></div></div><button className="text-button">{Number(lecture[3])===100?"Watch again":"Continue"} <ChevronRight size={15}/></button></article>)}</section></>;
}

function ReelsView() {
  const reels=[["Newton's First Law","Why objects resist motion","1"],["Friction in One Minute","Static and kinetic friction","2"],["Work and Energy","The work-energy theorem","3"]];
  return <><PageHeader eyebrow="SHORT LESSONS" title="Reel feed"/><div className="reel-layout"><section className="reel-filter"><button className="active">Physics <span>24</span></button><button>Chemistry <span>18</span></button><button>Biology <span>20</span></button></section><section className="reel-list">{reels.map((reel,index)=><article className="reel-card" key={reel[0]}><div className={`reel-visual reel-${index+1}`}><div className="reel-number">{reel[2]}</div><button aria-label="Play reel"><CirclePlay size={34}/></button></div><div><span>REEL {reel[2]}</span><h3>{reel[0]}</h3><p>{reel[1]}</p><button className="text-button">Mark as watched</button></div></article>)}</section><aside className="reel-progress-card"><Trophy size={24}/><strong>20 / 24</strong><p>Reels completed</p><div className="progress-line"><i style={{width:"83%"}}/></div></aside></div></>;
}

function TestsView() {
  const tests=[["Chapter 1: Motion","Physics","30 min","MCQ","Available"],["Electricity Practice","Physics","45 min","Mixed","Upcoming"],["Life Processes","Biology","60 min","MCQ","Completed"],["Acid, Base & Salt","Chemistry","40 min","MCQ","Missed"]];
  return <><PageHeader eyebrow="ASSESSMENTS" title="Tests & examinations" action="Create test"/><section className="test-grid">{tests.map((test,index)=><article className="test-card" key={test[0]}><div className="test-top"><span className={`status-pill ${test[4].toLowerCase()}`}>{test[4]}</span><Trophy size={20}/></div><h3>{test[0]}</h3><p>{test[1]} · {test[3]}</p><div className="test-meta"><span><Clock3 size={14}/>{test[2]}</span><strong>{index===2?"Score: 18/20":"- marks"}</strong></div><button className="outline-button">{test[4]==="Completed"?"View result":test[4]==="Upcoming"?"View details":"Start test"}</button></article>)}</section></>;
}

function NotesView() {
  const notes=[["Newton's Laws - Revision PDF","Physics","PDF","2.4 MB"],["Class 10 Science Formula Sheet","Physics","PDF","1.8 MB"],["Previous Year Questions 2025","All subjects","ZIP","8.1 MB"],["Life Processes Summary","Biology","PDF","3.2 MB"]];
  return <><PageHeader eyebrow="STUDY MATERIAL" title="Notes & resources" action="Upload note"/><section className="table-panel">{notes.map(note=><article className="note-row" key={note[0]}><span className="file-icon"><FileText size={20}/></span><div><h3>{note[0]}</h3><p>{note[1]} · {note[3]}</p></div><span className="type-pill">{note[2]}</span><button className="outline-button">Download</button></article>)}</section></>;
}

function LiveView() {
  return <><PageHeader eyebrow="ONLINE CLASSROOM" title="Live classes" action="Schedule class"/><section className="live-grid"><article className="live-feature"><span className="live-badge">LIVE NOW</span><h2>Electromagnetic Waves</h2><p>Physics · Priya Singh</p><div className="live-people"><Users size={16}/> 124 students attending</div><button className="primary-button">Join classroom <ChevronRight size={16}/></button></article><article className="schedule-panel-wide"><h3>Upcoming classes</h3>{[["5:30 PM","Electromagnetic Waves","Physics"],["Tomorrow 4:00 PM","Quadratic Equations","Mathematics"],["Friday 6:00 PM","Organic Chemistry","Chemistry"]].map(item=><div className="schedule-line" key={item[1]}><span>{item[0]}</span><div><strong>{item[1]}</strong><p>{item[2]}</p></div><button><ChevronRight size={15}/></button></div>)}</article></section></>;
}

function PaymentsView({role}:{role:Role}) {
  const rows=[["INV-2026-1842","Class 10 Science","₹999","Paid","30 Nov 2026"],["INV-2026-1790","JEE 2027 Foundation","₹4,999","Paid","18 Oct 2026"],["INV-2026-1604","Chemistry Add-on","₹499","Refunded","02 Sep 2026"]];
  return <><PageHeader eyebrow={role==="admin"?"FINANCE REPORT":"FEE MANAGEMENT"} title="Payments" action={role==="admin"?"Generate report":undefined}/><section className="stats-grid payment-stats"><article><span className="stat-icon emerald"><WalletCards size={20}/></span><div><small>{role==="admin"?"Total revenue":"Paid this year"}</small><strong>{role==="admin"?"₹8,42,400":"₹5,998"}</strong></div></article><article><span className="stat-icon cyan"><ReceiptIndianRupee size={20}/></span><div><small>Transactions</small><strong>{role==="admin"?"1,284":"3"}</strong></div></article></section><section className="table-panel">{rows.map(row=><article className="payment-row" key={row[0]}><span className="file-icon"><ReceiptIndianRupee size={20}/></span><div><h3>{row[0]}</h3><p>{row[4]} · {row[1]}</p></div><strong>{row[2]}</strong><span className={`status-pill ${row[3].toLowerCase()}`}>{row[3]}</span><button className="outline-button">Receipt</button></article>)}</section></>;
}

function UsersView({role}:{role:Role}) {
  type AdminUser={id:string;name:string;email:string;role:string;status:string};
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
  const [message,setMessage]=useState("");
  const [resetLink,setResetLink]=useState("");
  const [error,setError]=useState("");
  const [busyUser,setBusyUser]=useState("");
  const teacherUsers=[["Rahul Sharma","Batch 10 Science","68%","Active"],["Aman Verma","Batch 10 Science","54%","Active"],["Neha Kapoor","Batch 10 Science","82%","Active"],["Sahil Khan","JEE 2027","31%","Active"]];
  useEffect(()=>{
    if(role!=="admin")return;
    apiRequest<{data:AdminUser[]}>("/api/admin/users").then(result=>setAdminUsers(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load users"));
  },[role]);
  async function generateResetLink(user:AdminUser) {
    setBusyUser(user.id);setError("");setMessage("");setResetLink("");
    try {
      const result=await apiRequest<{message:string;resetUrl?:string;delivery:string}>(
        `/api/admin/users/${encodeURIComponent(user.id)}/password-reset-link`,
        {method:"POST",body:JSON.stringify({origin:window.location.origin})},
      );
      setMessage(result.message);
      if(result.resetUrl)setResetLink(result.resetUrl);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not generate password reset link")}
    finally {setBusyUser("")}
  }
  const rows=role==="admin"?adminUsers.map(user=>({id:user.id,name:user.name,detail:`${user.role} · ${user.email}`,status:user.status,progress:""})):teacherUsers.map((row,index)=>({id:String(index),name:row[0],detail:`${row[1]} · ${row[2]}`,status:row[3],progress:row[2]}));
  return <><PageHeader eyebrow={role==="admin"?"PLATFORM USERS":"STUDENT PERFORMANCE"} title={role==="admin"?"Students & teachers":"My students"}/><section className="table-panel"><div className="table-search"><Search size={16}/><input placeholder={`Search ${role==="admin"?"users":"students"}...`}/></div>{error&&<div className="form-error reset-notice">{error}</div>}{message&&<div className="reset-notice success-notice">{message}{resetLink&&<div className="reset-link"><input aria-label="Password reset link" readOnly value={resetLink}/><button className="outline-button" onClick={()=>void navigator.clipboard.writeText(resetLink)}>Copy link</button></div>}</div>}{rows.map(row=><article className="user-row" key={row.id}><span className="avatar">{row.name.split(" ").map(v=>v[0]).join("")}</span><div><h3>{row.name}</h3><p>{row.detail}</p></div>{role==="teacher"&&<div className="student-progress">{row.progress}<div className="progress-line"><i style={{width:row.progress}}/></div></div>}<span className={`status-pill ${row.status.toLowerCase()==="active"?"paid":"missed"}`}>{row.status}</span>{role==="admin"?<button className="outline-button reset-action" disabled={busyUser===row.id} onClick={()=>void generateResetLink({id:row.id,name:row.name,email:row.detail.split(" · ").at(-1)??"",role:"",status:row.status})}>{busyUser===row.id?"Generating...":"Reset password"}</button>:<button className="round-arrow" aria-label={`View ${row.name}`}><ChevronRight size={16}/></button>}</article>)}</section></>;
}

function NotificationsView() {
  const notices=[["New lecture uploaded","Physics: Electromagnetic Waves is now available.","2 min ago"],["Test reminder","Chapter 1: Motion test starts at 6:00 PM.","1 hour ago"],["Payment successful","Your batch enrollment has been activated.","Yesterday"],["Live class scheduled","Organic Chemistry class starts tomorrow.","Yesterday"]];
  return <><PageHeader eyebrow="UPDATES" title="Notifications"/><section className="notification-list">{notices.map((item,index)=><article key={item[0]}><span className={`notice-icon notice-${index+1}`}><Bell size={18}/></span><div><h3>{item[0]}</h3><p>{item[1]}</p></div><time>{item[2]}</time></article>)}</section></>;
}

function SettingsView({user}:{user:User}) {
  return <><PageHeader eyebrow="ACCOUNT" title="Profile & settings"/><section className="settings-grid"><article className="settings-profile"><span className="profile-large">{user.avatar}</span><h2>{user.name}</h2><p>{user.email}</p><span className="role-pill">{user.role}</span></article><article className="settings-form"><h3>Profile information</h3><label>Full name<input defaultValue={user.name}/></label><label>Email<input defaultValue={user.email}/></label><label>Phone number<input defaultValue="+91 98765 43210"/></label><button className="primary-button">Save changes</button></article></section></>;
}

function App() {
  const directLogin = new URLSearchParams(window.location.search).get("login") === "1";
  const resetToken = new URLSearchParams(window.location.search).get("reset");
  const [user,setUser]=useState<User|null>(()=> {
    if (directLogin || resetToken) {
      localStorage.removeItem("masterpoint_token");
      localStorage.removeItem("masterpoint_user");
      return null;
    }
    const saved=localStorage.getItem("masterpoint_user");
    return saved?JSON.parse(saved) as User:null;
  });
  const [activeNav,setActiveNav]=useState("Overview");
  const [batches,setBatches]=useState<Batch[]>(defaultBatches);
  useEffect(()=>{if(!user||resetToken)return;apiRequest<{data:Batch[]}>("/api/batches").then(result=>setBatches(result.data)).catch(()=>setBatches(defaultBatches))},[user,resetToken]);
  if(resetToken)return <PasswordReset token={resetToken} onDone={()=>window.location.assign(`${window.location.pathname}?login=1`)}/>;
  if(!user)return <Login onLogin={next=>{localStorage.setItem("masterpoint_user",JSON.stringify(next));setUser(next)}} />;
  const activeUser=user;
  const logout=()=>{localStorage.removeItem("masterpoint_token");localStorage.removeItem("masterpoint_user");setUser(null)};
  const studentNav=[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Live classes",icon:Radio},{label:"Payments",icon:WalletCards},{label:"Notifications",icon:Bell}];
  const roleNav=activeUser.role==="student"?studentNav:activeUser.role==="teacher"?[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"My students",icon:Users},{label:"Live classes",icon:Radio},{label:"Notifications",icon:Bell}]:[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Students & teachers",icon:Users},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Payments",icon:WalletCards},{label:"Reports",icon:LayoutDashboard},{label:"Notifications",icon:Bell}];
  function renderModule() {
    switch(activeNav) {
      case "My batches": return <BatchesView batches={batches} user={activeUser}/>;
      case "Lectures": return <LecturesView/>;
      case "Reels": return <ReelsView/>;
      case "Tests": return <TestsView/>;
      case "Notes": return <NotesView/>;
      case "Live classes": return <LiveView/>;
      case "Payments": return <PaymentsView role={activeUser.role}/>;
      case "My students": case "Students & teachers": return <UsersView role={activeUser.role}/>;
      case "Notifications": return <NotificationsView/>;
      case "Reports": return <><PageHeader eyebrow="ANALYTICS" title="Reports & analytics" action="Export report"/><section className="stats-grid"><article><span className="stat-icon violet"><Users size={20}/></span><div><small>Active students</small><strong>2,486</strong></div></article><article><span className="stat-icon cyan"><CirclePlay size={20}/></span><div><small>Watch hours</small><strong>18.4K</strong></div></article><article><span className="stat-icon orange"><Trophy size={20}/></span><div><small>Test attempts</small><strong>3,842</strong></div></article><article><span className="stat-icon emerald"><WalletCards size={20}/></span><div><small>Monthly revenue</small><strong>₹2.1L</strong></div></article></section><Activity/></>;
      case "Settings": case "Profile": return <SettingsView user={activeUser}/>;
      default: return <Overview user={activeUser} batches={batches} setActiveNav={setActiveNav}/>;
    }
  }
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div><nav>{roleNav.map(item=>{const Icon=item.icon;return <button className={activeNav===item.label?"active":""} key={item.label} onClick={()=>setActiveNav(item.label)}><Icon size={19}/><span>{item.label}</span></button>})}</nav><div className="sidebar-bottom"><button onClick={()=>setActiveNav("Settings")}><Settings size={19}/><span>Settings</span></button><button onClick={logout}><LogOut size={19}/><span>Log out</span></button></div></aside><main className="main-content"><header className="topbar"><div className="search"><Search size={18}/><input aria-label="Search" placeholder="Search classes, subjects..."/></div><div className="top-actions"><button className="icon-button" aria-label="Notifications" onClick={()=>setActiveNav("Notifications")}><Bell size={20}/><i/></button><button className="profile-button" onClick={()=>setActiveNav("Profile")}><span className="avatar">{activeUser.avatar}</span><span><strong>{activeUser.name}</strong><small>{activeUser.role}</small></span></button></div></header><div className="dashboard">{renderModule()}</div></main></div>;
}

export default App;
