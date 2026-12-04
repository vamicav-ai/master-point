import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type FormEvent } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView } from "react-native-webview";

type Role = "student" | "parent" | "teacher" | "admin";
type User = { id: string; name: string; email: string; role: Role; avatar: string };
type Batch = { id: string; name: string; description: string; fee: number; type: "free" | "paid"; students: number; progress: number; enrolled?: boolean };
type Subject = { id: string; name: string; batchId: string };
type TestQuestionReview = { questionId: string; prompt: string; selectedOption?: number; selectedAnswer?: string; correctOption: number; correctAnswer: string; correct: boolean; explanation: string };
type TestResult = { testId: string; score: number; maxScore: number; attemptNumber: number; attemptsRemaining: number; questionResults: TestQuestionReview[] };
type LearningItem = { id: string; title: string; batchId: string; subjectId?: string; chapter?: string; videoUrl?: string; resourceUrl?: string; description?: string; duration?: number; sequenceNumber?: number; startsAt?: string; meetingUrl?: string; teacher?: string; questionCount?: number; durationMinutes?: number; attemptsUsed?: number; attemptsRemaining?: number; questions?: { id: string; prompt: string; options: string[] }[] };
type AttendanceSession = { inAt: string; outAt?: string; durationSeconds: number };
type AttendanceRow = { id?: string; studentId: string; name: string; parentName?: string; status: "present" | "out"; date?: string; batchId?: string; marked?: boolean; sessions?: AttendanceSession[]; totalPresentSeconds?: number };
type MarkRow = { id: string; studentId: string; studentName: string; testId: string; testName: string; batchId: string; score: number; maxScore: number; submittedAt: string };

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:5000").replace(/\/$/, "");

function localDateKey() {
  const date=new Date();
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function formatAttendanceDuration(seconds:number) {
  const totalSeconds=Math.floor(Math.max(0,seconds));
  if(totalSeconds<60)return `${totalSeconds}s`;
  const totalMinutes=Math.floor(totalSeconds/60);
  const hours=Math.floor(totalMinutes/60);
  const minutes=totalMinutes%60;
  return hours?`${hours}h ${minutes}m`:`${minutes}m`;
}

function currentAttendanceDuration(row:AttendanceRow,now:number) {
  const total=row.totalPresentSeconds??0;
  if(row.status!=="present"||row.date!==localDateKey())return total;
  const openSession=[...(row.sessions??[])].reverse().find(session=>!session.outAt);
  if(!openSession)return total;
  return total-openSession.durationSeconds+Math.max(0,Math.floor((now-Date.parse(openSession.inAt))/1000));
}

function formatAttendanceTime(value:string) {
  return new Date(value).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
}

function getYouTubeEmbedUrl(url:string) {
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

function isYouTubeUrl(url:string) {
  try {
    const host=new URL(url).hostname.toLowerCase();
    return host==="youtu.be"||host==="youtube.com"||host.endsWith(".youtube.com")||host==="youtube-nocookie.com"||host.endsWith(".youtube-nocookie.com");
  } catch {
    return false;
  }
}

async function apiRequest<T>(path: string, token: string, options: RequestInit = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message ?? "Request failed");
  return body as T;
}

export default function App() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState("Home");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [profileName, setProfileName] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [lectures, setLectures] = useState<LearningItem[]>([]);
  const [reels, setReels] = useState<LearningItem[]>([]);
  const [tests, setTests] = useState<LearningItem[]>([]);
  const [liveClasses, setLiveClasses] = useState<LearningItem[]>([]);
  const [activeTest, setActiveTest] = useState<LearningItem | null>(null);
  const [testAnswers, setTestAnswers] = useState<Record<string, number>>({});
  const [testResult, setTestResult] = useState<{ title: string; result: TestResult } | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [notifications, setNotifications] = useState<{ id: string; title: string; message: string; read: boolean }[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [marks, setMarks] = useState<MarkRow[]>([]);
  const [attendanceClock, setAttendanceClock] = useState(Date.now());
  const [attendanceBatchId, setAttendanceBatchId] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(localDateKey);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token || !user) return;
    void loadData();
  }, [token, user?.id]);

  useEffect(() => {
    if (!token || !user) return;
    void loadAttendanceRecords();
  }, [token, user?.id, attendanceBatchId, attendanceDate]);

  useEffect(() => {
    const timer=setInterval(()=>setAttendanceClock(Date.now()),30000);
    return ()=>clearInterval(timer);
  }, []);

  async function loadData() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const [batchResult, lectureResult, subjectResult, testResult, liveClassResult, notificationResult, dashboardResult] = await Promise.all([
        apiRequest<{ data: Batch[] }>("/api/batches", token),
        apiRequest<{ data: LearningItem[] }>("/api/lectures", token),
        apiRequest<{ data: Subject[] }>("/api/subjects", token),
        apiRequest<{ data: LearningItem[] }>("/api/tests", token),
        apiRequest<{ data: LearningItem[] }>("/api/live-classes", token),
        apiRequest<{ data: typeof notifications }>("/api/notifications", token),
        apiRequest<{ stats: Record<string, number> }>("/api/dashboard", token),
      ]);
      const reelResults = await Promise.all(subjectResult.data.map(subject =>
        apiRequest<{ data: LearningItem[] }>(`/api/reels?batchId=${encodeURIComponent(subject.batchId)}&subjectId=${encodeURIComponent(subject.id)}`, token),
      ));
      setBatches(batchResult.data);
      if (user?.role === "admin" || user?.role === "teacher") {
        setAttendanceBatchId(current => current || batchResult.data[0]?.id || "");
      }
      setLectures(lectureResult.data);
      setReels(reelResults.flatMap(result => result.data));
      setTests(testResult.data);
      setLiveClasses(liveClassResult.data);
      setNotifications(notificationResult.data);
      setStats(dashboardResult.stats);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load your learning data");
    } finally {
      setLoading(false);
    }
  }

  async function loadAttendanceRecords() {
    if (!token || !user) return;
    const canManage=user.role==="admin"||user.role==="teacher";
    if(canManage&&!attendanceBatchId) {
      setAttendance([]);
      setMarks([]);
      return;
    }
    try {
      const attendancePath=canManage
        ?`/api/attendance?batchId=${encodeURIComponent(attendanceBatchId)}&date=${encodeURIComponent(attendanceDate)}`
        :"/api/attendance";
      const marksPath=canManage?`/api/marks?batchId=${encodeURIComponent(attendanceBatchId)}`:"/api/marks";
      const [attendanceResult,marksResult]=await Promise.all([
        apiRequest<{data:AttendanceRow[]}>(attendancePath,token),
        apiRequest<{data:MarkRow[]}>(marksPath,token),
      ]);
      setAttendance(attendanceResult.data);
      setMarks(marksResult.data);
    } catch(failure) {
      setError(failure instanceof Error?failure.message:"Could not load attendance and marks");
    }
  }

  async function login(event?: FormEvent) {
    event?.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    try {
      const result = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, deviceId: "mobile-device" }),
      }).then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message ?? "Unable to sign in");
        return body as { token: string; user: User };
      });
      setToken(result.token);
      setUser(result.user);
      setProfileName(result.user.name);
      setPassword("");
    } catch (failure) {
      setLoginError(failure instanceof Error ? failure.message : "Unable to sign in");
    } finally {
      setLoginBusy(false);
    }
  }

  function logout() {
    setToken("");
    setUser(null);
    setTab("Home");
    setBatches([]);
    setLectures([]);
    setReels([]);
    setTests([]);
    setLiveClasses([]);
    setNotifications([]);
    setAttendance([]);
    setMarks([]);
    setAttendanceBatchId("");
    setStats({});
  }

  async function markComplete(item: LearningItem) {
    try {
      await apiRequest(`/api/lectures/${encodeURIComponent(item.id)}/progress`, token, {
        method: "POST",
        body: JSON.stringify({ watchedSeconds: 0, completed: true }),
      });
      Alert.alert("Progress saved", `${item.title} marked complete.`);
    } catch (failure) {
      Alert.alert("Could not save progress", failure instanceof Error ? failure.message : "Try again.");
    }
  }

  async function takeTest(test: LearningItem) {
    try {
      const result = await apiRequest<{ data: LearningItem }>(`/api/tests/${encodeURIComponent(test.id)}`, token);
      const questions = result.data.questions ?? [];
      if (!questions.length) {
        Alert.alert("No questions", "This test has no questions yet.");
        return;
      }
      if ((result.data.attemptsRemaining ?? 3) <= 0) {
        Alert.alert("No attempts remaining", "You have used all 3 attempts for this test.");
        return;
      }
      setTestResult(null);
      setTestAnswers({});
      setActiveTest(result.data);
    } catch (failure) {
      Alert.alert("Could not open test", failure instanceof Error ? failure.message : "Try again.");
    }
  }

  async function submitTest() {
    if (!activeTest) return;
    setTestBusy(true);
    try {
      const submitted = await apiRequest<{ data: TestResult }>(`/api/tests/${encodeURIComponent(activeTest.id)}/submit`, token, {
        method: "POST",
        body: JSON.stringify({ answers: testAnswers }),
      });
      setTestResult({ title: activeTest.title, result: submitted.data });
      setTests(current => current.map(item => item.id === activeTest.id
        ? { ...item, attemptsUsed: (item.attemptsUsed ?? 0) + 1, attemptsRemaining: submitted.data.attemptsRemaining }
        : item));
      setActiveTest(null);
      setTestAnswers({});
    } catch (failure) {
      Alert.alert("Could not submit test", failure instanceof Error ? failure.message : "Try again.");
    } finally {
      setTestBusy(false);
    }
  }

  async function updateProfile(name: string) {
    if (!user) return;
    try {
      const result = await apiRequest<{ data: User }>("/api/auth/me", token, {
        method: "PUT",
        body: JSON.stringify({ name, email: user.email }),
      });
      setUser(result.data);
      setProfileName(result.data.name);
      Alert.alert("Profile updated");
    } catch (failure) {
      Alert.alert("Could not update profile", failure instanceof Error ? failure.message : "Try again.");
    }
  }

  async function markNotificationRead(id: string) {
    try {
      await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, token, { method: "POST", body: "{}" });
      setNotifications(current => current.map(item => item.id === id ? { ...item, read: true } : item));
    } catch (failure) {
      Alert.alert("Could not update notification", failure instanceof Error ? failure.message : "Try again.");
    }
  }

  async function toggleAttendance(row:AttendanceRow) {
    if(!user||!attendanceBatchId)return;
    const status=row.status==="present"?"out":"present";
    try {
      const result=await apiRequest<{data:AttendanceRow}>(`/api/attendance/${encodeURIComponent(attendanceBatchId)}/${encodeURIComponent(row.studentId)}`,token,{
        method:"PUT",body:JSON.stringify({date:attendanceDate,status}),
      });
      setAttendance(current=>current.map(item=>item.studentId===row.studentId?{...item,...result.data}:item));
    } catch(failure) {
      Alert.alert("Could not update attendance",failure instanceof Error?failure.message:"Try again.");
    }
  }

  async function openMeeting(url:string) {
    try {
      await Linking.openURL(url);
    } catch (failure) {
      Alert.alert("Could not open meeting", failure instanceof Error ? failure.message : "Check the meeting link and try again.");
    }
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <View style={styles.loginContainer}>
          <View style={styles.brand}><Text style={styles.brandMark}>MP</Text><Text style={styles.brandName}>Master Point</Text></View>
          <Text style={styles.loginTitle}>Welcome back</Text>
          <Text style={styles.muted}>Sign in to continue your learning journey</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" keyboardType="email-address" />
          <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry />
          {loginError ? <Text style={styles.error}>{loginError}</Text> : null}
          <TouchableOpacity style={styles.primaryButton} onPress={() => void login()} disabled={loginBusy}>
            {loginBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in</Text>}
          </TouchableOpacity>
          <Text style={styles.helpText}>Your administrator manages account access and password resets.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const renderHome = () => (
    <View>
      <Text style={styles.sectionTitle}>Learning overview</Text>
      <View style={styles.statsGrid}>
        <View style={styles.statCard}><Text style={styles.statValue}>{stats.batches ?? batches.length}</Text><Text style={styles.statLabel}>Batches</Text></View>
        <View style={styles.statCard}><Text style={styles.statValue}>{stats.lectures ?? lectures.length}</Text><Text style={styles.statLabel}>Lectures</Text></View>
        <View style={styles.statCard}><Text style={styles.statValue}>{stats.tests ?? tests.length}</Text><Text style={styles.statLabel}>Tests</Text></View>
      </View>
      <Text style={styles.sectionTitle}>My batches</Text>
      {batches.map(batch => (
        <View style={styles.card} key={batch.id}>
          <View style={styles.cardRow}><Text style={styles.cardTitle}>{batch.name}</Text><Text style={[styles.pill, batch.type === "paid" ? styles.pillPaid : styles.pillFree]}>{batch.type}</Text></View>
          <Text style={styles.cardText}>{batch.description}</Text>
          <Text style={styles.metaText}>{batch.students} students · {batch.fee ? `₹${batch.fee}` : "Free"}</Text>
        </View>
      ))}
      {!batches.length && <Text style={styles.emptyText}>No batches are available yet.</Text>}
    </View>
  );

  const renderClasses = () => (
    <View>
      <Text style={styles.sectionTitle}>Recorded lectures</Text>
      {lectures.map(item => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {item.chapter ? <Text style={styles.cardText}>{item.chapter}</Text> : null}
          {item.videoUrl ? <TouchableOpacity onPress={() => void Linking.openURL(item.videoUrl ?? "")}><Text style={styles.linkText}>Open lecture video</Text></TouchableOpacity> : null}
          {user.role === "student" && <TouchableOpacity style={styles.smallButton} onPress={() => void markComplete(item)}><Text style={styles.smallButtonText}>Mark complete</Text></TouchableOpacity>}
        </View>
      ))}
      {!lectures.length && <Text style={styles.emptyText}>No lectures are available in your accessible batches.</Text>}
    </View>
  );

  const renderReels = () => (
    <View>
      <Text style={styles.sectionTitle}>Short lessons</Text>
      {reels.map(item => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {item.description ? <Text style={styles.cardText}>{item.description}</Text> : null}
          {item.videoUrl ? <TouchableOpacity onPress={() => void Linking.openURL(item.videoUrl ?? "")}><Text style={styles.linkText}>Open reel</Text></TouchableOpacity> : null}
        </View>
      ))}
      {!reels.length && <Text style={styles.emptyText}>No reels are available yet.</Text>}
    </View>
  );

  const renderTests = () => (
    <View>
      <Text style={styles.sectionTitle}>Tests & examinations</Text>
      {tests.map(item => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardText}>{item.questionCount ?? item.questions?.length ?? 0} questions · {item.durationMinutes ?? 30} minutes</Text>
          {user.role === "student" && <>
            <Text style={styles.metaText}>{item.attemptsRemaining ?? 3} of 3 attempts remaining</Text>
            <TouchableOpacity style={[styles.smallButton, (item.attemptsRemaining ?? 3) <= 0 ? { backgroundColor: "#DAD9E2" } : null]} disabled={(item.attemptsRemaining ?? 3) <= 0} onPress={() => void takeTest(item)}><Text style={styles.smallButtonText}>{(item.attemptsRemaining ?? 3) <= 0 ? "Attempts used" : "Take test"}</Text></TouchableOpacity>
          </>}
        </View>
      ))}
      {!tests.length && <Text style={styles.emptyText}>No tests are available yet.</Text>}
      {activeTest && <View style={styles.card}>
        <Text style={styles.cardTitle}>{activeTest.title}</Text>
        <Text style={styles.metaText}>Attempt {(activeTest.attemptsUsed ?? 0) + 1} of 3</Text>
        {(activeTest.questions ?? []).map((question, index) => (
          <View key={question.id} style={{ marginTop: 12 }}>
            <Text style={styles.cardText}>{index + 1}. {question.prompt}</Text>
            {question.options.map((option, optionIndex) => {
              const selected = testAnswers[question.id] === optionIndex;
              return <TouchableOpacity key={optionIndex} style={[styles.smallButton, { marginTop: 6, backgroundColor: selected ? "#6656D4" : "#EDEBFA" }]} onPress={() => setTestAnswers(current => ({ ...current, [question.id]: optionIndex }))}>
                <Text style={[styles.smallButtonText, { color: selected ? "#fff" : "#6656D4" }]}>{option}</Text>
              </TouchableOpacity>;
            })}
          </View>
        ))}
        <TouchableOpacity style={styles.smallButton} disabled={testBusy} onPress={() => void submitTest()}><Text style={styles.smallButtonText}>{testBusy ? "Submitting..." : "Submit answers"}</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.smallButton, { backgroundColor: "#EDEBFA" }]} onPress={() => { setActiveTest(null); setTestAnswers({}); }}><Text style={[styles.smallButtonText, { color: "#6656D4" }]}>Cancel</Text></TouchableOpacity>
      </View>}
      {testResult && <View style={styles.card}>
        <Text style={styles.cardTitle}>{testResult.title} · {testResult.result.score} / {testResult.result.maxScore}</Text>
        <Text style={styles.metaText}>Attempt {testResult.result.attemptNumber} of 3 · {testResult.result.attemptsRemaining} remaining</Text>
        {testResult.result.questionResults.map((question, index) => <View key={question.questionId} style={{ marginTop: 12 }}>
          <Text style={styles.cardText}>{index + 1}. {question.prompt} · {question.correct ? "Correct" : "Incorrect"}</Text>
          <Text style={styles.metaText}>Your answer: {question.selectedAnswer ?? "Not answered"}</Text>
          {!question.correct && <Text style={styles.metaText}>Correct answer: {question.correctAnswer}</Text>}
          {question.explanation ? <Text style={styles.cardText}>{question.explanation}</Text> : null}
        </View>)}
      </View>}
    </View>
  );

  const renderLiveClasses = () => {
    const now=attendanceClock;
    const sortedClasses=[...liveClasses].sort((a,b)=>Date.parse(a.startsAt??"")-Date.parse(b.startsAt??""));
    return (
      <View>
        <Text style={styles.sectionTitle}>Live classes</Text>
        {sortedClasses.map(item=>{
          const startsAt=Date.parse(item.startsAt??"");
          const endsAt=startsAt+(item.durationMinutes??60)*60_000;
          const status=now<startsAt?"Upcoming":now<endsAt?"Live now":"Ended";
          const batchName=batches.find(batch=>batch.id===item.batchId)?.name;
          return (
            <View style={styles.card} key={item.id}>
              <View style={styles.cardRow}><Text style={styles.cardTitle}>{item.title}</Text><Text style={[styles.classStatus,now<startsAt?styles.classUpcoming:now<endsAt?styles.classLive:styles.classEnded]}>{status}</Text></View>
              <Text style={styles.cardText}>{item.startsAt?new Date(item.startsAt).toLocaleString():"Time to be announced"} · {item.durationMinutes??60} minutes</Text>
              <Text style={styles.metaText}>{batchName??"Batch"}{item.teacher?` · ${item.teacher}`:""}</Text>
              {item.meetingUrl&&getYouTubeEmbedUrl(item.meetingUrl)?<View style={styles.liveClassPlayer}><WebView source={{uri:`${getYouTubeEmbedUrl(item.meetingUrl)}?playsinline=1&rel=0`}} allowsFullscreenVideo allowsInlineMediaPlayback javaScriptEnabled domStorageEnabled mediaPlaybackRequiresUserAction style={styles.liveClassWebView}/></View>:null}
              {item.meetingUrl&&!getYouTubeEmbedUrl(item.meetingUrl)&&isYouTubeUrl(item.meetingUrl)?<Text style={styles.metaText}>This YouTube link can’t be embedded. Use a direct video or live-stream URL to play it here.</Text>:null}
              {item.meetingUrl&&!isYouTubeUrl(item.meetingUrl)?<TouchableOpacity style={styles.smallButton} onPress={()=>void openMeeting(item.meetingUrl??"")}><Text style={styles.smallButtonText}>{status==="Live now"?"Join live class":"Open meeting link"}</Text></TouchableOpacity>:null}
              {!item.meetingUrl?<Text style={styles.metaText}>Meeting link not available yet.</Text>:null}
            </View>
          );
        })}
        {!sortedClasses.length?<Text style={styles.emptyText}>No live classes are scheduled for your batches.</Text>:null}
      </View>
    );
  };

  const renderAttendance = () => {
    const canManage=user.role==="admin"||user.role==="teacher";
    return (
      <View>
        <Text style={styles.sectionTitle}>{canManage?"Take attendance":"Attendance history"}</Text>
        {canManage ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {batches.map(batch=><TouchableOpacity key={batch.id} onPress={()=>setAttendanceBatchId(batch.id)} style={[styles.smallButton,{marginRight:8,backgroundColor:attendanceBatchId===batch.id?"#6656D4":"#EDEBFA"}]}><Text style={[styles.smallButtonText,{color:attendanceBatchId===batch.id?"#fff":"#6656D4"}]}>{batch.name}</Text></TouchableOpacity>)}
            </ScrollView>
            <TextInput style={styles.input} value={attendanceDate} onChangeText={setAttendanceDate} placeholder="Class date (YYYY-MM-DD)"/>
            {attendance.map(row=>(
              <View style={styles.card} key={row.studentId}>
                <TouchableOpacity onPress={()=>void toggleAttendance(row)}><Text style={styles.cardTitle}>{row.name}</Text></TouchableOpacity>
                {row.parentName?<Text style={styles.cardText}>Parent: {row.parentName}</Text>:null}
                <Text style={styles.metaText}>Time in class: {formatAttendanceDuration(currentAttendanceDuration(row,attendanceClock))}</Text>
                {row.sessions?.map((session,index)=><Text style={styles.metaText} key={`${session.inAt}:${index}`}>In {formatAttendanceTime(session.inAt)}{session.outAt?` · Out ${formatAttendanceTime(session.outAt)}`:" · Currently in"}</Text>)}
                <TouchableOpacity style={[styles.smallButton,{backgroundColor:row.status==="present"?"#EAF7EF":"#FFF0F0"}]} onPress={()=>void toggleAttendance(row)}>
                  <Text style={[styles.smallButtonText,{color:row.status==="present"?"#438759":"#B44751"}]}>{row.status==="present"?"Check out · present":"Check in"}</Text>
                </TouchableOpacity>
              </View>
            ))}
            {!attendance.length?<Text style={styles.emptyText}>No students are assigned to this batch yet.</Text>:null}
          </>
        ) : (
          <>
            <Text style={styles.sectionTitle}>My attendance</Text>
            {attendance.map((row,index)=>(
              <View style={styles.card} key={`${row.studentId}:${row.date}:${row.id??index}`}>
                <Text style={styles.cardTitle}>{row.name}</Text>
                <Text style={styles.cardText}>{row.date??row.batchId} · {row.status==="present"?"Present":"Out"}</Text>
                <Text style={styles.metaText}>Time in class: {formatAttendanceDuration(currentAttendanceDuration(row,attendanceClock))}</Text>
                {row.sessions?.map((session,sessionIndex)=><Text style={styles.metaText} key={`${session.inAt}:${sessionIndex}`}>In {formatAttendanceTime(session.inAt)}{session.outAt?` · Out ${formatAttendanceTime(session.outAt)}`:" · Checkout not recorded"}</Text>)}
              </View>
            ))}
            {!attendance.length?<Text style={styles.emptyText}>No attendance has been recorded yet.</Text>:null}
          </>
        )}
        <Text style={styles.sectionTitle}>{user.role==="student"?"My marks":user.role==="parent"?"Linked student marks":"Test marks"}</Text>
        {marks.map(mark=>(
          <View style={styles.card} key={mark.id}>
            <Text style={styles.cardTitle}>{mark.testName}</Text>
            <Text style={styles.cardText}>{mark.studentName} · {mark.score} / {mark.maxScore}</Text>
          </View>
        ))}
        {!marks.length?<Text style={styles.emptyText}>No test marks are available yet.</Text>:null}
      </View>
    );
  };

  const renderProfile = () => (
    <View>
      <Text style={styles.sectionTitle}>Profile & notifications</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{user.name}</Text>
        <Text style={styles.cardText}>{user.email}</Text>
        <Text style={styles.metaText}>{user.role}</Text>
        <TextInput style={[styles.input, { marginTop: 12 }]} value={profileName} onChangeText={setProfileName} placeholder="Full name" />
        <TouchableOpacity style={styles.smallButton} onPress={() => void updateProfile(profileName)}><Text style={styles.smallButtonText}>Update name</Text></TouchableOpacity>
      </View>
      {notifications.map(item => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardText}>{item.message}</Text>
          {!item.read && <TouchableOpacity onPress={() => void markNotificationRead(item.id)}><Text style={styles.linkText}>Mark read</Text></TouchableOpacity>}
        </View>
      ))}
      <TouchableOpacity style={styles.logoutButton} onPress={logout}><Text style={styles.logoutText}>Sign out</Text></TouchableOpacity>
    </View>
  );

  const tabs = user.role==="parent" ? [
    { label: "Home", render: renderHome },
    { label: "Live", render: renderLiveClasses },
    { label: "Attendance", render: renderAttendance },
    { label: "Profile", render: renderProfile },
  ] : [
    { label: "Home", render: renderHome },
    { label: "Classes", render: renderClasses },
    { label: "Reels", render: renderReels },
    { label: "Tests", render: renderTests },
    { label: "Live", render: renderLiveClasses },
    { label: "Attendance", render: renderAttendance },
    { label: "Profile", render: renderProfile },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View><Text style={styles.eyebrow}>MASTER POINT</Text><Text style={styles.title}>Welcome, {user.name.split(" ")[0]}</Text></View>
        <TouchableOpacity style={styles.avatar} onPress={() => setTab("Profile")}><Text style={styles.avatarText}>{user.avatar || user.name.slice(0, 2).toUpperCase()}</Text></TouchableOpacity>
      </View>
      {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {loading ? <ActivityIndicator style={{ marginBottom: 16 }} color="#6656D4" /> : tabs.find(item => item.label === tab)?.render()}
      </ScrollView>
      <View style={styles.tabs}>
        {tabs.map(item => (
          <TouchableOpacity key={item.label} style={styles.tab} onPress={() => setTab(item.label)}>
            <View style={[styles.tabDot, tab === item.label && styles.tabDotActive]} />
            <Text style={[styles.tabText, tab === item.label && styles.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F7F8FC" },
  loginContainer: { flex: 1, justifyContent: "center", padding: 24 },
  brand: { flexDirection: "row", alignItems: "center", marginBottom: 32 },
  brandMark: { width: 42, height: 42, borderRadius: 12, backgroundColor: "#6656D4", color: "#fff", textAlign: "center", textAlignVertical: "center", lineHeight: 42, fontWeight: "800" },
  brandName: { marginLeft: 10, color: "#202337", fontSize: 18, fontWeight: "800" },
  loginTitle: { color: "#202337", fontSize: 28, fontWeight: "800", marginBottom: 6 },
  muted: { color: "#777B8D", marginBottom: 24 },
  input: { height: 52, borderRadius: 12, borderWidth: 1, borderColor: "#DDE0EA", backgroundColor: "#fff", paddingHorizontal: 14, marginBottom: 12, color: "#202337" },
  primaryButton: { height: 52, borderRadius: 12, backgroundColor: "#6656D4", alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryButtonText: { color: "#fff", fontWeight: "800" },
  helpText: { color: "#777B8D", textAlign: "center", marginTop: 16, lineHeight: 20 },
  error: { color: "#B42318", marginBottom: 8 },
  errorBanner: { marginHorizontal: 20, marginBottom: 8, color: "#B42318", backgroundColor: "#FEF3F2", borderRadius: 8, padding: 10 },
  container: { padding: 20, paddingBottom: 30 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10 },
  eyebrow: { color: "#9A9DAA", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  title: { color: "#202337", fontSize: 23, fontWeight: "800", marginTop: 5 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#ECE9FB", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#6656D4", fontWeight: "800" },
  sectionTitle: { color: "#202337", fontSize: 17, fontWeight: "800", marginTop: 8, marginBottom: 12 },
  statsGrid: { flexDirection: "row", gap: 8, marginBottom: 12 },
  statCard: { flex: 1, borderRadius: 14, backgroundColor: "#fff", padding: 14 },
  statValue: { color: "#6656D4", fontSize: 20, fontWeight: "800" },
  statLabel: { color: "#777B8D", fontSize: 11, marginTop: 4 },
  card: { borderRadius: 16, backgroundColor: "#fff", padding: 16, marginBottom: 10 },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { color: "#202337", fontSize: 16, fontWeight: "800", flexShrink: 1 },
  cardText: { color: "#777B8D", fontSize: 13, lineHeight: 20, marginTop: 5 },
  metaText: { color: "#9A9DAA", fontSize: 12, marginTop: 8 },
  pill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4, overflow: "hidden", fontSize: 10, textTransform: "uppercase" },
  pillFree: { backgroundColor: "#EAF7EF", color: "#16803A" },
  pillPaid: { backgroundColor: "#EFEAFD", color: "#6656D4" },
  linkText: { color: "#6656D4", fontWeight: "700", marginTop: 10 },
  classStatus: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, overflow: "hidden", fontSize: 10, fontWeight: "700" },
  classUpcoming: { backgroundColor: "#EEF1FF", color: "#6975C8" },
  classLive: { backgroundColor: "#EAF7EF", color: "#438759" },
  classEnded: { backgroundColor: "#F1F2F6", color: "#85899A" },
  liveClassPlayer: { height: 220, overflow: "hidden", borderRadius: 10, marginTop: 12, backgroundColor: "#171824" },
  liveClassWebView: { flex: 1, backgroundColor: "#171824" },
  smallButton: { alignSelf: "flex-start", borderRadius: 8, backgroundColor: "#6656D4", paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 },
  smallButtonText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  logoutButton: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: "#DCDEE8", alignItems: "center", justifyContent: "center", marginTop: 8 },
  logoutText: { color: "#B42318", fontWeight: "800" },
  emptyText: { color: "#8B8E9B", fontSize: 13, lineHeight: 20, padding: 16 },
  tabs: { height: 68, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#ECEEF4", flexDirection: "row", paddingBottom: 5 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabDot: { width: 18, height: 5, borderRadius: 5, backgroundColor: "#D5D7DF", marginBottom: 5 },
  tabDotActive: { backgroundColor: "#6656D4" },
  tabText: { color: "#A3A6B2", fontSize: 9, fontWeight: "700" },
  tabTextActive: { color: "#6656D4" },
});
