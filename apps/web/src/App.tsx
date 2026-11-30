import { useEffect, useState, type FormEvent } from "react";
import {
  Bell, ChevronRight, CirclePlay, Clock3, FileText, GraduationCap, LayoutDashboard,
  Library, LogOut, Radio, Search, Settings, Trophy, Users, WalletCards,
} from "lucide-react";
import { apiRequest } from "./api";
import "./App.css";

type Role = "student" | "teacher" | "admin";
type User = { id: string; name: string; email: string; role: Role; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; status: string; students: number; progress: number; accent: string; nextClass: string };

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

function PageHeader({eyebrow,title,action,onAction}: {eyebrow:string;title:string;action?:string;onAction?:()=>void}) {
  return <div className="module-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action&&<button className="primary-button small" onClick={onAction}>+ {action}</button>}</div>;
}

function EmptyState({message}:{message:string}) {
  return <div className="empty-state">{message}</div>;
}

function Overview({user,batches,setActiveNav,loadError}:{user:User;batches:Batch[];setActiveNav:(name:string)=>void;loadError:string}) {
  return <>
    <div className="content-grid">
      <section className="panel batches-panel"><div className="panel-heading"><div><p className="eyebrow">{user.role==="admin"?"PLATFORM COURSES":"CONTINUE WHERE YOU LEFT OFF"}</p><h2>{user.role==="admin"?"All batches":"My batches"}</h2></div><button onClick={()=>setActiveNav("My batches")}>View all <ChevronRight size={16}/></button></div>
        <div className="batch-list">{loadError?<EmptyState message={`Could not load batches: ${loadError}`}/>:batches.length?batches.map(batch=><article className="batch-card" key={batch.id}><div className={`batch-art ${batch.accent}`}><span>{batch.name}</span></div><div className="batch-info"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="batch-meta"><span><Users size={14}/> {batch.students} students</span><span><Clock3 size={14}/> {batch.nextClass}</span></div><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div><small>{batch.progress}% completed</small></div><button className="round-arrow" aria-label={`Open ${batch.name}`}><ChevronRight size={18}/></button></article>):<EmptyState message="No batches have been created yet."/>}</div>
      </section>
      <aside className="right-column"><Schedule/><Activity/></aside>
    </div>
  </>;
}

function Schedule() {
  return <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">SCHEDULE</p><h2>Upcoming classes</h2></div></div><EmptyState message="No classes have been scheduled."/></section>;
}
function Activity() {
  return <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">ACTIVITY</p><h2>Learning activity</h2></div></div><EmptyState message="Activity will appear when you start learning."/></section>;
}

function BatchesView({batches,user,loadError}:{batches:Batch[];user:User;loadError:string}) {
  return <><PageHeader eyebrow="COURSE CATALOG" title="My batches" action={user.role==="admin"?"Create batch":undefined}/><section className="module-grid">{loadError?<EmptyState message={`Could not load batches: ${loadError}`}/>:batches.length?batches.map(batch=><article className="course-card" key={batch.id}><div className={`course-cover ${batch.accent}`}><span>{batch.name}</span></div><div className="course-body"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="course-facts"><span><Users size={15}/>{batch.students} students</span><span>{batch.fee?`₹${batch.fee}`:"Free"}</span></div><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div></div></article>):<EmptyState message="No batches are available yet." />}</section></>;
}

function LecturesView() {
  return <><PageHeader eyebrow="RECORDED CLASSES" title="Lectures" action="Upload lecture"/><section className="table-panel"><EmptyState message="No lectures have been published."/></section></>;
}

function ReelsView() {
  return <><PageHeader eyebrow="SHORT LESSONS" title="Reel feed"/><section className="table-panel"><EmptyState message="No reels are available for your enrolled subjects."/></section></>;
}

function TestsView() {
  return <><PageHeader eyebrow="ASSESSMENTS" title="Tests & examinations" action="Create test"/><section className="test-grid"><EmptyState message="No tests are available yet."/></section></>;
}

function NotesView() {
  return <><PageHeader eyebrow="STUDY MATERIAL" title="Notes & resources" action="Upload note"/><section className="table-panel"><EmptyState message="No study materials have been uploaded."/></section></>;
}

function LiveView() {
  return <><PageHeader eyebrow="ONLINE CLASSROOM" title="Live classes" action="Schedule class"/><section className="table-panel"><EmptyState message="No live classes have been scheduled."/></section></>;
}

function PaymentsView({role}:{role:Role}) {
  return <><PageHeader eyebrow={role==="admin"?"FINANCE REPORT":"FEE MANAGEMENT"} title="Payments"/><section className="table-panel"><EmptyState message="No payment records found."/></section></>;
}

function UsersView({role}:{role:Role}) {
  type AdminUser={id:string;name:string;email:string;role:string;status:string};
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
  const [message,setMessage]=useState("");
  const [resetLink,setResetLink]=useState("");
  const [error,setError]=useState("");
  const [busyUser,setBusyUser]=useState("");
  const [createOpen,setCreateOpen]=useState(false);
  const [creating,setCreating]=useState(false);
  const [newName,setNewName]=useState("");
  const [newEmail,setNewEmail]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [newRole,setNewRole]=useState<"student"|"teacher">("student");
  const teacherUsers:{id:string;name:string;detail:string;email?:string;status:string;progress:string}[]=[];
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
  async function createAccount(event:FormEvent) {
    event.preventDefault();
    setCreating(true);setError("");setMessage("");setResetLink("");
    try {
      const result=await apiRequest<{message:string;data:AdminUser}>("/api/admin/users",{
        method:"POST",
        body:JSON.stringify({name:newName,email:newEmail,password:newPassword,role:newRole}),
      });
      setAdminUsers(current=>[...current,result.data].sort((a,b)=>a.name.localeCompare(b.name)));
      setMessage(`${result.message}. Generate a password reset link if the user should choose their own password.`);
      setNewName("");setNewEmail("");setNewPassword("");setNewRole("student");setCreateOpen(false);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not create account")}
    finally {setCreating(false)}
  }
  const rows=role==="admin"?adminUsers.map(user=>({id:user.id,name:user.name,detail:`${user.role} · ${user.email}`,email:user.email,status:user.status,progress:""})):teacherUsers;
  return <><PageHeader eyebrow={role==="admin"?"PLATFORM USERS":"STUDENT PERFORMANCE"} title={role==="admin"?"Students & teachers":"My students"} action={role==="admin"?"Create account":undefined} onAction={()=>setCreateOpen(true)}/>{role==="admin"&&createOpen&&<form className="settings-form create-account-form" onSubmit={event=>void createAccount(event)}><h3>Create a student or teacher account</h3><label>Full name<input autoComplete="name" value={newName} onChange={event=>setNewName(event.target.value)} minLength={2} required/></label><label>Email address<input type="email" autoComplete="email" value={newEmail} onChange={event=>setNewEmail(event.target.value)} required/></label><label>Account type<select value={newRole} onChange={event=>setNewRole(event.target.value==="teacher"?"teacher":"student")}><option value="student">Student</option><option value="teacher">Teacher</option></select></label><label>Initial password<input type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)} minLength={10} required/><small>At least 10 characters. You can generate a reset link after creating the account.</small></label><div className="create-account-actions"><button className="primary-button small" disabled={creating}>{creating?"Creating...":"Create account"}</button><button type="button" className="outline-button" onClick={()=>setCreateOpen(false)}>Cancel</button></div></form>}<section className="table-panel"><div className="table-search"><Search size={16}/><input placeholder={`Search ${role==="admin"?"users":"students"}...`}/></div>{error&&<div className="form-error reset-notice">{error}</div>}{message&&<div className="reset-notice success-notice">{message}{resetLink&&<div className="reset-link"><input aria-label="Password reset link" readOnly value={resetLink}/><button className="outline-button" onClick={()=>void navigator.clipboard.writeText(resetLink)}>Copy link</button></div>}</div>}{rows.length===0&&!error?<EmptyState message={role==="admin"?"No user accounts have been registered yet.":"No student records are available."}/>:rows.map(row=><article className="user-row" key={row.id}><span className="avatar">{row.name.split(" ").map(v=>v[0]).join("")}</span><div><h3>{row.name}</h3><p>{row.detail}</p></div>{role==="teacher"&&<div className="student-progress">{row.progress}<div className="progress-line"><i style={{width:row.progress}}/></div></div>}<span className={`status-pill ${row.status.toLowerCase()==="active"?"paid":"missed"}`}>{row.status}</span>{role==="admin"?<button className="outline-button reset-action" disabled={busyUser===row.id} onClick={()=>void generateResetLink({id:row.id,name:row.name,email:row.email ?? "",role:"",status:row.status})}>{busyUser===row.id?"Generating...":"Reset password"}</button>:<button className="round-arrow" aria-label={`View ${row.name}`}><ChevronRight size={16}/></button>}</article>)}</section></>;
}

function NotificationsView() {
  return <><PageHeader eyebrow="UPDATES" title="Notifications"/><section className="notification-list"><EmptyState message="No notifications."/></section></>;
}

function SettingsView({user}:{user:User}) {
  return <><PageHeader eyebrow="ACCOUNT" title="Profile & settings"/><section className="settings-grid"><article className="settings-profile"><span className="profile-large">{user.avatar}</span><h2>{user.name}</h2><p>{user.email}</p><span className="role-pill">{user.role}</span></article><article className="settings-form"><h3>Profile information</h3><label>Full name<input defaultValue={user.name}/></label><label>Email<input defaultValue={user.email}/></label></article></section></>;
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
  const [batches,setBatches]=useState<Batch[]>([]);
  const [batchLoadError,setBatchLoadError]=useState("");
  useEffect(()=>{if(!user||resetToken)return;apiRequest<{data:Batch[]}>("/api/batches").then(result=>{setBatches(result.data);setBatchLoadError("")}).catch(failure=>{setBatches([]);setBatchLoadError(failure instanceof Error?failure.message:"Could not load batches")})},[user,resetToken]);
  if(resetToken)return <PasswordReset token={resetToken} onDone={()=>window.location.assign(`${window.location.pathname}?login=1`)}/>;
  if(!user)return <Login onLogin={next=>{localStorage.setItem("masterpoint_user",JSON.stringify(next));setUser(next)}} />;
  const activeUser=user;
  const logout=()=>{localStorage.removeItem("masterpoint_token");localStorage.removeItem("masterpoint_user");setUser(null)};
  const studentNav=[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Live classes",icon:Radio},{label:"Payments",icon:WalletCards},{label:"Notifications",icon:Bell}];
  const roleNav=activeUser.role==="student"?studentNav:activeUser.role==="teacher"?[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"My students",icon:Users},{label:"Live classes",icon:Radio},{label:"Notifications",icon:Bell}]:[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Students & teachers",icon:Users},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Payments",icon:WalletCards},{label:"Reports",icon:LayoutDashboard},{label:"Notifications",icon:Bell}];
  function renderModule() {
    switch(activeNav) {
      case "My batches": return <BatchesView batches={batches} user={activeUser} loadError={batchLoadError}/>;
      case "Lectures": return <LecturesView/>;
      case "Reels": return <ReelsView/>;
      case "Tests": return <TestsView/>;
      case "Notes": return <NotesView/>;
      case "Live classes": return <LiveView/>;
      case "Payments": return <PaymentsView role={activeUser.role}/>;
      case "My students": case "Students & teachers": return <UsersView role={activeUser.role}/>;
      case "Notifications": return <NotificationsView/>;
      case "Reports": return <><PageHeader eyebrow="ANALYTICS" title="Reports & analytics"/><EmptyState message="Reports will appear when learning and payment records are available."/></>;
      case "Settings": case "Profile": return <SettingsView user={activeUser}/>;
      default: return <Overview user={activeUser} batches={batches} setActiveNav={setActiveNav} loadError={batchLoadError}/>;
    }
  }
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div><nav>{roleNav.map(item=>{const Icon=item.icon;return <button className={activeNav===item.label?"active":""} key={item.label} onClick={()=>setActiveNav(item.label)}><Icon size={19}/><span>{item.label}</span></button>})}</nav><div className="sidebar-bottom"><button onClick={()=>setActiveNav("Settings")}><Settings size={19}/><span>Settings</span></button><button onClick={logout}><LogOut size={19}/><span>Log out</span></button></div></aside><main className="main-content"><header className="topbar"><div className="search"><Search size={18}/><input aria-label="Search" placeholder="Search classes, subjects..."/></div><div className="top-actions"><button className="icon-button" aria-label="Notifications" onClick={()=>setActiveNav("Notifications")}><Bell size={20}/><i/></button><button className="profile-button" onClick={()=>setActiveNav("Profile")}><span className="avatar">{activeUser.avatar}</span><span><strong>{activeUser.name}</strong><small>{activeUser.role}</small></span></button></div></header><div className="dashboard">{renderModule()}</div></main></div>;
}

export default App;
