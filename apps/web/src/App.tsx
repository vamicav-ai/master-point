import { useEffect, useState, type FormEvent } from "react";
import {
  Bell, ChevronRight, CirclePlay, Clock3, FileText, GraduationCap, LayoutDashboard,
  Library, LogOut, Radio, Search, Settings, Trophy, Users, WalletCards,
} from "lucide-react";
import { apiRequest } from "./api";
import "./App.css";

type Role = "student" | "teacher" | "admin";
type User = { id: string; name: string; email: string; role: Role; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; status: string; students: number; progress: number; accent: string; nextClass: string; enrolled?:boolean };
type Subject={id:string;name:string;batchId:string};
type LearningItem={id:string;title:string;batchId:string;subjectId?:string;chapter?:string;videoUrl?:string;resourceUrl?:string;thumbnail?:string;description?:string;duration?:number;sequenceNumber?:number;startsAt?:string;meetingUrl?:string;teacher?:string;questionCount?:number;durationMinutes?:number;questions?:{id:string;prompt:string;options:string[];points:number;correctOption?:number}[]};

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

function BatchSubjects({batch,user}:{batch:Batch;user:User}) {
  const [subjects,setSubjects]=useState<Subject[]>([]);
  const [subjectName,setSubjectName]=useState("");
  const [adding,setAdding]=useState(false);
  const [error,setError]=useState("");
  const [open,setOpen]=useState(false);
  const canAccess=user.role!=="student"||batch.enrolled;
  useEffect(()=>{
    if(!canAccess)return;
    apiRequest<{data:Subject[]}>(`/api/subjects?batchId=${encodeURIComponent(batch.id)}`).then(result=>setSubjects(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load subjects"));
  },[batch.id,canAccess]);
  async function createSubject(event:FormEvent) {
    event.preventDefault();setAdding(true);setError("");
    try {
      const result=await apiRequest<{data:Subject}>("/api/subjects",{method:"POST",body:JSON.stringify({name:subjectName,batchId:batch.id})});
      setSubjects(current=>[...current,result.data]);setSubjectName("");setOpen(false);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not create subject")}
    finally {setAdding(false)}
  }
  if(!canAccess)return <p className="muted">Enroll in this batch to access subjects and course materials.</p>;
  return <div className="batch-subjects">
    <div className="batch-subjects-heading"><strong>Subjects</strong>{user.role!=="student"&&<button className="text-button" onClick={()=>setOpen(value=>!value)}>{open?"Cancel":"Add subject"}</button>}</div>
    {open&&<form className="inline-form" onSubmit={event=>void createSubject(event)}><input aria-label="Subject name" placeholder="Subject name" value={subjectName} onChange={event=>setSubjectName(event.target.value)} minLength={2} required/><button className="outline-button" disabled={adding}>{adding?"Adding...":"Add"}</button></form>}
    {error&&<div className="form-error">{error}</div>}
    {subjects.length?<ul>{subjects.map(subject=><li key={subject.id}>{subject.name}</li>)}</ul>:<small>No subjects added yet.</small>}
  </div>;
}

type AdminUser={id:string;name:string;email:string;role:Role;status:string};
type RazorpayOptions={key:string;amount:number;currency:string;order_id:string;name:string;description:string;handler:(response:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string})=>void};
type RazorpayWindow=Window&{Razorpay?:new(options:RazorpayOptions)=>{open:()=>void}};

async function loadRazorpay():Promise<boolean> {
  const razorpayWindow=window as RazorpayWindow;
  if(razorpayWindow.Razorpay)return true;
  const script=document.createElement("script");
  script.src="https://checkout.razorpay.com/v1/checkout.js";
  script.async=true;
  document.head.appendChild(script);
  return new Promise(resolve=>{
    script.onload=()=>resolve(Boolean((window as RazorpayWindow).Razorpay));
    script.onerror=()=>resolve(false);
  });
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
  const [classes,setClasses]=useState<LearningItem[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{apiRequest<{data:LearningItem[]}>("/api/live-classes").then(result=>setClasses(result.data.filter(item=>item.startsAt&&new Date(item.startsAt)>new Date()).sort((a,b)=>Date.parse(a.startsAt??"")-Date.parse(b.startsAt??"")).slice(0,3))).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load schedule"))},[]);
  return <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">SCHEDULE</p><h2>Upcoming classes</h2></div></div>{error?<EmptyState message={error}/>:classes.length?classes.map(item=><article className="schedule-card" key={item.id}><div className="time"><strong>{new Date(item.startsAt??"").toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</strong><span>{new Date(item.startsAt??"").toLocaleDateString()}</span></div><div><h3>{item.title}</h3><p>{item.teacher}</p></div><a className="text-button" href={item.meetingUrl} target="_blank" rel="noreferrer">Join</a></article>):<EmptyState message="No upcoming classes have been scheduled."/ >}</section>;
}
function Activity() {
  const [stats,setStats]=useState<Record<string,number>|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{apiRequest<{stats:Record<string,number>}>("/api/dashboard").then(result=>setStats(result.stats)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load activity"))},[]);
  const visibleStats=stats?Object.entries(stats).filter(([key])=>["batches","lectures","tests","completedLessons","lessonProgress","students"].includes(key)):[];
  return <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">ACTIVITY</p><h2>Learning activity</h2></div></div>{error?<EmptyState message={error}/>:visibleStats.length?visibleStats.map(([name,value])=><div className="dashboard-metric-row" key={name}><span>{name==="lessonProgress"?"Lesson progress":name.replace(/[A-Z]/g," $&")}</span><strong>{name==="lessonProgress"?`${value}%`:value}</strong></div>):<EmptyState message="Activity will appear when you start learning."/ >}</section>;
}

function BatchesView({batches,user,loadError,onCreated,onEnrolled}:{batches:Batch[];user:User;loadError:string;onCreated:(batch:Batch)=>void;onEnrolled:(batchId:string)=>void}) {
  const [createOpen,setCreateOpen]=useState(false);
  const [creating,setCreating]=useState(false);
  const [error,setError]=useState("");
  const [name,setName]=useState("");
  const [description,setDescription]=useState("");
  const [fee,setFee]=useState("0");
  const [type,setType]=useState<"free"|"paid">("free");
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
  const [selectedUsers,setSelectedUsers]=useState<Record<string,string>>({});
  const [busyBatch,setBusyBatch]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{
    if(user.role!=="admin")return;
    apiRequest<{data:AdminUser[]}>("/api/admin/users").then(result=>setAdminUsers(result.data.filter(account=>account.role!=="admin"))).catch(failure=>setMessage(failure instanceof Error?failure.message:"Could not load accounts for batch assignment"));
  },[user.role]);

  async function createBatch(event:FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      const result=await apiRequest<{data:Batch}>("/api/batches",{
        method:"POST",
        body:JSON.stringify({name,description,fee:type==="free"?0:Number(fee),type}),
      });
      onCreated(result.data);
      setName("");setDescription("");setFee("0");setType("free");setCreateOpen(false);
    } catch(failure) {
      setError(failure instanceof Error?failure.message:"Could not create batch");
    } finally {
      setCreating(false);
    }
  }

  async function assignUser(batch:Batch) {
    const account=adminUsers.find(item=>item.id===selectedUsers[batch.id]);
    if(!account)return;
    setBusyBatch(batch.id);setMessage("");
    try {
      const result=await apiRequest<{message:string}>(`/api/batches/${encodeURIComponent(batch.id)}/assignments`,{method:"POST",body:JSON.stringify({userId:account.id,role:account.role})});
      setMessage(result.message);
    } catch(failure) {setMessage(failure instanceof Error?failure.message:"Could not assign account")}
    finally {setBusyBatch("")}
  }
  async function enroll(batch:Batch) {
    setBusyBatch(batch.id);setMessage("");
    try {
      if(batch.type==="free") {
        await apiRequest(`/api/batches/${encodeURIComponent(batch.id)}/enroll`,{method:"POST",body:JSON.stringify({})});
        onEnrolled(batch.id);
        setMessage(`Enrolled in ${batch.name}`);
        return;
      }
      const order=await apiRequest<{data:{orderId:string;amount:number;currency:string;keyId:string}}>("/api/payments/order",{method:"POST",body:JSON.stringify({batchId:batch.id})});
      if(!await loadRazorpay())throw new Error("Could not load the secure payment checkout. Please try again.");
      const Razorpay=(window as RazorpayWindow).Razorpay;
      if(!Razorpay)throw new Error("Payment checkout is unavailable");
      new Razorpay({
        key:order.data.keyId,amount:order.data.amount,currency:order.data.currency,order_id:order.data.orderId,
        name:"Master Point",description:`Enroll in ${batch.name}`,
        handler:response=>{void apiRequest<{data:{status:string}}>("/api/payments/verify",{method:"POST",body:JSON.stringify({...response,batchId:batch.id})}).then(()=>{onEnrolled(batch.id);setMessage(`Payment verified. You are enrolled in ${batch.name}.`)}).catch(failure=>setMessage(failure instanceof Error?failure.message:"Payment verification failed"))},
      }).open();
    } catch(failure) {setMessage(failure instanceof Error?failure.message:"Could not start enrollment")}
    finally {setBusyBatch("")}
  }

  return <>
    <PageHeader eyebrow="COURSE CATALOG" title="My batches" action={user.role==="admin"?"Create batch":undefined} onAction={()=>setCreateOpen(true)}/>
    {createOpen&&user.role==="admin"&&<form className="settings-form create-account-form" onSubmit={event=>void createBatch(event)}>
      <h3>Create a batch</h3>
      <label>Batch name<input value={name} onChange={event=>setName(event.target.value)} minLength={2} required/></label>
      <label>Description<input value={description} onChange={event=>setDescription(event.target.value)}/></label>
      <label>Pricing<select value={type} onChange={event=>setType(event.target.value==="paid"?"paid":"free")}><option value="free">Free</option><option value="paid">Paid</option></select></label>
      {type==="paid"&&<label>Fee (INR)<input type="number" min="1" step="1" value={fee} onChange={event=>setFee(event.target.value)} required/></label>}
      {error&&<div className="form-error">{error}</div>}
      <div className="create-account-actions"><button className="primary-button small" disabled={creating}>{creating?"Creating...":"Create batch"}</button><button type="button" className="outline-button" onClick={()=>setCreateOpen(false)}>Cancel</button></div>
    </form>}
    {message&&<div className="reset-notice success-notice">{message}</div>}
    <section className="module-grid">{loadError?<EmptyState message={`Could not load batches: ${loadError}`}/>:batches.length?batches.map(batch=><article className="course-card" key={batch.id}><div className={`course-cover ${batch.accent}`}><span>{batch.name}</span></div><div className="course-body"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="course-facts"><span><Users size={15}/>{batch.students} students</span><span>{batch.fee?`₹${batch.fee}`:"Free"}</span></div>{user.role==="student"&&!batch.enrolled&&<button className="primary-button small" disabled={busyBatch===batch.id} onClick={()=>void enroll(batch)}>{busyBatch===batch.id?"Please wait...":batch.type==="free"?"Enroll free":`Pay ₹${batch.fee} and enroll`}</button>}{user.role==="student"&&batch.enrolled&&<span className="status-pill paid">Enrolled</span>}{user.role==="admin"&&<div className="inline-form"><select aria-label={`Assign a user to ${batch.name}`} value={selectedUsers[batch.id]??""} onChange={event=>setSelectedUsers(current=>({...current,[batch.id]:event.target.value}))}><option value="">Assign student or teacher...</option>{adminUsers.map(account=><option key={account.id} value={account.id}>{account.name} · {account.role}</option>)}</select><button className="outline-button" disabled={!selectedUsers[batch.id]||busyBatch===batch.id} onClick={()=>void assignUser(batch)}>{busyBatch===batch.id?"Assigning...":"Assign"}</button></div>}<BatchSubjects batch={batch} user={user}/><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div></div></article>):<EmptyState message="No batches are available yet." />}</section>
  </>;
}

type ContentKind="lectures"|"reels"|"tests"|"notes"|"live-classes";
const contentSettings:Record<ContentKind,{title:string;eyebrow:string;endpoint:string;action:string}>={
  lectures:{title:"Lectures",eyebrow:"RECORDED CLASSES",endpoint:"/api/lectures",action:"Upload lecture"},
  reels:{title:"Reel feed",eyebrow:"SHORT LESSONS",endpoint:"/api/reels",action:"Create reel"},
  tests:{title:"Tests & examinations",eyebrow:"ASSESSMENTS",endpoint:"/api/tests",action:"Create test"},
  notes:{title:"Notes & resources",eyebrow:"STUDY MATERIAL",endpoint:"/api/notes",action:"Add resource"},
  "live-classes":{title:"Live classes",eyebrow:"ONLINE CLASSROOM",endpoint:"/api/live-classes",action:"Schedule class"},
};

function ContentView({kind,user,batches}:{kind:ContentKind;user:User;batches:Batch[]}) {
  const settings=contentSettings[kind];
  const canManage=user.role!=="student";
  const availableBatches=user.role==="student"?batches.filter(batch=>batch.enrolled):batches;
  const [items,setItems]=useState<LearningItem[]>([]);
  const [subjects,setSubjects]=useState<Subject[]>([]);
  const [batchId,setBatchId]=useState(availableBatches[0]?.id??"");
  const [subjectId,setSubjectId]=useState("");
  const [formOpen,setFormOpen]=useState(false);
  const [title,setTitle]=useState("");
  const [chapter,setChapter]=useState("");
  const [resourceUrl,setResourceUrl]=useState("");
  const [startsAt,setStartsAt]=useState("");
  const [duration,setDuration]=useState("30");
  const [sequenceNumber,setSequenceNumber]=useState("1");
  const [questionsJson,setQuestionsJson]=useState('[{"prompt":"Example question","options":["Option A","Option B"],"correctOption":0,"points":1}]');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [activeTest,setActiveTest]=useState<LearningItem|null>(null);
  const [answers,setAnswers]=useState<Record<string,number>>({});
  const [busyItem,setBusyItem]=useState("");
  const [completedIds,setCompletedIds]=useState<string[]>([]);

  useEffect(()=>{
    const choices=user.role==="student"?batches.filter(batch=>batch.enrolled):batches;
    if(!choices.some(batch=>batch.id===batchId))setBatchId(choices[0]?.id??"");
  },[batches,batchId,user.role]);

  useEffect(()=>{
    if(!batchId||kind==="live-classes") {setSubjects([]);return}
    apiRequest<{data:Subject[]}>(`/api/subjects?batchId=${encodeURIComponent(batchId)}`).then(result=>{
      setSubjects(result.data);
      if(!result.data.some(subject=>subject.id===subjectId))setSubjectId(result.data[0]?.id??"");
    }).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load subjects"));
  },[batchId,kind,subjectId]);

  useEffect(()=>{
    if(!batchId||(kind==="reels"&&!subjectId)){setItems([]);return}
    const query=kind==="reels"
      ?`?batchId=${encodeURIComponent(batchId)}&subjectId=${encodeURIComponent(subjectId)}`
      :`?batchId=${encodeURIComponent(batchId)}`;
    apiRequest<{data:LearningItem[]}>(`${settings.endpoint}${query}`).then(result=>setItems(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:`Could not load ${settings.title.toLowerCase()}`));
  },[kind,settings.endpoint,settings.title,batchId,subjectId]);

  async function createItem(event:FormEvent) {
    event.preventDefault();setLoading(true);setError("");setNotice("");
    try {
      let payload:Record<string,unknown>={title,batchId};
      if(kind!=="live-classes")payload.subjectId=subjectId;
      if(kind==="lectures")payload={...payload,chapter,videoUrl:resourceUrl};
      if(kind==="notes")payload={...payload,resourceUrl,type:"Resource"};
      if(kind==="reels")payload={...payload,description:chapter,sequenceNumber:Number(sequenceNumber),duration:Number(duration),thumbnail:resourceUrl,videoUrl:resourceUrl};
      if(kind==="tests") {
        let questions:unknown;
        try {questions=JSON.parse(questionsJson)} catch {throw new Error("Questions must be valid JSON")}
        payload={...payload,durationMinutes:Number(duration),questions};
      }
      if(kind==="live-classes")payload={...payload,startsAt:new Date(startsAt).toISOString(),meetingUrl:resourceUrl};
      const result=await apiRequest<{data:LearningItem}>(settings.endpoint,{method:"POST",body:JSON.stringify(payload)});
      setItems(current=>[...current,result.data]);setTitle("");setChapter("");setResourceUrl("");setFormOpen(false);
      setNotice(`${settings.title.slice(0,-1)} saved.`);
    } catch(failure) {setError(failure instanceof Error?failure.message:`Could not save ${settings.title.toLowerCase()}`)}
    finally {setLoading(false)}
  }

  async function submitTest(event:FormEvent) {
    event.preventDefault();
    if(!activeTest)return;
    setBusyItem(activeTest.id);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:{score:number;maxScore:number}}>(`/api/tests/${encodeURIComponent(activeTest.id)}/submit`,{method:"POST",body:JSON.stringify({answers})});
      setNotice(`Test submitted. Score: ${result.data.score} / ${result.data.maxScore}`);
      setActiveTest(null);setAnswers({});
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not submit test")}
    finally {setBusyItem("")}
  }

  async function markComplete(item:LearningItem) {
    setBusyItem(item.id);setError("");
    try {
      const seconds=kind==="reels"?(item.duration??0):0;
      await apiRequest(`${settings.endpoint}/${encodeURIComponent(item.id)}/progress`,{method:"POST",body:JSON.stringify({watchedSeconds:seconds,completed:true})});
      setCompletedIds(current=>current.includes(item.id)?current:[...current,item.id]);
      setNotice(`${item.title} marked complete.`);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not update learning progress")}
    finally {setBusyItem("")}
  }

  async function loadSubmissions(item:LearningItem) {
    setBusyItem(item.id);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:{studentId:string;score:number;maxScore:number}[]}>(`/api/tests/${encodeURIComponent(item.id)}/submissions`);
      setNotice(result.data.length?`${result.data.length} submission(s): ${result.data.map(row=>`${row.studentId.slice(0,8)} ${row.score}/${row.maxScore}`).join(" · ")}`:"No submissions yet.");
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not load submissions")}
    finally {setBusyItem("")}
  }

  function renderItem(item:LearningItem) {
    const subject=subjects.find(entry=>entry.id===item.subjectId)?.name;
    return <article className="workflow-card" key={item.id}>
      <div className="workflow-card-body"><h3>{item.title}</h3><p>{subject??item.chapter??item.teacher??""}</p>
        {kind==="lectures"&&item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noreferrer">Open lecture video</a>}
        {kind==="notes"&&item.resourceUrl&&<a href={item.resourceUrl} target="_blank" rel="noreferrer">Open resource</a>}
        {kind==="reels"&&<><p>{item.description}</p>{item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noreferrer">Open reel video</a>}</>}
        {kind==="live-classes"&&<><p>{item.startsAt?new Date(item.startsAt).toLocaleString():""}</p>{item.meetingUrl&&<a href={item.meetingUrl} target="_blank" rel="noreferrer">Join class</a>}</>}
        {kind==="tests"&&<p>{item.questionCount} questions · {item.durationMinutes} minutes</p>}
      </div>
      {kind==="tests"&&canManage&&<button className="outline-button" disabled={busyItem===item.id} onClick={()=>void loadSubmissions(item)}>View submissions</button>}
      {kind==="tests"&&user.role==="student"&&<button className="primary-button small" onClick={()=>{setActiveTest(item);setAnswers({})}}>Take test</button>}
      {(kind==="lectures"||kind==="reels")&&user.role==="student"&&<button className="outline-button" disabled={completedIds.includes(item.id)||busyItem===item.id} onClick={()=>void markComplete(item)}>{completedIds.includes(item.id)?"Completed":"Mark complete"}</button>}
    </article>;
  }

  return <>
    <PageHeader eyebrow={settings.eyebrow} title={settings.title} action={canManage?settings.action:undefined} onAction={()=>{setError("");setFormOpen(true)}}/>
    <div className="workflow-filters"><label>Batch<select value={batchId} onChange={event=>setBatchId(event.target.value)}><option value="">Select batch</option>{availableBatches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>{kind==="reels"&&<label>Subject<select value={subjectId} onChange={event=>setSubjectId(event.target.value)}><option value="">Select subject</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>}</div>
    {canManage&&formOpen&&<form className="settings-form create-account-form workflow-form" onSubmit={event=>void createItem(event)}>
      <h3>{settings.action}</h3>
      <label>Batch<select value={batchId} onChange={event=>setBatchId(event.target.value)} required><option value="">Select batch</option>{batches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>
      {kind!=="live-classes"&&<label>Subject<select value={subjectId} onChange={event=>setSubjectId(event.target.value)} required><option value="">Select subject</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select><small>Add a subject from My batches if none are listed.</small></label>}
      <label>Title<input value={title} onChange={event=>setTitle(event.target.value)} minLength={2} required/></label>
      {kind==="lectures"&&<><label>Chapter<input value={chapter} onChange={event=>setChapter(event.target.value)}/></label><label>Video URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label></>}
      {kind==="notes"&&<label>Resource URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label>}
      {kind==="reels"&&<><label>Description<input value={chapter} onChange={event=>setChapter(event.target.value)}/></label><label>Video URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label><label>Sequence number<input type="number" min="1" value={sequenceNumber} onChange={event=>setSequenceNumber(event.target.value)} required/></label><label>Duration (seconds)<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)} required/></label></>}
      {kind==="tests"&&<><label>Duration (minutes)<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)} required/></label><label>Questions (JSON)<textarea rows={7} value={questionsJson} onChange={event=>setQuestionsJson(event.target.value)} required/><small>Each question needs a prompt, options array, zero-based correctOption, and optional points.</small></label></>}
      {kind==="live-classes"&&<><label>Start time<input type="datetime-local" value={startsAt} onChange={event=>setStartsAt(event.target.value)} required/></label><label>Meeting URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label></>}
      {error&&<div className="form-error">{error}</div>}
      <div className="create-account-actions"><button className="primary-button small" disabled={loading||!batchId||(kind!=="live-classes"&&!subjectId)}>{loading?"Saving...":"Save"}</button><button type="button" className="outline-button" onClick={()=>setFormOpen(false)}>Cancel</button></div>
    </form>}
    {activeTest&&<form className="settings-form create-account-form workflow-form" onSubmit={event=>void submitTest(event)}><h3>{activeTest.title}</h3>{activeTest.questions?.map((question,index)=><fieldset className="test-question" key={question.id}><legend>{index+1}. {question.prompt}</legend>{question.options.map((option,optionIndex)=><label key={optionIndex}><input type="radio" name={question.id} checked={answers[question.id]===optionIndex} onChange={()=>setAnswers(current=>({...current,[question.id]:optionIndex}))}/>{option}</label>)}</fieldset>)}<button className="primary-button small" disabled={busyItem===activeTest.id}>{busyItem===activeTest.id?"Submitting...":"Submit test"}</button><button type="button" className="outline-button" onClick={()=>setActiveTest(null)}>Cancel</button></form>}
    {notice&&<div className="reset-notice success-notice">{notice}</div>}{error&&!formOpen&&<div className="form-error reset-notice">{error}</div>}
    <section className="workflow-list">{items.length?items.map(renderItem):<EmptyState message={canManage?`No ${settings.title.toLowerCase()} yet. Create the first one for an assigned batch.`:`No ${settings.title.toLowerCase()} are available in your enrolled batches.`}/>}</section>
  </>;
}

function UsersView({role}:{role:Role}) {
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
  const [teacherUsers,setTeacherUsers]=useState<{id:string;name:string;email:string;batches:string[];status:string;progress:string}[]>([]);
  const [message,setMessage]=useState("");
  const [resetLink,setResetLink]=useState("");
  const [error,setError]=useState("");
  const [busyUser,setBusyUser]=useState("");
  const [search,setSearch]=useState("");
  const [createOpen,setCreateOpen]=useState(false);
  const [creating,setCreating]=useState(false);
  const [newName,setNewName]=useState("");
  const [newEmail,setNewEmail]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [newRole,setNewRole]=useState<"student"|"teacher">("student");
  useEffect(()=>{
    if(role==="admin")apiRequest<{data:AdminUser[]}>("/api/admin/users").then(result=>setAdminUsers(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load users"));
    if(role==="teacher")apiRequest<{data:{id:string;name:string;email:string;batches:string[];status:string;progress:string}[]}>("/api/teacher/students").then(result=>setTeacherUsers(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load students"));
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
  async function toggleStatus(account:AdminUser) {
    setBusyUser(account.id);setError("");setMessage("");
    try {
      const status=account.status==="active"?"inactive":"active";
      const result=await apiRequest<{message:string;data:{status:string}}>(`/api/admin/users/${encodeURIComponent(account.id)}/status`,{method:"PATCH",body:JSON.stringify({status})});
      setAdminUsers(current=>current.map(user=>user.id===account.id?{...user,status:result.data.status}:user));
      setMessage(result.message);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not update account")}
    finally {setBusyUser("")}
  }
  const rows=role==="admin"
    ? adminUsers.map(user=>({...user,detail:`${user.role} · ${user.email}`,progress:""}))
    : teacherUsers.map(student=>({...student,detail:`${student.email} · ${student.batches.join(", ")}`,role:"student" as Role}));
  const filteredRows=rows.filter(row=>`${row.name} ${row.detail}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeader eyebrow={role==="admin"?"PLATFORM USERS":"STUDENT PERFORMANCE"} title={role==="admin"?"Students & teachers":"My students"} action={role==="admin"?"Create account":undefined} onAction={()=>setCreateOpen(true)}/>
    {role==="admin"&&createOpen&&<form className="settings-form create-account-form" onSubmit={event=>void createAccount(event)}>
      <h3>Create a student or teacher account</h3>
      <label>Full name<input autoComplete="name" value={newName} onChange={event=>setNewName(event.target.value)} minLength={2} required/></label>
      <label>Email address<input type="email" autoComplete="email" value={newEmail} onChange={event=>setNewEmail(event.target.value)} required/></label>
      <label>Account type<select value={newRole} onChange={event=>setNewRole(event.target.value==="teacher"?"teacher":"student")}><option value="student">Student</option><option value="teacher">Teacher</option></select></label>
      <label>Initial password<input type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)} minLength={10} required/><small>At least 10 characters. You can generate a reset link after creating the account.</small></label>
      <div className="create-account-actions"><button className="primary-button small" disabled={creating}>{creating?"Creating...":"Create account"}</button><button type="button" className="outline-button" onClick={()=>setCreateOpen(false)}>Cancel</button></div>
    </form>}
    <section className="table-panel">
      <div className="table-search"><Search size={16}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder={`Search ${role==="admin"?"users":"students"}...`}/></div>
      {error&&<div className="form-error reset-notice">{error}</div>}
      {message&&<div className="reset-notice success-notice">{message}{resetLink&&<div className="reset-link"><input aria-label="Password reset link" readOnly value={resetLink}/><button className="outline-button" onClick={()=>void navigator.clipboard.writeText(resetLink)}>Copy link</button></div>}</div>}
      {filteredRows.length===0&&!error?<EmptyState message={role==="admin"?"No matching user accounts.":"No students are assigned to your batches yet."}/>:filteredRows.map(row=><article className="user-row" key={row.id}>
        <span className="avatar">{row.name.split(" ").map(value=>value[0]).join("")}</span><div><h3>{row.name}</h3><p>{row.detail}</p></div>
        {role==="teacher"&&<div className="student-progress">{row.progress}<div className="progress-line"><i style={{width:row.progress}}/></div></div>}
        <span className={`status-pill ${row.status.toLowerCase()==="active"?"paid":"missed"}`}>{row.status}</span>
        {role==="admin"&&<div className="user-actions"><button className="outline-button" disabled={busyUser===row.id} onClick={()=>void toggleStatus(row)}>{row.status==="active"?"Deactivate":"Activate"}</button><button className="outline-button" disabled={busyUser===row.id} onClick={()=>void generateResetLink(row)}>{busyUser===row.id?"Working...":"Reset password"}</button></div>}
      </article>)}
    </section>
  </>;
}

function PaymentsView({role}:{role:Role}) {
  const [payments,setPayments]=useState<{id:string;amount:number;status:string;createdAt:string;batchId:string}[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{apiRequest<{data:typeof payments}>("/api/payments").then(result=>setPayments(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load payments"))},[]);
  const paidTotal=payments.filter(payment=>payment.status==="paid").reduce((total,payment)=>total+payment.amount,0);
  return <><PageHeader eyebrow={role==="admin"?"FINANCE REPORT":"FEE MANAGEMENT"} title="Payments"/>{error&&<div className="form-error">{error}</div>}{role==="admin"&&<section className="stats-grid"><article><div><small>Collected payments</small><strong>₹{paidTotal}</strong></div></article><article><div><small>Transactions</small><strong>{payments.length}</strong></div></article></section>}<section className="table-panel">{payments.length?payments.map(payment=><article className="payment-row" key={payment.id}><div><h3>Batch {payment.batchId}</h3><p>{new Date(payment.createdAt).toLocaleString()}</p></div><strong>₹{payment.amount}</strong><span className={`status-pill ${payment.status==="paid"?"paid":"missed"}`}>{payment.status}</span></article>):!error&&<EmptyState message="No payment records yet. Paid batch checkouts will appear here."/ >}</section></>;
}

function NotificationsView({role}:{role:Role}) {
  const [items,setItems]=useState<{id:string;title:string;message:string;createdAt:string;read:boolean}[]>([]);
  const [title,setTitle]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  async function load() {
    try {const result=await apiRequest<{data:typeof items}>("/api/notifications");setItems(result.data)}
    catch(failure) {setError(failure instanceof Error?failure.message:"Could not load notifications")}
  }
  useEffect(()=>{void load()},[]);
  async function send(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      const result=await apiRequest<{message:string}>("/api/notifications",{method:"POST",body:JSON.stringify({title,message})});
      setNotice(result.message);setTitle("");setMessage("");
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not send notification")}
    finally {setBusy(false)}
  }
  async function markRead(id:string) {
    try {
      await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`,{method:"POST",body:JSON.stringify({})});
      setItems(current=>current.map(item=>item.id===id?{...item,read:true}:item));
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not update notification")}
  }
  return <>
    <PageHeader eyebrow="UPDATES" title="Notifications"/>
    {role==="admin"&&<form className="settings-form create-account-form workflow-form" onSubmit={event=>void send(event)}><h3>Send announcement to all active users</h3><label>Title<input value={title} onChange={event=>setTitle(event.target.value)} minLength={2} required/></label><label>Message<textarea rows={4} value={message} onChange={event=>setMessage(event.target.value)} minLength={2} required/></label><button className="primary-button small" disabled={busy}>{busy?"Sending...":"Send notification"}</button></form>}
    {error&&<div className="form-error reset-notice">{error}</div>}{notice&&<div className="reset-notice success-notice">{notice}</div>}
    <section className="notification-list">{items.length?items.map(item=><article className="notification-card" key={item.id}><div><h3>{item.title}</h3><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>{!item.read&&<button className="outline-button" onClick={()=>void markRead(item.id)}>Mark read</button>}</article>):<EmptyState message="No notifications."/ >}</section>
  </>;
}

function SettingsView({user,onSaved}:{user:User;onSaved:(user:User)=>void}) {
  const [name,setName]=useState(user.name);
  const [email,setEmail]=useState(user.email);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  async function submit(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:User}>("/api/auth/me",{method:"PUT",body:JSON.stringify({name,email})});
      onSaved(result.data);setNotice("Profile updated.");
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not update profile")}
    finally {setBusy(false)}
  }
  return <><PageHeader eyebrow="ACCOUNT" title="Profile & settings"/><section className="settings-grid"><article className="settings-profile"><span className="profile-large">{user.avatar}</span><h2>{user.name}</h2><p>{user.email}</p><span className="role-pill">{user.role}</span></article><form className="settings-form" onSubmit={event=>void submit(event)}><h3>Profile information</h3><label>Full name<input autoComplete="name" value={name} onChange={event=>setName(event.target.value)} minLength={2} required/></label><label>Email<input type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} required/></label>{error&&<div className="form-error">{error}</div>}{notice&&<div className="success-notice">{notice}</div>}<button className="primary-button small" disabled={busy}>{busy?"Saving...":"Save profile"}</button></form></section></>;
}

function ReportsView() {
  const [report,setReport]=useState<{role:string;stats:Record<string,number>}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{apiRequest<{role:string;stats:Record<string,number>}>("/api/dashboard").then(setReport).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load reports"))},[]);
  return <><PageHeader eyebrow="ANALYTICS" title="Reports & analytics"/>{error&&<div className="form-error">{error}</div>}{report&&<section className="stats-grid">{Object.entries(report.stats).map(([name,value])=><article key={name}><div><small>{name.replace(/[A-Z]/g," $&")}</small><strong>{value}</strong></div></article>)}</section>}</>;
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
      case "My batches": return <BatchesView batches={batches} user={activeUser} loadError={batchLoadError} onCreated={batch=>{setBatchLoadError("");setBatches(current=>[...current,batch])}} onEnrolled={batchId=>setBatches(current=>current.map(batch=>batch.id===batchId?{...batch,enrolled:true}:batch))}/>;
      case "Lectures": return <ContentView kind="lectures" user={activeUser} batches={batches}/>;
      case "Reels": return <ContentView kind="reels" user={activeUser} batches={batches}/>;
      case "Tests": return <ContentView kind="tests" user={activeUser} batches={batches}/>;
      case "Notes": return <ContentView kind="notes" user={activeUser} batches={batches}/>;
      case "Live classes": return <ContentView kind="live-classes" user={activeUser} batches={batches}/>;
      case "Payments": return <PaymentsView role={activeUser.role}/>;
      case "My students": case "Students & teachers": return <UsersView role={activeUser.role}/>;
      case "Notifications": return <NotificationsView role={activeUser.role}/>;
      case "Reports": return <ReportsView/>;
      case "Settings": case "Profile": return <SettingsView user={activeUser} onSaved={updated=>{localStorage.setItem("masterpoint_user",JSON.stringify(updated));setUser(updated)}}/>;
      default: return <Overview user={activeUser} batches={batches} setActiveNav={setActiveNav} loadError={batchLoadError}/>;
    }
  }
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div><nav>{roleNav.map(item=>{const Icon=item.icon;return <button className={activeNav===item.label?"active":""} key={item.label} onClick={()=>setActiveNav(item.label)}><Icon size={19}/><span>{item.label}</span></button>})}</nav><div className="sidebar-bottom"><button onClick={()=>setActiveNav("Settings")}><Settings size={19}/><span>Settings</span></button></div></aside><main className="main-content"><header className="topbar"><div className="search"><Search size={18}/><input aria-label="Search" placeholder="Search classes, subjects..."/></div><div className="top-actions"><button className="icon-button" aria-label="Notifications" onClick={()=>setActiveNav("Notifications")}><Bell size={20}/><i/></button><button className="profile-button" onClick={()=>setActiveNav("Profile")}><span className="avatar">{activeUser.avatar}</span><span><strong>{activeUser.name}</strong><small>{activeUser.role}</small></span></button><button className="logout-button" onClick={logout} aria-label="Log out"><LogOut size={18}/><span>Log out</span></button></div></header><div className="dashboard">{renderModule()}</div></main></div>;
}

export default App;
