import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bell, CheckCircle2, ChevronRight, CirclePlay, ClipboardCheck, Clock3, FileText, GraduationCap,
  LayoutDashboard, Library, LockKeyhole, LogOut, Play, Radio, Search, Settings,
  Trash2,
  Trophy, Users, WalletCards,
} from "lucide-react";
import { apiRequest } from "./api";
import "./App.css";

type Role = "student" | "parent" | "teacher" | "admin";
type User = { id: string; name: string; email: string; role: Role; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; status: string; students: number; progress: number; accent: string; nextClass: string; enrolled?:boolean };
type Subject={id:string;name:string;batchId:string};
type TestQuestionReview={questionId:string;prompt:string;selectedOption?:number;selectedAnswer?:string;correctOption:number;correctAnswer:string;correct:boolean;explanation:string};
type TestResult={testId:string;score:number;maxScore:number;submittedAt:string;attemptNumber:number;attemptsRemaining:number;questionResults:TestQuestionReview[]};
type SubmissionView=TestResult & {id:string;studentId:string;studentName:string;submittedAt:string};
type LearningItem={id:string;title:string;batchId:string;subjectId?:string;chapter?:string;videoUrl?:string;resourceUrl?:string;thumbnail?:string;description?:string;duration?:number;sequenceNumber?:number;serialNumber?:number;startsAt?:string;startAt?:string;endAt?:string;meetingUrl?:string;teacher?:string;questionCount?:number;durationMinutes?:number;attemptsUsed?:number;attemptsRemaining?:number;questions?:{id:string;prompt:string;options:string[];points:number;correctOption?:number;explanation?:string}[]};
type LectureProgress={kind:"lecture";lectureId:string;watchedSeconds:number;completed:boolean};
type AttendanceSession={inAt:string;outAt?:string;durationSeconds:number};
type AttendanceRow={id?:string;studentId:string;name:string;parentName?:string;status:"present"|"out";date?:string;batchId?:string;marked?:boolean;updatedAt?:string;sessions?:AttendanceSession[];totalPresentSeconds?:number};
type MarkRow={id:string;studentId:string;studentName:string;testId:string;testName:string;batchId:string;score:number;maxScore:number;submittedAt:string};

const initialAttendanceClock=Date.now();

function localDateKey():string {
  const date=new Date();
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function formatAttendanceDuration(seconds:number):string {
  const totalSeconds=Math.floor(Math.max(0,seconds));
  if(totalSeconds<60)return `${totalSeconds}s`;
  const totalMinutes=Math.floor(totalSeconds/60);
  const hours=Math.floor(totalMinutes/60);
  const minutes=totalMinutes%60;
  return hours?`${hours}h ${minutes}m`:`${minutes}m`;
}

function formatTestTime(seconds:number):string {
  const totalSeconds=Math.max(0,seconds);
  const hours=Math.floor(totalSeconds/3600);
  const minutes=Math.floor((totalSeconds%3600)/60);
  const remainingSeconds=totalSeconds%60;
  return hours
    ? `${String(hours).padStart(2,"0")}:${String(minutes).padStart(2,"0")}:${String(remainingSeconds).padStart(2,"0")}`
    : `${String(minutes).padStart(2,"0")}:${String(remainingSeconds).padStart(2,"0")}`;
}

function currentAttendanceDuration(row:AttendanceRow,now:number):number {
  const total=row.totalPresentSeconds??0;
  if(row.status!=="present"||row.date!==localDateKey())return total;
  const openSession=[...(row.sessions??[])].reverse().find(session=>!session.outAt);
  if(!openSession)return total;
  return total-openSession.durationSeconds+Math.max(0,Math.floor((now-Date.parse(openSession.inAt))/1000));
}

function formatAttendanceTime(value:string):string {
  return new Date(value).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
}

function escapeReportHtml(value:string):string {
  return value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]??char));
}

function createTestReportHtml(title:string,submission:Pick<SubmissionView,"attemptNumber"|"score"|"maxScore"|"submittedAt"|"questionResults">):string {
  const questions=submission.questionResults.map((question,index)=>`
    <article class="question ${question.correct?"correct":"incorrect"}">
      <h2>${index+1}. ${escapeReportHtml(question.prompt)}</h2>
      <p class="status">${question.correct?"Correct":"Incorrect"}</p>
      <p><strong>Your answer:</strong> ${escapeReportHtml(question.selectedAnswer??"Not answered")}</p>
      <p><strong>Correct answer:</strong> ${escapeReportHtml(question.correctAnswer)}</p>
      ${question.explanation?`<p><strong>Explanation:</strong> ${escapeReportHtml(question.explanation)}</p>`:""}
    </article>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeReportHtml(title)} - Attempt ${submission.attemptNumber}</title>
    <style>
      body{font:14px Arial,sans-serif;color:#202336;max-width:800px;margin:32px auto;padding:0 20px}
      h1{font-size:24px}.summary{color:#55596a;margin-bottom:24px}
      .question{position:relative;padding:14px 16px;margin:12px 0;border:1px solid #ddd;border-left:5px solid #bd4d59;border-radius:8px;break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;mso-pagination:widow-orphan}
      .question.correct{border-left-color:#438759}.question h2{font-size:16px;margin:0 90px 12px 0;break-after:avoid;page-break-after:avoid}
      .question p{line-height:1.5;orphans:3;widows:3}.status{position:absolute;right:14px;top:3px;font-weight:bold}
      .correct .status{color:#438759}.incorrect .status{color:#b44751}
      @media print{body{margin:0 auto}.question{break-inside:avoid;page-break-inside:avoid}h1,.summary{break-after:avoid;page-break-after:avoid}}
    </style></head>
    <body><h1>${escapeReportHtml(title)}</h1><p class="summary">Attempt ${submission.attemptNumber} · Score ${submission.score} / ${submission.maxScore} · Submitted ${escapeReportHtml(new Date(submission.submittedAt).toLocaleString())}</p>${questions}</body></html>`;
}

function downloadTestReport(title:string,submission:Pick<SubmissionView,"attemptNumber"|"score"|"maxScore"|"submittedAt"|"questionResults">,format:"pdf"|"word",preopenedWindow?:Window|null):void {
  const html=createTestReportHtml(title,submission);
  const filename=`${title.replace(/[^a-z0-9-_]+/gi,"-")}-attempt-${submission.attemptNumber}`;
  if(format==="word"){
    const url=URL.createObjectURL(new Blob([html],{type:"application/msword"}));
    const link=document.createElement("a");
    link.href=url;
    link.download=`${filename}.doc`;
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    return;
  }
  const printWindow=preopenedWindow===undefined?window.open("","_blank"):preopenedWindow;
  if(!printWindow)throw new Error("Allow pop-ups to save the report as a PDF.");
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(()=>printWindow.print(),250);
}

function dateTimeInputValue(value?:string):string {
  if(!value)return "";
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return "";
  date.setMinutes(date.getMinutes()-date.getTimezoneOffset());
  return date.toISOString().slice(0,16);
}

function getDrivePreviewUrl(url:string):string|undefined {
  try {
    const parsed=new URL(url);
    if(parsed.hostname!=="drive.google.com")return undefined;
    const fileId=parsed.pathname.match(/\/file\/d\/([^/]+)/)?.[1]??parsed.searchParams.get("id");
    return fileId?`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`:undefined;
  } catch {
    return undefined;
  }
}

function getYouTubeEmbedUrl(url:string):string|undefined {
  try {
    const parsed=new URL(url);
    const host=parsed.hostname.toLowerCase();
    if(host==="youtu.be"){
      const videoId=parsed.pathname.split("/").filter(Boolean)[0];
      return videoId&&/^[\w-]{11}$/.test(videoId)?`https://www.youtube-nocookie.com/embed/${videoId}`:undefined;
    }
    if(host!=="youtube.com"&&!host.endsWith(".youtube.com")&&host!=="youtube-nocookie.com"&&!host.endsWith(".youtube-nocookie.com"))return undefined;
    const videoId=parsed.searchParams.get("v")
      ??parsed.pathname.match(/^\/(?:live|embed|shorts|v)\/([\w-]{11})(?:\/|$)/)?.[1];
    return videoId&&/^[\w-]{11}$/.test(videoId)?`https://www.youtube-nocookie.com/embed/${videoId}`:undefined;
  } catch {
    return undefined;
  }
}

function isYouTubeUrl(url:string):boolean {
  try {
    const host=new URL(url).hostname.toLowerCase();
    return host==="youtu.be"||host==="youtube.com"||host.endsWith(".youtube.com")||host==="youtube-nocookie.com"||host.endsWith(".youtube-nocookie.com");
  } catch {
    return false;
  }
}

function isDirectVideoUrl(url:string):boolean {
  try {
    return /\.(mp4|webm|ogv|ogg)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function uniqueSubjectsByName(items:Subject[]):Subject[] {
  const seen=new Set<string>();
  return items.filter(subject=>{
    const key=subject.name.trim().toLowerCase();
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  });
}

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
  const [availableSubjects,setAvailableSubjects]=useState<Subject[]>([]);
  const [subjectNames,setSubjectNames]=useState("");
  const [reuseSubjectIds,setReuseSubjectIds]=useState<string[]>([]);
  const [adding,setAdding]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [open,setOpen]=useState(false);
  const canAccess=user.role!=="student"||batch.enrolled;
  useEffect(()=>{
    if(!canAccess)return;
    Promise.all([
      apiRequest<{data:Subject[]}>(`/api/subjects?batchId=${encodeURIComponent(batch.id)}`),
      user.role==="student"?Promise.resolve({data:[] as Subject[]}):apiRequest<{data:Subject[]}>("/api/subjects"),
    ]).then(([batchResult,catalogResult])=>{
      const currentSubjects=uniqueSubjectsByName(batchResult.data);
      const currentNames=new Set(currentSubjects.map(subject=>subject.name.trim().toLowerCase()));
      setSubjects(currentSubjects);
      setAvailableSubjects(uniqueSubjectsByName(catalogResult.data.filter(subject=>
        subject.batchId!==batch.id&&!currentNames.has(subject.name.trim().toLowerCase()),
      )));
      setError("");
    }).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load subjects"));
  },[batch.id,canAccess,user.role]);
  async function createSubjects(event:FormEvent) {
    event.preventDefault();
    const names=subjectNames.split(/[\n,;]+/).map(name=>name.trim()).filter(Boolean);
    if(!names.length&&!reuseSubjectIds.length){setError("Enter subject names or choose existing subjects.");return}
    setAdding(true);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:Subject[];skipped:string[]}>("/api/subjects/bulk",{
        method:"POST",
        body:JSON.stringify({batchId:batch.id,names,reuseSubjectIds}),
      });
      setSubjects(current=>uniqueSubjectsByName([...current,...result.data]));
      setSubjectNames("");setReuseSubjectIds([]);setOpen(false);
      setNotice(result.data.length
        ?`Added ${result.data.length} subject${result.data.length===1?"":"s"}${result.skipped.length?`; already in this batch: ${result.skipped.join(", ")}`:""}.`
        :`All selected subjects already exist in this batch: ${result.skipped.join(", ")}.`);
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not add subjects")}
    finally {setAdding(false)}
  }
  if(!canAccess)return <p className="muted">Enroll in this batch to access subjects and course materials.</p>;
  return <div className="batch-subjects">
    <div className="batch-subjects-heading"><strong>Subjects</strong>{(user.role==="teacher"||user.role==="admin")&&<button className="text-button" onClick={()=>setOpen(value=>!value)}>{open?"Cancel":"Add subject"}</button>}</div>
    {open&&<form className="inline-form" onSubmit={event=>void createSubjects(event)}>
      <label className="subject-bulk-label">New subjects <small>Enter one per line, or separate with commas.</small><textarea aria-label="New subject names" placeholder={"Mathematics\nScience"} value={subjectNames} onChange={event=>setSubjectNames(event.target.value)} rows={3}/></label>
      <fieldset className="subject-reuse-list"><legend>Reuse an existing subject</legend>{availableSubjects.length?availableSubjects.map(subject=><label key={subject.id}><input type="checkbox" checked={reuseSubjectIds.includes(subject.id)} onChange={event=>setReuseSubjectIds(current=>event.target.checked?[...current,subject.id]:current.filter(id=>id!==subject.id))}/>{subject.name} <small>from another batch</small></label>):<small>No other subjects available to reuse.</small>}</fieldset>
      <button className="outline-button" disabled={adding}>{adding?"Adding...":"Add subjects"}</button>
    </form>}
    {error&&<div className="form-error">{error}</div>}
    {notice&&<div className="success-notice">{notice}</div>}
    {subjects.length?<ul>{subjects.map(subject=><li key={subject.id}>{subject.name}</li>)}</ul>:<small>No subjects added yet.</small>}
  </div>;
}

type AdminUser={id:string;name:string;email:string;role:Role;status:string;parentId?:string;parentName?:string};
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
    <section className="module-grid">{loadError?<EmptyState message={`Could not load batches: ${loadError}`}/>:batches.length?batches.map(batch=><article className="course-card" key={batch.id}><div className={`course-cover ${batch.accent}`}><span>{batch.name}</span></div><div className="course-body"><div className="batch-title"><h3>{batch.name}</h3><span className={batch.type}>{batch.type}</span></div><p>{batch.description}</p><div className="course-facts"><span><Users size={15}/>{batch.students} students</span><span>{batch.fee?`₹${batch.fee}`:"Free"}</span></div>{user.role==="student"&&!batch.enrolled&&<button className="primary-button small" disabled={busyBatch===batch.id} onClick={()=>void enroll(batch)}>{busyBatch===batch.id?"Please wait...":batch.type==="free"?"Enroll free":`Pay ₹${batch.fee} and enroll`}</button>}{user.role==="student"&&batch.enrolled&&<span className="status-pill paid">Enrolled</span>}{user.role==="admin"&&<div className="inline-form"><select aria-label={`Assign a user to ${batch.name}`} value={selectedUsers[batch.id]??""} onChange={event=>setSelectedUsers(current=>({...current,[batch.id]:event.target.value}))}><option value="">Assign student or teacher...</option>{adminUsers.filter(account=>account.role==="student"||account.role==="teacher").map(account=><option key={account.id} value={account.id}>{account.name} · {account.role}</option>)}</select><button className="outline-button" disabled={!selectedUsers[batch.id]||busyBatch===batch.id} onClick={()=>void assignUser(batch)}>{busyBatch===batch.id?"Assigning...":"Assign"}</button></div>}<BatchSubjects batch={batch} user={user}/><div className="progress-line"><i style={{width:`${batch.progress}%`}}/></div></div></article>):<EmptyState message="No batches are available yet." />}</section>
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
  const canManage=user.role==="teacher"||user.role==="admin";
  const availableBatches=user.role==="student"?batches.filter(batch=>batch.enrolled):batches;
  const [items,setItems]=useState<LearningItem[]>([]);
  const [subjects,setSubjects]=useState<Subject[]>([]);
  const [batchId,setBatchId]=useState(availableBatches[0]?.id??"");
  const [subjectId,setSubjectId]=useState("");
  const [formOpen,setFormOpen]=useState(false);
  const [editingItem,setEditingItem]=useState<LearningItem|null>(null);
  const [title,setTitle]=useState("");
  const [chapter,setChapter]=useState("");
  const [resourceUrl,setResourceUrl]=useState("");
  const [startsAt,setStartsAt]=useState("");
  const [testStartAt,setTestStartAt]=useState("");
  const [testEndAt,setTestEndAt]=useState("");
  const [duration,setDuration]=useState("30");
  const [sequenceNumber,setSequenceNumber]=useState("1");
  const [questionsJson,setQuestionsJson]=useState('[{"prompt":"Example question","options":["Option A","Option B"],"correctOption":0,"points":1,"explanation":"Explain why the correct option is right."}]');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [activeTest,setActiveTest]=useState<LearningItem|null>(null);
  const [testDeadlineAt,setTestDeadlineAt]=useState<number|null>(null);
  const [testSecondsRemaining,setTestSecondsRemaining]=useState(0);
  const [liveClassClock,setLiveClassClock]=useState(()=>Date.now());
  const [answers,setAnswers]=useState<Record<string,number>>({});
  const [testResult,setTestResult]=useState<{title:string;result:TestResult}|null>(null);
  const [studentReport,setStudentReport]=useState<{title:string;submissions:SubmissionView[]}|null>(null);
  const [submissionReport,setSubmissionReport]=useState<{title:string;submissions:SubmissionView[]}|null>(null);
  const [expandedSubmissionId,setExpandedSubmissionId]=useState("");
  const [testAlert,setTestAlert]=useState<{title:string;message:string}|null>(null);
  const [busyItem,setBusyItem]=useState("");
  const [completedIds,setCompletedIds]=useState<string[]>([]);
  const [lectureProgress,setLectureProgress]=useState<Record<string,LectureProgress>>({});
  const [activeLectureId,setActiveLectureId]=useState("");
  const [lectureSaving,setLectureSaving]=useState(false);
  const lastProgressSave=useRef(0);
  const lectureResumePositions=useRef<Record<string,number>>({});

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
    if(!activeTest||testDeadlineAt===null)return;
    const interval=window.setInterval(
      ()=>setTestSecondsRemaining(Math.max(0,Math.ceil((testDeadlineAt-Date.now())/1000))),
      1000,
    );
    return ()=>window.clearInterval(interval);
  },[activeTest,testDeadlineAt]);

  useEffect(()=>{
    const interval=window.setInterval(()=>setLiveClassClock(Date.now()),30_000);
    return ()=>window.clearInterval(interval);
  },[]);

  useEffect(()=>{
    if(!batchId||(kind==="reels"&&!subjectId)){setItems([]);return}
    const query=kind==="reels"
      ?`?batchId=${encodeURIComponent(batchId)}&subjectId=${encodeURIComponent(subjectId)}`
      :`?batchId=${encodeURIComponent(batchId)}`;
    Promise.all([
      apiRequest<{data:LearningItem[]}>(`${settings.endpoint}${query}`),
      kind==="lectures"&&user.role==="student"
        ?        apiRequest<{data:{kind:string;lectureId?:string;watchedSeconds?:number;completed?:boolean}[]}>("/api/progress")
          :Promise.resolve({data:[] as {kind:string;lectureId?:string;watchedSeconds?:number;completed?:boolean}[]}),
    ]).then(([result,progressResult])=>{
      const sortedItems=kind==="lectures"
        ?[...result.data].sort((a,b)=>(a.serialNumber??0)-(b.serialNumber??0)||a.title.localeCompare(b.title))
        :kind==="live-classes"
          ?[...result.data].sort((a,b)=>{
            const aEnd=Date.parse(a.startsAt??"")+(a.durationMinutes??60)*60_000;
            const bEnd=Date.parse(b.startsAt??"")+(b.durationMinutes??60)*60_000;
            return Number(aEnd<=Date.now())-Number(bEnd<=Date.now())||Date.parse(a.startsAt??"")-Date.parse(b.startsAt??"");
          })
          :result.data;
      setItems(sortedItems);
      if(kind==="lectures"&&user.role==="student"){
        const progressById=Object.fromEntries(progressResult.data
          .filter((record):record is LectureProgress=>record.kind==="lecture"&&typeof record.lectureId==="string")
          .map(record=>[record.lectureId,record]));
        setLectureProgress(progressById);
        const firstIncomplete=sortedItems.find(item=>!progressById[item.id]?.completed);
        setActiveLectureId(current=>current&&sortedItems.some(item=>item.id===current)
          ?current
          :firstIncomplete?.id??sortedItems[0]?.id??"");
      }
    }).catch(failure=>setError(failure instanceof Error?failure.message:`Could not load ${settings.title.toLowerCase()}`));
  },[kind,settings.endpoint,settings.title,batchId,subjectId,user.role]);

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
        payload={
          ...payload,durationMinutes:Number(duration),questions,
          startAt:testStartAt?new Date(testStartAt).toISOString():null,
          endAt:testEndAt?new Date(testEndAt).toISOString():null,
        };
      }
      if(kind==="live-classes")payload={...payload,startsAt:new Date(startsAt).toISOString(),durationMinutes:Number(duration),meetingUrl:resourceUrl};
      const result=await apiRequest<{data:LearningItem;submissionsReset?:boolean}>(
        editingItem?`${settings.endpoint}/${encodeURIComponent(editingItem.id)}`:settings.endpoint,
        {method:editingItem?"PATCH":"POST",body:JSON.stringify(payload)},
      );
      setItems(current=>editingItem
        ?current.map(item=>item.id===result.data.id?result.data:item)
        :[...current,result.data]);
      setTitle("");setChapter("");setResourceUrl("");setFormOpen(false);
      setEditingItem(null);
      setTestStartAt("");setTestEndAt("");
      setNotice(editingItem
        ?`Changes saved.${result.submissionsReset?" Existing test submissions were cleared because its questions changed.":""}`
        :kind==="live-classes"?"Live class scheduled.":`${settings.title.slice(0,-1)} saved.`);
    } catch(failure) {setError(failure instanceof Error?failure.message:`Could not save ${settings.title.toLowerCase()}`)}
    finally {setLoading(false)}
  }

  function editItem(item:LearningItem) {
    setError("");setNotice("");setEditingItem(item);setFormOpen(true);
    setBatchId(item.batchId);setSubjectId(item.subjectId??"");
    setTitle(item.title);setChapter(item.description??item.chapter??"");
    setResourceUrl(item.videoUrl??item.resourceUrl??item.meetingUrl??"");
    setStartsAt(dateTimeInputValue(item.startsAt));
    setDuration(String(item.durationMinutes??item.duration??(kind==="live-classes"?60:30)));
    setSequenceNumber(String(item.sequenceNumber??1));
    setTestStartAt(dateTimeInputValue(item.startAt));
    setTestEndAt(dateTimeInputValue(item.endAt));
    setQuestionsJson(item.questions
      ?JSON.stringify(item.questions.map(question=>({
        id:question.id,prompt:question.prompt,options:question.options,
        correctOption:question.correctOption??0,points:question.points,explanation:question.explanation??"",
      })),null,2)
      :'[{"prompt":"Example question","options":["Option A","Option B"],"correctOption":0,"points":1,"explanation":"Explain why the correct option is right."}]');
  }

  function openCreateForm() {
    setEditingItem(null);setFormOpen(true);setError("");setNotice("");
    setTitle("");setChapter("");setResourceUrl("");setStartsAt("");
    setDuration(kind==="live-classes"?"60":"30");setSequenceNumber("1");setTestStartAt("");setTestEndAt("");
    setQuestionsJson('[{"prompt":"Example question","options":["Option A","Option B"],"correctOption":0,"points":1,"explanation":"Explain why the correct option is right."}]');
  }

  function openTest(item:LearningItem) {
    if((item.attemptsRemaining??3)<=0){
      setTestAlert({title:"No attempts remaining",message:"You have used all 3 attempts for this test."});
      return;
    }
    const now=Date.now();
    if(item.startAt&&now<Date.parse(item.startAt)){
      setTestAlert({title:"Test not open yet",message:`This test opens on ${new Date(item.startAt).toLocaleString()}`});
      return;
    }
    if(item.endAt&&now>=Date.parse(item.endAt)){
      setTestAlert({title:"Test closed",message:"The scheduled end time has passed, so you can no longer start or submit this test. You can still review and download your previous attempts."});
      return;
    }
    const deadlineAt=now+(item.durationMinutes??30)*60_000;
    setTestDeadlineAt(deadlineAt);setTestSecondsRemaining(Math.ceil((deadlineAt-now)/1000));
    setError("");setTestAlert(null);setTestResult(null);setStudentReport(null);setActiveTest(item);setAnswers({});
  }

  async function submitTest(event:FormEvent) {
    event.preventDefault();
    if(!activeTest)return;
    setBusyItem(activeTest.id);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:TestResult}>(`/api/tests/${encodeURIComponent(activeTest.id)}/submit`,{method:"POST",body:JSON.stringify({answers})});
      setTestResult({title:activeTest.title,result:result.data});
      setItems(current=>current.map(item=>item.id===activeTest.id?{
        ...item,attemptsUsed:(item.attemptsUsed??0)+1,attemptsRemaining:result.data.attemptsRemaining,
      }:item));
      setNotice(`Test submitted. Score: ${result.data.score} / ${result.data.maxScore}. ${result.data.attemptsRemaining} attempt${result.data.attemptsRemaining===1?"":"s"} remaining.`);
      setActiveTest(null);setTestDeadlineAt(null);setAnswers({});
    } catch(failure) {
      setTestAlert({title:"Could not submit test",message:failure instanceof Error?failure.message:"Please try submitting again."});
    }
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

  async function saveLectureProgress(item:LearningItem,watchedSeconds:number,completed=false) {
    setLectureSaving(true);
    setError("");
    try {
      const result=await apiRequest<{data:LectureProgress}>(`/api/lectures/${encodeURIComponent(item.id)}/progress`,{
        method:"POST",
        body:JSON.stringify({watchedSeconds:Math.floor(watchedSeconds),completed}),
      });
      setLectureProgress(current=>({...current,[item.id]:result.data}));
      if(completed){
        const index=items.findIndex(lecture=>lecture.id===item.id);
        const nextLecture=items.slice(index+1).find(lecture=>!lectureProgress[lecture.id]?.completed);
        setNotice(nextLecture
          ?`Completed "${item.title}". Next up: ${nextLecture.title}.`
          :`You completed "${item.title}". This is the last lecture in this batch.`);
        if(nextLecture)setActiveLectureId(nextLecture.id);
      }
    } catch(failure) {
      setError(failure instanceof Error?failure.message:"Could not save lecture progress");
    } finally {
      setLectureSaving(false);
    }
  }

  function trackLecturePlayback(item:LearningItem,currentTime:number) {
    if(Date.now()-lastProgressSave.current<10000)return;
    lastProgressSave.current=Date.now();
    void saveLectureProgress(item,currentTime);
  }

  function finishLectureVideo(item:LearningItem,video:HTMLVideoElement) {
    const alreadyWatched=lectureResumePositions.current[item.id]??0;
    let playedSeconds=0;
    for(let index=0;index<video.played.length;index+=1){
      playedSeconds+=video.played.end(index)-video.played.start(index);
    }
    if(Number.isFinite(video.duration)&&video.duration>0&&alreadyWatched+playedSeconds<video.duration*0.9){
      void saveLectureProgress(item,video.currentTime);
      setError("Watch at least 90% of the video before completing this lecture.");
      return;
    }
    void saveLectureProgress(item,video.currentTime,true);
  }

  async function loadSubmissions(item:LearningItem) {
    setBusyItem(item.id);setError("");setNotice("");setSubmissionReport(null);setExpandedSubmissionId("");
    try {
      const result=await apiRequest<{data:SubmissionView[]}>(`/api/tests/${encodeURIComponent(item.id)}/submissions`);
      setSubmissionReport({title:item.title,submissions:result.data});
      if(!result.data.length)setNotice("No submissions yet.");
    } catch(failure) {setError(failure instanceof Error?failure.message:"Could not load submissions")}
    finally {setBusyItem("")}
  }

  async function loadMySubmissions(item:LearningItem) {
    setBusyItem(item.id);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:SubmissionView[]}>(`/api/tests/${encodeURIComponent(item.id)}/my-submissions`);
      setStudentReport({title:item.title,submissions:result.data});
    } catch(failure) {
      setError(failure instanceof Error?failure.message:"Could not load your test results");
    } finally {
      setBusyItem("");
    }
  }

  function exportAttempt(title:string,submission:Pick<SubmissionView,"attemptNumber"|"score"|"maxScore"|"submittedAt"|"questionResults">,format:"pdf"|"word") {
    setError("");
    try {
      downloadTestReport(title,submission,format);
    } catch(failure) {
      setTestAlert({title:"Could not export review",message:failure instanceof Error?failure.message:"Could not export the test review"});
    }
  }

  async function downloadLatestAttempt(item:LearningItem,format:"pdf"|"word") {
    const printWindow=format==="pdf"?window.open("about:blank","_blank"):undefined;
    if(format==="pdf"&&!printWindow){
      setTestAlert({title:"Pop-up blocked",message:"Allow pop-ups for this site to save your review as a PDF."});
      return;
    }
    setBusyItem(item.id);setError("");
    try {
      const result=await apiRequest<{data:SubmissionView[]}>(`/api/tests/${encodeURIComponent(item.id)}/my-submissions`);
      const latest=result.data[result.data.length-1];
      if(!latest){
        printWindow?.close();
        setTestAlert({title:"No submitted attempt",message:"Submit an attempt first; downloads are available for completed attempts only."});
        return;
      }
      downloadTestReport(item.title,latest,format,printWindow);
    } catch(failure) {
      printWindow?.close();
      setTestAlert({title:"Could not download review",message:failure instanceof Error?failure.message:"Could not download the latest test review."});
    } finally {
      setBusyItem("");
    }
  }

  async function deleteItem(item:LearningItem) {
    const noun=kind==="notes"?"resource":kind==="tests"?"test":kind==="live-classes"?"live class":kind.slice(0,-1);
    if(!window.confirm(`Delete "${item.title}"? This cannot be undone.`))return;
    setBusyItem(item.id);setError("");setNotice("");
    try {
      await apiRequest(`${settings.endpoint}/${encodeURIComponent(item.id)}`,{method:"DELETE"});
      setItems(current=>current.filter(entry=>entry.id!==item.id));
      setCompletedIds(current=>current.filter(id=>id!==item.id));
      setLectureProgress(current=>{
        const next={...current};
        delete next[item.id];
        return next;
      });
      if(activeTest?.id===item.id){setActiveTest(null);setTestDeadlineAt(null);}
      if(activeLectureId===item.id){
        const nextLecture=items.find(entry=>entry.id!==item.id);
        setActiveLectureId(nextLecture?.id??"");
      }
      setNotice(`${noun[0].toUpperCase()}${noun.slice(1)} deleted.`);
    } catch(failure) {
      setError(failure instanceof Error?failure.message:`Could not delete ${noun}`);
    } finally {
      setBusyItem("");
    }
  }

  const firstIncompleteLectureIndex=items.findIndex(item=>!lectureProgress[item.id]?.completed);
  const activeLecture=items.find(item=>item.id===activeLectureId);
  const activeLectureIndex=activeLecture?items.findIndex(item=>item.id===activeLecture.id):-1;
  const activeLectureSubject=subjects.find(subject=>subject.id===activeLecture?.subjectId)?.name;
  const activeDrivePreview=activeLecture?.videoUrl?getDrivePreviewUrl(activeLecture.videoUrl):undefined;
  const activeDirectVideo=Boolean(activeLecture?.videoUrl&&isDirectVideoUrl(activeLecture.videoUrl));

  function renderItem(item:LearningItem) {
    const subject=subjects.find(entry=>entry.id===item.subjectId)?.name;
    if(kind==="lectures"&&user.role==="student"){
      const progress=lectureProgress[item.id];
      const index=items.findIndex(lecture=>lecture.id===item.id);
      const locked=!progress?.completed&&firstIncompleteLectureIndex>=0&&index>firstIncompleteLectureIndex;
      return <article className={`lecture-learning-card${progress?.completed?" is-complete":locked?" is-locked":""}${activeLectureId===item.id?" is-active":""}`} key={item.id}>
        <div className="lecture-number">{progress?.completed?<CheckCircle2 size={20}/>:locked?<LockKeyhole size={18}/>:<span>{String(item.serialNumber??index+1).padStart(2,"0")}</span>}</div>
        <div className="lecture-learning-info">
          <span className="lecture-subject">{subject??"COURSE LECTURE"}</span>
          <h3>{item.title}</h3>
          {item.chapter&&item.chapter!==item.title&&<p>{item.chapter}</p>}
          <small>{progress?.completed?"Completed":progress?.watchedSeconds?`In progress · resume at ${Math.floor(progress.watchedSeconds/60)} min`:locked?"Complete the previous lecture first":"Ready to watch"}</small>
        </div>
        <button className={locked?"outline-button":"lecture-open-button"} disabled={locked} onClick={()=>setActiveLectureId(item.id)}>
          {locked?<><LockKeyhole size={15}/> Locked</>:<><Play size={15}/>{progress?.completed?"Review":"Continue"}</>}
        </button>
      </article>;
    }
    return <article className="workflow-card" key={item.id}>
      <div className="workflow-card-body"><h3>{item.title}</h3><p>{subject??item.chapter??item.teacher??""}</p>
        {kind==="lectures"&&item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noreferrer">Open lecture video</a>}
        {kind==="notes"&&item.resourceUrl&&<a href={item.resourceUrl} target="_blank" rel="noreferrer">Open resource</a>}
        {kind==="reels"&&<><p>{item.description}</p>{item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noreferrer">Open reel video</a>}</>}
        {kind==="live-classes"&&<><p>{item.startsAt?new Date(item.startsAt).toLocaleString():""} · {item.durationMinutes??60} minutes</p><p>{batches.find(batch=>batch.id===item.batchId)?.name??"Batch"}{item.teacher?` · ${item.teacher}`:""}</p>{item.startsAt&&<span className={`status-pill live-class-${Date.parse(item.startsAt)>liveClassClock?"upcoming":liveClassClock<Date.parse(item.startsAt)+(item.durationMinutes??60)*60_000?"live":"ended"}`}>{Date.parse(item.startsAt)>liveClassClock?"Upcoming":liveClassClock<Date.parse(item.startsAt)+(item.durationMinutes??60)*60_000?"Live now":"Ended"}</span>}{item.meetingUrl&&getYouTubeEmbedUrl(item.meetingUrl)&&<div className="live-class-player"><iframe src={`${getYouTubeEmbedUrl(item.meetingUrl)}?playsinline=1&rel=0`} title={`${item.title} live stream`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen loading="lazy"/></div>}{item.meetingUrl&&!getYouTubeEmbedUrl(item.meetingUrl)&&isYouTubeUrl(item.meetingUrl)&&<p className="form-error">This YouTube link can’t be embedded. Use a direct video or live-stream URL to play it here.</p>}{item.meetingUrl&&!isYouTubeUrl(item.meetingUrl)&&<a href={item.meetingUrl} target="_blank" rel="noreferrer">Open meeting link</a>}</>}
        {kind==="tests"&&<><p>{item.questionCount} questions · {item.durationMinutes} minutes</p>{user.role==="student"&&<p>{item.attemptsRemaining??3} of 3 attempts remaining</p>}{(item.startAt||item.endAt)&&<p className="test-window-label">{item.startAt?`Opens ${new Date(item.startAt).toLocaleString()}`:"Available now"}{item.endAt?` · Closes ${new Date(item.endAt).toLocaleString()}`:" · No end time"}</p>}</>}
      </div>
      {kind==="tests"&&canManage&&<button className="outline-button" disabled={busyItem===item.id} onClick={()=>void loadSubmissions(item)}>View submissions</button>}
      {kind==="tests"&&user.role==="student"&&<div className="test-card-actions">
        <button className="primary-button small" disabled={(item.attemptsRemaining??3)<=0} onClick={()=>openTest(item)}>{(item.attemptsRemaining??3)<=0?"Attempts used":"Take test"}</button>
        {(item.attemptsUsed??0)>0&&<>
          <button className="outline-button" disabled={busyItem===item.id} onClick={()=>void loadMySubmissions(item)}>{busyItem===item.id?"Loading...":"Review attempts"}</button>
          <button className="outline-button" disabled={busyItem===item.id} onClick={()=>void downloadLatestAttempt(item,"pdf")}>{busyItem===item.id?"Loading...":"Latest PDF"}</button>
          <button className="outline-button" disabled={busyItem===item.id} onClick={()=>void downloadLatestAttempt(item,"word")}>{busyItem===item.id?"Loading...":"Latest Word"}</button>
        </>}
      </div>}
      {(kind==="lectures"||kind==="reels")&&user.role==="student"&&<button className="outline-button" disabled={completedIds.includes(item.id)||busyItem===item.id} onClick={()=>void markComplete(item)}>{completedIds.includes(item.id)?"Completed":"Mark complete"}</button>}
      {canManage&&<div className="content-management-actions"><button className="edit-content-button" disabled={busyItem===item.id} onClick={()=>editItem(item)}>Edit</button><button className="delete-content-button" disabled={busyItem===item.id} onClick={()=>void deleteItem(item)}><Trash2 size={15}/>{busyItem===item.id?"Deleting...":"Delete"}</button></div>}
    </article>;
  }

  return <>
    <PageHeader eyebrow={settings.eyebrow} title={settings.title} action={canManage?settings.action:undefined} onAction={openCreateForm}/>
    {testAlert&&<div className="test-alert-backdrop" onClick={()=>setTestAlert(null)}>
      <section className="test-alert-dialog" role="alertdialog" aria-modal="true" aria-labelledby="test-alert-title" aria-describedby="test-alert-message" onClick={event=>event.stopPropagation()}>
        <span className="eyebrow">TEST UPDATE</span><h2 id="test-alert-title">{testAlert.title}</h2><p id="test-alert-message">{testAlert.message}</p>
        <button className="primary-button small" autoFocus onClick={()=>setTestAlert(null)}>OK</button>
      </section>
    </div>}
    <div className="workflow-filters"><label>Batch<select value={batchId} onChange={event=>setBatchId(event.target.value)}><option value="">Select batch</option>{availableBatches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>{kind==="reels"&&<label>Subject<select value={subjectId} onChange={event=>setSubjectId(event.target.value)}><option value="">Select subject</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>}</div>
    {canManage&&formOpen&&<form className="settings-form create-account-form workflow-form" onSubmit={event=>void createItem(event)}>
      <h3>{editingItem?`Edit ${kind==="live-classes"?"live class":kind==="notes"?"resource":kind==="tests"?"test":kind.slice(0,-1)}`:settings.action}</h3>
      <label>Batch<select value={batchId} onChange={event=>setBatchId(event.target.value)} required disabled={Boolean(editingItem)}><option value="">Select batch</option>{batches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>
      {kind!=="live-classes"&&<label>Subject<select value={subjectId} onChange={event=>setSubjectId(event.target.value)} required><option value="">Select subject</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select><small>Add a subject from My batches if none are listed.</small></label>}
      <label>Title<input value={title} onChange={event=>setTitle(event.target.value)} minLength={2} required/></label>
      {kind==="lectures"&&<><label>Chapter<input value={chapter} onChange={event=>setChapter(event.target.value)}/></label><label>Video URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label></>}
      {kind==="notes"&&<label>Resource URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label>}
      {kind==="reels"&&<><label>Description<input value={chapter} onChange={event=>setChapter(event.target.value)}/></label><label>Video URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label><label>Sequence number<input type="number" min="1" value={sequenceNumber} onChange={event=>setSequenceNumber(event.target.value)} required/></label><label>Duration (seconds)<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)} required/></label></>}
      {kind==="tests"&&<><label>Duration (minutes)<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)} required/></label><div className="test-schedule-fields"><label>Exam opens (optional)<input type="datetime-local" value={testStartAt} onChange={event=>setTestStartAt(event.target.value)}/></label><label>Exam closes (optional)<input type="datetime-local" value={testEndAt} onChange={event=>setTestEndAt(event.target.value)}/></label></div><small>Students can start only during this window. Leave either field blank for no limit on that side. Students get up to 3 attempts.</small><label>Questions (JSON)<textarea rows={7} value={questionsJson} onChange={event=>setQuestionsJson(event.target.value)} required/><small>Each question needs a prompt, options array, zero-based correctOption, and optional points and explanation. The explanation is shown after submission.</small></label></>}
      {kind==="live-classes"&&<><label>Start time<input type="datetime-local" value={startsAt} onChange={event=>setStartsAt(event.target.value)} required/></label><label>Duration (minutes)<input type="number" min="1" max="1440" value={duration} onChange={event=>setDuration(event.target.value)} required/></label><label>Meeting URL<input type="url" value={resourceUrl} onChange={event=>setResourceUrl(event.target.value)} required/></label></>}
      {error&&<div className="form-error">{error}</div>}
      <div className="create-account-actions"><button className="primary-button small" disabled={loading||!batchId||(kind!=="live-classes"&&!subjectId)}>{loading?"Saving...":editingItem?"Save changes":"Save"}</button><button type="button" className="outline-button" onClick={()=>{setFormOpen(false);setEditingItem(null);setError("")}}>Cancel</button></div>
    </form>}
    {activeTest&&<form className="settings-form create-account-form workflow-form" onSubmit={event=>void submitTest(event)}><h3>{activeTest.title}</h3><div className="test-taking-status"><p className="test-window-label">Attempt {(activeTest.attemptsUsed??0)+1} of 3 · {activeTest.attemptsRemaining??3} remaining after this test</p><p className={`test-timer${testSecondsRemaining<=60?" is-low":""}`} role="timer" aria-label={`Time remaining: ${formatTestTime(testSecondsRemaining)}`}><Clock3 size={16}/><span>Time remaining</span><strong>{formatTestTime(testSecondsRemaining)}</strong></p></div>{activeTest.questions?.map((question,index)=><fieldset className="test-question" key={question.id}><legend>{index+1}. {question.prompt}</legend>{question.options.map((option,optionIndex)=><label key={optionIndex}><input type="radio" name={question.id} checked={answers[question.id]===optionIndex} onChange={()=>setAnswers(current=>({...current,[question.id]:optionIndex}))}/>{option}</label>)}</fieldset>)}<button className="primary-button small" disabled={busyItem===activeTest.id}>{busyItem===activeTest.id?"Submitting...":"Submit test"}</button><button type="button" className="outline-button" onClick={()=>{setActiveTest(null);setTestDeadlineAt(null)}}>Cancel</button></form>}
    {kind==="lectures"&&user.role==="student"&&<div className="lecture-study-layout">
    <section className="lecture-player-panel">
      {activeLecture?<>
      <div className="lecture-player-heading">
        <div><span className="lecture-subject">{activeLectureSubject??"COURSE LECTURE"} · LECTURE {String(activeLecture.serialNumber??activeLectureIndex+1).padStart(2,"0")}</span><h2>{activeLecture.title}</h2>{activeLecture.chapter&&activeLecture.chapter!==activeLecture.title&&<p>{activeLecture.chapter}</p>}</div>
        {lectureProgress[activeLecture.id]?.completed&&<span className="lecture-completed-badge"><CheckCircle2 size={15}/> Completed</span>}
      </div>
      <div className="lecture-player-frame">
        {activeDirectVideo&&<video
          key={activeLecture.id}
          controls
          playsInline
          preload="metadata"
          src={activeLecture.videoUrl}
          onLoadedMetadata={event=>{
            const position=lectureProgress[activeLecture.id]?.watchedSeconds??0;
            lectureResumePositions.current[activeLecture.id]=position;
            if(position>0&&position<event.currentTarget.duration-2)event.currentTarget.currentTime=position;
          }}
          onTimeUpdate={event=>trackLecturePlayback(activeLecture,event.currentTarget.currentTime)}
          onEnded={event=>finishLectureVideo(activeLecture,event.currentTarget)}
        />}
        {activeDrivePreview&&<iframe
          key={activeLecture.id}
          src={activeDrivePreview}
          title={`Video: ${activeLecture.title}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />}
        {!activeDirectVideo&&!activeDrivePreview&&<div className="lecture-external-player">
          <CirclePlay size={44}/>
          <h3>Open this lesson</h3>
          <p>This link does not provide playback progress to the course. Open it, watch the lesson, then mark it complete here.</p>
          {activeLecture.videoUrl&&<a className="primary-button small" href={activeLecture.videoUrl} target="_blank" rel="noreferrer">Open lecture video</a>}
        </div>}
      </div>
      {activeDrivePreview&&<p className="lecture-tracking-hint">Google Drive does not share playback progress with this course. After you finish watching, mark the lesson complete to unlock the next one.</p>}
      {(!activeDirectVideo&&!lectureProgress[activeLecture.id]?.completed)&&<button
        className="primary-button lecture-finish-button"
        disabled={lectureSaving}
        onClick={()=>void saveLectureProgress(activeLecture,lectureProgress[activeLecture.id]?.watchedSeconds??0,true)}
      >{lectureSaving?"Saving progress...":"I finished watching — continue"}</button>}
      {activeDirectVideo&&lectureSaving&&<span className="lecture-saving-note">Saving your progress…</span>}
      {activeLectureIndex>=0&&items.slice(activeLectureIndex+1).find(item=>!lectureProgress[item.id]?.completed)&&<p className="lecture-next-hint">Next lecture: {items.slice(activeLectureIndex+1).find(item=>!lectureProgress[item.id]?.completed)?.title}</p>}
      </>:<EmptyState message={canManage?"Select a batch to view its lectures.":"No lectures are available in this batch yet."}/>}
    </section>
    <aside className="lecture-playlist">
      <div className="lecture-list-heading"><div><p className="eyebrow">YOUR COURSE PATH</p><h2>Course content</h2></div><span>{Object.values(lectureProgress).filter(item=>item.completed).length}/{items.length}</span></div>
      <div className="lecture-overall-progress"><i style={{width:`${items.length?Math.min(100,Object.values(lectureProgress).filter(item=>item.completed).length/items.length*100):0}%`}}/></div>
      <p className="lecture-progress-caption">{Object.values(lectureProgress).filter(item=>item.completed).length} of {items.length} lectures completed</p>
      <section className="workflow-list lecture-learning-list">{items.length?items.map(renderItem):<EmptyState message="Lectures added to your batch will appear here."/>}</section>
    </aside>
    </div>}
    {notice&&<div className="reset-notice success-notice">{notice}</div>}{error&&!formOpen&&<div className="form-error reset-notice">{error}</div>}
    {kind==="tests"&&user.role==="student"&&testResult&&<section className="test-review-panel">
      <div className="test-review-heading"><div><span className="eyebrow">TEST RESULT</span><h2>{testResult.title}</h2></div><strong>{testResult.result.score} / {testResult.result.maxScore}</strong></div>
      <p>Attempt {testResult.result.attemptNumber} of 3 · {testResult.result.attemptsRemaining} attempt{testResult.result.attemptsRemaining===1?"":"s"} remaining</p>
      <div className="test-report-actions"><button className="outline-button" onClick={()=>exportAttempt(testResult.title,testResult.result,"pdf")}>Save as PDF</button><button className="outline-button" onClick={()=>exportAttempt(testResult.title,testResult.result,"word")}>Download Word</button></div>
      {testResult.result.questionResults.map((question,index)=><article className={`test-review-question${question.correct?" is-correct":" is-incorrect"}`} key={question.questionId}>
        <h3>{index+1}. {question.prompt}</h3>
        <p>Your answer: {question.selectedAnswer??"Not answered"} · {question.correct?"Correct":"Incorrect"}</p>
        {!question.correct&&<p>Correct answer: {question.correctAnswer}</p>}
        {question.explanation&&<p className="test-explanation">{question.explanation}</p>}
      </article>)}
    </section>}
    {kind==="tests"&&user.role==="student"&&studentReport&&<section className="test-review-panel">
      <div className="test-review-heading"><div><span className="eyebrow">YOUR TEST HISTORY</span><h2>{studentReport.title}</h2></div><strong>{studentReport.submissions.length} attempts</strong></div>
      {studentReport.submissions.length?studentReport.submissions.map(submission=><article className="test-submission-card" key={submission.id}>
        <div className="test-submission-heading"><div><h3>Attempt {submission.attemptNumber}</h3><small>{new Date(submission.submittedAt).toLocaleString()}</small></div><strong>{submission.score} / {submission.maxScore}</strong></div>
        <div className="test-report-actions"><button className="outline-button" onClick={()=>exportAttempt(studentReport.title,submission,"pdf")}>Save as PDF</button><button className="outline-button" onClick={()=>exportAttempt(studentReport.title,submission,"word")}>Download Word</button></div>
        {submission.questionResults.map((question,index)=><div className={`test-submission-answer${question.correct?" is-correct":" is-incorrect"}`} key={question.questionId}>
          <strong>{index+1}. {question.prompt}</strong><span className={`test-answer-status${question.correct?" is-correct":" is-incorrect"}`}>{question.correct?"Correct":"Incorrect"}</span>
          <p>Your answer: {question.selectedAnswer??"Not answered"}</p><p>Correct answer: {question.correctAnswer}</p>{question.explanation&&<p className="test-explanation">{question.explanation}</p>}
        </div>)}
      </article>):<p>No submissions found for this test.</p>}
    </section>}
    {kind==="tests"&&canManage&&submissionReport&&<section className="test-review-panel">
      <div className="test-review-heading"><div><span className="eyebrow">STUDENT RESULTS</span><h2>{submissionReport.title}</h2></div><strong>{submissionReport.submissions.length} attempts</strong></div>
      {submissionReport.submissions.length?submissionReport.submissions.map((submission,index)=>{
        const expanded=expandedSubmissionId===submission.id;
        const answersId=`submission-review-${index}`;
        return <article className="test-submission-card" key={submission.id}>
        <button className="test-submission-toggle" aria-expanded={expanded} aria-controls={answersId} onClick={()=>setExpandedSubmissionId(current=>current===submission.id?"":submission.id)}>
          <span><strong>{submission.studentName}</strong><small>{submissionReport.title} · Attempt {submission.attemptNumber} · {new Date(submission.submittedAt).toLocaleString()}</small></span>
          <span className="test-submission-toggle-score"><strong>{submission.score} / {submission.maxScore}</strong><small>{expanded?"Hide answers":"View answers"}</small></span>
        </button>
        {expanded&&<div id={answersId} className="test-submission-review">
        {submission.questionResults.map((question,index)=><div className={`test-submission-answer${question.correct?" is-correct":" is-incorrect"}`} key={question.questionId}>
          <strong>{index+1}. {question.prompt}</strong><span className={`test-answer-status${question.correct?" is-correct":" is-incorrect"}`}>{question.correct?"Correct":"Incorrect"}</span>
          <p>Student answer: {question.selectedAnswer??"Not answered"}</p><p>Correct answer: {question.correctAnswer}</p>{question.explanation&&<p className="test-explanation">{question.explanation}</p>}
        </div>)}
        </div>}
      </article>;
      }):<p>No submissions yet.</p>}
    </section>}
    {!(kind==="lectures"&&user.role==="student")&&<section className="workflow-list">{items.length?items.map(renderItem):<EmptyState message={canManage?`No ${settings.title.toLowerCase()} yet. Create the first one for an assigned batch.`:`No ${settings.title.toLowerCase()} are available in your enrolled batches.`}/>}</section>}
  </>;
}

function UsersView({role}:{role:Role}) {
  const [adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
  const [teacherUsers,setTeacherUsers]=useState<{id:string;name:string;email:string;batches:string[];status:string;progress:string;parentName?:string}[]>([]);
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
  const [parentName,setParentName]=useState("");
  const [parentEmail,setParentEmail]=useState("");
  const [parentPassword,setParentPassword]=useState("");
  useEffect(()=>{
    if(role==="admin")apiRequest<{data:AdminUser[]}>("/api/admin/users").then(result=>setAdminUsers(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load users"));
    if(role==="teacher")apiRequest<{data:{id:string;name:string;email:string;batches:string[];status:string;progress:string;parentName?:string}[]}>("/api/teacher/students").then(result=>setTeacherUsers(result.data)).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load students"));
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
      const result=await apiRequest<{message:string;data:AdminUser;parent?:AdminUser}>("/api/admin/users",{
        method:"POST",
        body:JSON.stringify({
          name:newName,email:newEmail,password:newPassword,role:newRole,
          ...(newRole==="student"?{parent:{name:parentName,email:parentEmail,password:parentPassword}}:{}),
        }),
      });
      setAdminUsers(current=>[...current,result.data,...(result.parent?[result.parent]:[])].sort((a,b)=>a.name.localeCompare(b.name)));
      setMessage(`${result.message}${result.parent?` Parent account ID: ${result.parent.id} (${result.parent.email}).`:""} Generate a password reset link if the user should choose their own password.`);
      setNewName("");setNewEmail("");setNewPassword("");setNewRole("student");setParentName("");setParentEmail("");setParentPassword("");setCreateOpen(false);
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
    ? adminUsers.map(user=>({...user,detail:`${user.role} · ${user.email}${user.parentId?` · Parent: ${user.parentName??"linked"} · ID ${user.parentId}`:""}`,progress:""}))
    : teacherUsers.map(student=>({...student,detail:`${student.email} · ${student.batches.join(", ")}${student.parentName?` · Parent: ${student.parentName}`:""}`,role:"student" as Role}));
  const filteredRows=rows.filter(row=>`${row.name} ${row.detail}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeader eyebrow={role==="admin"?"PLATFORM USERS":"STUDENT PERFORMANCE"} title={role==="admin"?"Students & teachers":"My students"} action={role==="admin"?"Create account":undefined} onAction={()=>setCreateOpen(true)}/>
    {role==="admin"&&createOpen&&<form className="settings-form create-account-form" onSubmit={event=>void createAccount(event)}>
      <h3>Create a student or teacher account</h3>
      <label>Full name<input autoComplete="name" value={newName} onChange={event=>setNewName(event.target.value)} minLength={2} required/></label>
      <label>Email address<input type="email" autoComplete="email" value={newEmail} onChange={event=>setNewEmail(event.target.value)} required/></label>
      <label>Account type<select value={newRole} onChange={event=>setNewRole(event.target.value==="teacher"?"teacher":"student")}><option value="student">Student</option><option value="teacher">Teacher</option></select></label>
      <label>Initial password<input type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)} minLength={10} required/><small>At least 10 characters. You can generate a reset link after creating the account.</small></label>
      {newRole==="student"&&<fieldset className="parent-account-fields"><legend>Parent account (required)</legend>
        <label>Parent name<input autoComplete="name" value={parentName} onChange={event=>setParentName(event.target.value)} minLength={2} required/></label>
        <label>Parent email<input type="email" autoComplete="email" value={parentEmail} onChange={event=>setParentEmail(event.target.value)} required/></label>
        <label>Parent initial password<input type="password" autoComplete="new-password" value={parentPassword} onChange={event=>setParentPassword(event.target.value)} minLength={10} required/><small>Share these sign-in details with the parent. Reset links can be generated later.</small></label>
      </fieldset>}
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

function AttendanceMarksView({user,batches}:{user:User;batches:Batch[]}) {
  const canTakeAttendance=user.role==="admin"||user.role==="teacher";
  const [batchId,setBatchId]=useState(batches[0]?.id??"");
  const [date,setDate]=useState(localDateKey);
  const [attendance,setAttendance]=useState<AttendanceRow[]>([]);
  const [marks,setMarks]=useState<MarkRow[]>([]);
  const [busyStudent,setBusyStudent]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [attendanceClock,setAttendanceClock]=useState(initialAttendanceClock);
  const activeBatchId=batchId||batches[0]?.id||"";

  useEffect(()=>{
    const timer=window.setInterval(()=>setAttendanceClock(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);

  useEffect(()=>{
    if(canTakeAttendance&&!activeBatchId)return;
    const attendancePath=canTakeAttendance
      ?`/api/attendance?batchId=${encodeURIComponent(activeBatchId)}&date=${encodeURIComponent(date)}`
      :"/api/attendance";
    const marksPath=canTakeAttendance&&activeBatchId?`/api/marks?batchId=${encodeURIComponent(activeBatchId)}`:"/api/marks";
    Promise.all([
      apiRequest<{data:AttendanceRow[]}>(attendancePath),
      apiRequest<{data:MarkRow[]}>(marksPath),
    ]).then(([attendanceResult,marksResult])=>{
      setAttendance(attendanceResult.data);
      setMarks(marksResult.data);
    }).catch(failure=>setError(failure instanceof Error?failure.message:"Could not load attendance and marks"));
  },[activeBatchId,canTakeAttendance,date,user.role]);

  async function toggleAttendance(row:AttendanceRow) {
    const status=row.status==="present"?"out":"present";
    setBusyStudent(row.studentId);setError("");setNotice("");
    try {
      const result=await apiRequest<{data:AttendanceRow&{totalPresentSeconds:number;sessions:AttendanceSession[]}}>(`/api/attendance/${encodeURIComponent(activeBatchId)}/${encodeURIComponent(row.studentId)}`,{
        method:"PUT",body:JSON.stringify({date,status}),
      });
      setAttendance(current=>current.map(item=>item.studentId===row.studentId?{...item,...result.data}:item));
      setNotice(`${row.name} marked ${status==="present"?"present":"out"} for class.`);
    } catch(failure) {
      setError(failure instanceof Error?failure.message:"Could not update attendance");
    } finally {
      setBusyStudent("");
    }
  }

  return <>
    <PageHeader eyebrow={canTakeAttendance?"CLASS ROSTER":"PERSONAL RECORDS"} title="Attendance & marks"/>
    {canTakeAttendance&&<div className="workflow-filters attendance-filters">
      <label>Batch<select value={activeBatchId} onChange={event=>{setError("");setBatchId(event.target.value)}}><option value="">Select batch</option>{batches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>
      <label>Class date<input type="date" value={date} onChange={event=>{setError("");setDate(event.target.value)}}/></label>
    </div>}
    {error&&<div className="form-error reset-notice">{error}</div>}
    {notice&&<div className="reset-notice success-notice">{notice}</div>}
    {canTakeAttendance&&<section className="table-panel attendance-panel">
      <div className="attendance-section-heading"><div><p className="eyebrow">MARK ATTENDANCE</p><h2>{batches.find(batch=>batch.id===activeBatchId)?.name??"Choose a batch"}</h2></div><span>{attendance.filter(row=>row.status==="present").length} / {attendance.length} present</span></div>
      {!activeBatchId?<EmptyState message="Select a batch to take attendance."/>:attendance.length?attendance.map(row=><article className="attendance-row" key={row.studentId}>
        <div className="attendance-student"><span className="avatar">{row.name.split(" ").map(part=>part[0]).join("")}</span><div><button className="attendance-name" disabled={busyStudent===row.studentId} onClick={()=>void toggleAttendance(row)}>{row.name}</button><p>{row.parentName?`Parent: ${row.parentName}`:row.marked?"Attendance recorded":"Not marked yet"}</p><p className="attendance-time-total">Time in class: {formatAttendanceDuration(currentAttendanceDuration(row,attendanceClock))}</p>{row.sessions?.map((session,index)=><small className="attendance-session-time" key={`${session.inAt}:${index}`}>In {formatAttendanceTime(session.inAt)}{session.outAt?` · Out ${formatAttendanceTime(session.outAt)}`:" · Currently in"}</small>)}</div></div>
        <button className={`attendance-toggle ${row.status}`} disabled={busyStudent===row.studentId} onClick={()=>void toggleAttendance(row)}>{busyStudent===row.studentId?"Saving...":row.status==="present"?"Check out · present":"Check in"}</button>
      </article>):<EmptyState message="No active students are assigned to this batch yet."/>}
    </section>}
    {!canTakeAttendance&&<section className="table-panel attendance-panel">
      <div className="attendance-section-heading"><div><p className="eyebrow">{user.role==="parent"?"LINKED STUDENT":"YOUR RECORD"}</p><h2>Attendance history</h2></div></div>
      {attendance.length?attendance.map((row,index)=><article className="attendance-history-row" key={`${row.studentId}:${row.date}:${row.id??index}`}>
        <div><h3>{row.name}</h3><p>{row.date?new Date(`${row.date}T00:00:00`).toLocaleDateString():row.batchId}</p><p className="attendance-time-total">Time in class: {formatAttendanceDuration(currentAttendanceDuration(row,attendanceClock))}</p>{row.sessions?.map((session,index)=><small className="attendance-session-time" key={`${session.inAt}:${index}`}>In {formatAttendanceTime(session.inAt)}{session.outAt?` · Out ${formatAttendanceTime(session.outAt)}`:" · Checkout not recorded"}</small>)}</div>
        <span className={`attendance-status ${row.status}`}>{row.status==="present"?"Present":"Out"}</span>
      </article>):<EmptyState message="No attendance has been recorded yet."/>}
    </section>}
    <section className="table-panel marks-panel">
      <div className="attendance-section-heading"><div><p className="eyebrow">TEST RESULTS</p><h2>{user.role==="student"?"Your marks":user.role==="parent"?"Linked student marks":"Student marks"}</h2></div><span>{marks.length} result{marks.length===1?"":"s"}</span></div>
      {marks.length?marks.map(mark=><article className="mark-row" key={mark.id}>
        <div><h3>{mark.testName}</h3><p>{mark.studentName} · {new Date(mark.submittedAt).toLocaleString()}</p></div><strong>{mark.score} <small>/ {mark.maxScore}</small></strong>
      </article>):<EmptyState message="No test marks are available yet."/>}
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
    const savedToken=localStorage.getItem("masterpoint_token");
    const saved=localStorage.getItem("masterpoint_user");
    if(!savedToken||!saved){
      localStorage.removeItem("masterpoint_token");
      localStorage.removeItem("masterpoint_user");
      return null;
    }
    return JSON.parse(saved) as User;
  });
  const [activeNav,setActiveNav]=useState("Overview");
  const [batches,setBatches]=useState<Batch[]>([]);
  const [batchLoadError,setBatchLoadError]=useState("");
  useEffect(()=>{if(!user||resetToken)return;apiRequest<{data:Batch[]}>("/api/batches").then(result=>{setBatches(result.data);setBatchLoadError("")}).catch(failure=>{setBatches([]);setBatchLoadError(failure instanceof Error?failure.message:"Could not load batches")})},[user,resetToken]);
  if(resetToken)return <PasswordReset token={resetToken} onDone={()=>window.location.assign(`${window.location.pathname}?login=1`)}/>;
  if(!user)return <Login onLogin={next=>{localStorage.setItem("masterpoint_user",JSON.stringify(next));setUser(next)}} />;
  const activeUser=user;
  const logout=()=>{localStorage.removeItem("masterpoint_token");localStorage.removeItem("masterpoint_user");setUser(null)};
  const studentNav=[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Attendance & marks",icon:ClipboardCheck},{label:"Live classes",icon:Radio},{label:"Payments",icon:WalletCards},{label:"Notifications",icon:Bell}];
  const roleNav=activeUser.role==="parent"
    ?[{label:"Overview",icon:LayoutDashboard},{label:"Attendance & marks",icon:ClipboardCheck},{label:"Live classes",icon:Radio},{label:"Notifications",icon:Bell}]
    :activeUser.role==="student"?studentNav
    :activeUser.role==="teacher"
      ?[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"My students",icon:Users},{label:"Attendance & marks",icon:ClipboardCheck},{label:"Live classes",icon:Radio},{label:"Notifications",icon:Bell}]
      :[{label:"Overview",icon:LayoutDashboard},{label:"My batches",icon:Library},{label:"Students & teachers",icon:Users},{label:"Lectures",icon:CirclePlay},{label:"Reels",icon:GraduationCap},{label:"Tests",icon:Trophy},{label:"Notes",icon:FileText},{label:"Live classes",icon:Radio},{label:"Attendance & marks",icon:ClipboardCheck},{label:"Payments",icon:WalletCards},{label:"Reports",icon:LayoutDashboard},{label:"Notifications",icon:Bell}];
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
      case "Attendance & marks": return <AttendanceMarksView user={activeUser} batches={batches}/>;
      case "Notifications": return <NotificationsView role={activeUser.role}/>;
      case "Reports": return <ReportsView/>;
      case "Settings": case "Profile": return <SettingsView user={activeUser} onSaved={updated=>{localStorage.setItem("masterpoint_user",JSON.stringify(updated));setUser(updated)}}/>;
      default: return <Overview user={activeUser} batches={batches} setActiveNav={setActiveNav} loadError={batchLoadError}/>;
    }
  }
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">MP</span><span>Master Point</span></div><nav>{roleNav.map(item=>{const Icon=item.icon;return <button className={activeNav===item.label?"active":""} key={item.label} onClick={()=>setActiveNav(item.label)}><Icon size={19}/><span>{item.label}</span></button>})}</nav><div className="sidebar-bottom"><button onClick={()=>setActiveNav("Settings")}><Settings size={19}/><span>Settings</span></button></div></aside><main className="main-content"><header className="topbar"><div className="search"><Search size={18}/><input aria-label="Search" placeholder="Search classes, subjects..."/></div><div className="top-actions"><button className="icon-button" aria-label="Notifications" onClick={()=>setActiveNav("Notifications")}><Bell size={20}/><i/></button><button className="profile-button" onClick={()=>setActiveNav("Profile")}><span className="avatar">{activeUser.avatar}</span><span><strong>{activeUser.name}</strong><small>{activeUser.role}</small></span></button><button className="logout-button" onClick={logout} aria-label="Log out"><LogOut size={18}/><span>Log out</span></button></div></header><div className="dashboard">{renderModule()}</div></main></div>;
}

export default App;
