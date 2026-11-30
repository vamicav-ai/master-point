import bcrypt from "bcryptjs";
import cors from "cors";
import dotenv from "dotenv";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import morgan from "morgan";
import crypto from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });

const app = express();
const port = Number(process.env.PORT ?? 5000);
const jwtSecret = process.env.JWT_ACCESS_SECRET ?? "development-only-change-me";

app.use(helmet({ crossOriginResourcePolicy: false }));
const configuredOrigins = (process.env.CORS_ORIGIN ?? "http://localhost:5173").split(",").map((origin) => origin.trim());
app.use(cors({
  origin(origin, callback) {
    const isCodespacesWebOrigin = origin !== undefined && /^https:\/\/[a-z0-9-]+-5173\.app\.github\.dev$/i.test(origin);
    callback(null, origin === undefined || configuredOrigins.includes(origin) || isCodespacesWebOrigin);
  },
}));
app.use(express.json({ limit: "2mb" }));
app.use(morgan("dev"));

type Role = "student" | "teacher" | "admin";
type DemoUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  avatar: string;
};

const demoUsers: DemoUser[] = [
  {
    id: "student-1",
    name: "Rahul Sharma",
    email: "student@masterpoint.com",
    passwordHash: bcrypt.hashSync("Student@123", 10),
    role: "student",
    avatar: "RS",
  },
  {
    id: "teacher-1",
    name: "Priya Singh",
    email: "teacher@masterpoint.com",
    passwordHash: bcrypt.hashSync("Teacher@123", 10),
    role: "teacher",
    avatar: "PS",
  },
  {
    id: "admin-1",
    name: "Master Point Admin",
    email: "admin@masterpoint.com",
    passwordHash: bcrypt.hashSync("Admin@123", 10),
    role: "admin",
    avatar: "MP",
  },
];

const UserSchema = new mongoose.Schema({
  name: { type:String, required:true },
  email: { type:String, required:true, unique:true, lowercase:true, trim:true },
  passwordHash: { type:String, required:true },
  role: { type:String, enum:["student","teacher","admin"], required:true },
  status: { type:String, enum:["active","inactive"], default:"active" },
  avatar: { type:String, default:"" },
}, { timestamps:true });
const UserModel = mongoose.models.User ?? mongoose.model("User", UserSchema);

const PasswordResetTokenSchema = new mongoose.Schema({
  tokenHash: { type:String, required:true, unique:true },
  userId: { type:String, required:true },
  expiresAt: { type:Date, required:true, index:{ expires:0 } },
}, { timestamps:true });
const PasswordResetTokenModel = mongoose.models.PasswordResetToken ?? mongoose.model("PasswordResetToken", PasswordResetTokenSchema);
const demoResetTokens = new Map<string, { userId:string; expiresAt:number }>();

const batches = [
  { id: "batch-10-science", name: "Class 10 Science", description: "Complete science preparation for boards", fee: 999, type: "paid", status: "active", students: 284, progress: 68, accent: "violet", nextClass: "Today, 5:30 PM" },
  { id: "batch-10-maths", name: "Class 10 Mathematics", description: "Concept-first maths for every chapter", fee: 0, type: "free", status: "active", students: 412, progress: 54, accent: "cyan", nextClass: "Tomorrow, 4:00 PM" },
  { id: "batch-jee", name: "JEE 2027 Foundation", description: "Physics, chemistry and maths for JEE", fee: 4999, type: "paid", status: "active", students: 156, progress: 32, accent: "orange", nextClass: "Fri, 6:00 PM" },
];

const subjects = [
  { id: "physics", batchId: "batch-10-science", name: "Physics", lectures: 42, completed: 31, reels: 24, accent: "violet" },
  { id: "chemistry", batchId: "batch-10-science", name: "Chemistry", lectures: 38, completed: 24, reels: 18, accent: "cyan" },
  { id: "biology", batchId: "batch-10-science", name: "Biology", lectures: 35, completed: 17, reels: 20, accent: "emerald" },
];

const reels = [
  { id: "reel-1", batchId: "batch-10-science", subjectId: "physics", title: "Newton's First Law", description: "Why objects resist a change in motion.", sequenceNumber: 1, duration: 45, thumbnail: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=900&q=80" },
  { id: "reel-2", batchId: "batch-10-science", subjectId: "physics", title: "Friction in One Minute", description: "Static and kinetic friction made simple.", sequenceNumber: 2, duration: 38, thumbnail: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=900&q=80" },
  { id: "reel-3", batchId: "batch-10-science", subjectId: "physics", title: "Work and Energy", description: "Understand the work-energy theorem.", sequenceNumber: 3, duration: 52, thumbnail: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=900&q=80" },
];

const reelProgress = new Map<string, { reelId: string; watchedSeconds: number; completed: boolean }[]>();
const lectureProgress = new Map<string, { lectureId: string; watchedSeconds: number; completed: boolean }[]>();

const lectures = [
  { id:"lecture-1", batchId:"batch-10-science", subjectId:"physics", title:"Newton's Laws of Motion", chapter:"Chapter 1", duration:"18:24", serialNumber:1, status:"published" },
  { id:"lecture-2", batchId:"batch-10-science", subjectId:"physics", title:"Work, Energy and Power", chapter:"Chapter 2", duration:"24:10", serialNumber:2, status:"published" },
  { id:"lecture-3", batchId:"batch-10-science", subjectId:"physics", title:"Reflection and Refraction", chapter:"Chapter 3", duration:"32:45", serialNumber:3, status:"published" },
];
const notes = [
  { id:"note-1", batchId:"batch-10-science", subjectId:"physics", title:"Newton's Laws - Revision PDF", type:"pdf", size:"2.4 MB", downloadable:true },
  { id:"note-2", batchId:"batch-10-science", subjectId:"physics", title:"Class 10 Science Formula Sheet", type:"pdf", size:"1.8 MB", downloadable:true },
];
const tests = [
  { id:"test-1", batchId:"batch-10-science", subjectId:"physics", title:"Chapter 1: Motion", durationMinutes:30, status:"available", questionCount:20, negativeMarking:true },
  { id:"test-2", batchId:"batch-10-science", subjectId:"physics", title:"Electricity Practice", durationMinutes:45, status:"upcoming", questionCount:30, negativeMarking:true },
];
const liveClasses = [
  { id:"live-1", batchId:"batch-10-science", title:"Electromagnetic Waves", teacher:"Priya Singh", startsAt:"2026-11-30T17:30:00+05:30", status:"live", meetingUrl:"https://meet.example.com/live-1" },
  { id:"live-2", batchId:"batch-10-science", title:"Organic Chemistry", teacher:"Amit Verma", startsAt:"2026-12-01T19:00:00+05:30", status:"scheduled", meetingUrl:"" },
];
const payments = [
  { id:"INV-2026-1842", studentId:"student-1", batchId:"batch-10-science", amount:999, status:"paid", createdAt:"2026-11-30" },
  { id:"INV-2026-1790", studentId:"student-1", batchId:"batch-jee", amount:4999, status:"paid", createdAt:"2026-10-18" },
];
const notifications = [
  { id:"notification-1", title:"New lecture uploaded", message:"Physics: Electromagnetic Waves is now available.", createdAt:"2026-11-30T16:00:00Z", read:false },
  { id:"notification-2", title:"Test reminder", message:"Chapter 1: Motion test starts at 6:00 PM.", createdAt:"2026-11-30T15:00:00Z", read:false },
];

type AuthRequest = Request & { user?: { id: string; role: Role } };

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  try {
    const payload = jwt.verify(authorization.slice(7), jwtSecret) as { id: string; role: Role };
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired session" });
  }
}

function requireRole(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ message: "You do not have permission for this action" });
      return;
    }
    next();
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "demo", timestamp: new Date().toISOString() });
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1), deviceId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid login details", errors: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const storedUser = mongoose.connection.readyState === 1 ? await UserModel.findOne({ email, status:"active" }) : null;
  const user = storedUser ?? demoUsers.find((item) => item.email.toLowerCase() === email);
  if (!user || !bcrypt.compareSync(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ message: "Incorrect email or password" });
    return;
  }
  const id = "id" in user ? user.id : user._id.toString();
  const token = jwt.sign({ id, role: user.role }, jwtSecret, { expiresIn: "7d" });
  res.json({
    token,
    user: { id, name: user.name, email: user.email, role: user.role, avatar: user.avatar },
  });
});

app.get("/api/auth/me", requireAuth, async (req: AuthRequest, res) => {
  const storedUser = mongoose.connection.readyState === 1 ? await UserModel.findById(req.user?.id) : null;
  const user = storedUser ?? demoUsers.find((item) => item.id === req.user?.id);
  if (!user) {
    res.status(404).json({ message: "User not found" });
    return;
  }
  res.json({ id: "id" in user ? user.id : user._id.toString(), name: user.name, email: user.email, role: user.role, avatar: user.avatar });
});

app.post("/api/auth/register", async (req, res) => {
  const parsed = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8), role: z.enum(["student", "teacher"]).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Registration details are invalid", errors: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (mongoose.connection.readyState === 1) {
    const existing = await UserModel.findOne({ email });
    if (existing) { res.status(409).json({ message:"An account with this email already exists" }); return; }
    const created = await UserModel.create({
      name:parsed.data.name,
      email,
      passwordHash:bcrypt.hashSync(parsed.data.password,10),
      role:parsed.data.role ?? "student",
      avatar:parsed.data.name.split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase(),
    });
    res.status(201).json({ message:"Registration complete", id:created._id.toString(), email:created.email });
    return;
  }
  res.status(201).json({ message: "Registration received", email });
});

function isAllowedWebOrigin(origin: string): boolean {
  return configuredOrigins.includes(origin) || /^https:\/\/[a-z0-9-]+-5173\.app\.github\.dev$/i.test(origin);
}

app.get("/api/admin/users", requireAuth, requireRole("admin"), async (_req, res) => {
  if (mongoose.connection.readyState === 1) {
    const users = await UserModel.find().select("name email role status avatar").sort({ name:1 }).lean();
    if (users.length > 0) {
      res.json({ data:users.map((user) => ({ id:String(user._id), name:user.name, email:user.email, role:user.role, status:user.status, avatar:user.avatar })) });
      return;
    }
  }
  res.json({ data:demoUsers.map(({ id, name, email, role, avatar }) => ({ id, name, email, role, status:"active", avatar })) });
});

app.post("/api/admin/users/:userId/password-reset-link", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({ origin:z.string().url().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message:"Invalid website origin" }); return; }
  const appOrigin = process.env.APP_URL ?? parsed.data.origin ?? configuredOrigins[0];
  const normalizedAppOrigin = appOrigin ? new URL(appOrigin).origin : "";
  const configuredAppOrigin = process.env.APP_URL ? new URL(process.env.APP_URL).origin : "";
  if (!normalizedAppOrigin || (normalizedAppOrigin !== configuredAppOrigin && !isAllowedWebOrigin(normalizedAppOrigin))) {
    res.status(400).json({ message:"Configure APP_URL or use the website from an allowed origin" });
    return;
  }

  const userId = String(req.params.userId);
  let user = mongoose.connection.readyState === 1 ? await UserModel.findById(userId) : null;
  const demoUser = demoUsers.find((item) => item.id === userId);
  if (!user && demoUser && mongoose.connection.readyState === 1) {
    user = await UserModel.findOneAndUpdate(
      { email:demoUser.email },
      { $setOnInsert:{ name:demoUser.name, email:demoUser.email, passwordHash:demoUser.passwordHash, role:demoUser.role, avatar:demoUser.avatar, status:"active" } },
      { upsert:true, new:true },
    );
  }
  if (!user && !demoUser) { res.status(404).json({ message:"User not found" }); return; }
  const targetUser = user ?? demoUser;
  if (!targetUser) { res.status(404).json({ message:"User not found" }); return; }
  const resetUserId = user ? user._id.toString() : userId;

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now()+30*60*1000);
  if (mongoose.connection.readyState === 1) {
    await PasswordResetTokenModel.deleteMany({ userId:resetUserId });
    await PasswordResetTokenModel.create({ tokenHash, userId:resetUserId, expiresAt });
  } else {
    for (const [hash, record] of demoResetTokens) if (record.userId===resetUserId) demoResetTokens.delete(hash);
    demoResetTokens.set(tokenHash,{ userId:resetUserId, expiresAt:expiresAt.getTime() });
  }

  const resetUrl = new URL("/", normalizedAppOrigin);
  resetUrl.searchParams.set("reset",rawToken);
  const emailApiKey = process.env.RESEND_API_KEY;
  if (!emailApiKey) {
    res.status(201).json({ message:"Reset link generated. Email is not configured; copy and send the link to the user.", resetUrl:resetUrl.toString(), delivery:"manual", expiresInMinutes:30 });
    return;
  }

  try {
    const emailResponse = await fetch("https://api.resend.com/emails",{
      method:"POST",
      headers:{ Authorization:`Bearer ${emailApiKey}`, "Content-Type":"application/json" },
      body:JSON.stringify({
        from:process.env.EMAIL_FROM ?? "Master Point <onboarding@resend.dev>",
        to:[targetUser.email],
        subject:"Reset your Master Point password",
        html:`<p>Hello ${targetUser.name.replace(/[&<>"]/g,"")},</p><p>An administrator requested a password reset for your account.</p><p><a href="${resetUrl.toString()}">Choose a new password</a></p><p>This one-time link expires in 30 minutes. If you did not expect this message, contact your administrator.</p>`,
      }),
    });
    if (!emailResponse.ok) {
      await PasswordResetTokenModel.deleteOne({ tokenHash });
      demoResetTokens.delete(tokenHash);
      res.status(502).json({ message:"Email provider could not deliver the reset link. Check the Resend sender configuration and try again." });
      return;
    }
    res.status(201).json({ message:`Password reset link sent to ${targetUser.email}`, delivery:"sent", expiresInMinutes:30 });
  } catch (error) {
    await PasswordResetTokenModel.deleteOne({ tokenHash });
    demoResetTokens.delete(tokenHash);
    console.error("Password reset email delivery failed", error);
    res.status(502).json({ message:"Email delivery failed. Check the server connection and try again." });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  const parsed = z.object({ token:z.string().min(20), password:z.string().min(10) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Use a password with at least 10 characters" }); return; }
  const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
  let userId: string | undefined;
  if (mongoose.connection.readyState === 1) {
    const resetToken = await PasswordResetTokenModel.findOneAndDelete({ tokenHash, expiresAt:{ $gt:new Date() } });
    userId = resetToken?.userId;
  } else {
    const resetToken = demoResetTokens.get(tokenHash);
    if (resetToken && resetToken.expiresAt>Date.now()) userId=resetToken.userId;
    demoResetTokens.delete(tokenHash);
  }
  if (!userId) { res.status(400).json({ message:"This password reset link is invalid, expired, or already used" }); return; }
  const passwordHash = bcrypt.hashSync(parsed.data.password,10);
  if (mongoose.connection.readyState === 1) {
    const updated = await UserModel.findByIdAndUpdate(userId,{ passwordHash },{ new:true });
    if (!updated) { res.status(400).json({ message:"The account for this reset link no longer exists" }); return; }
  } else {
    const user = demoUsers.find((item)=>item.id===userId);
    if (!user) { res.status(400).json({ message:"The account for this reset link no longer exists" }); return; }
    user.passwordHash=passwordHash;
  }
  res.json({ message:"Password changed successfully. You can now sign in with your new password." });
});

app.get("/api/batches", (_req, res) => res.json({ data: batches }));
app.get("/api/batches/:id", (req, res) => {
  const batch = batches.find((item) => item.id === req.params.id);
  if (!batch) {
    res.status(404).json({ message: "Batch not found" });
    return;
  }
  res.json({ data: batch, subjects: subjects.filter((item) => item.batchId === batch.id) });
});
app.post("/api/batches", requireAuth, requireRole("admin"), (req, res) => {
  const parsed = z.object({ name: z.string().min(2), description: z.string().optional(), fee: z.number().min(0), type: z.enum(["free", "paid"]) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid batch details" });
    return;
  }
  const batch = { id: `batch-${Date.now()}`, name: parsed.data.name, description: parsed.data.description ?? "", fee: parsed.data.fee, type: parsed.data.type, status: "active", students: 0, progress: 0, accent: "violet", nextClass: "Not scheduled" };
  batches.push(batch);
  res.status(201).json({ data: batch });
});

app.get("/api/subjects", (req, res) => {
  const filtered = req.query.batchId ? subjects.filter((item) => item.batchId === String(req.query.batchId)) : subjects;
  res.json({ data: filtered });
});

app.get("/api/reels", requireAuth, (req: AuthRequest, res) => {
  const subjectId = String(req.query.subjectId ?? "physics");
  const batchId = String(req.query.batchId ?? "batch-10-science");
  const progress = reelProgress.get(`${req.user?.id}:${batchId}:${subjectId}`) ?? [];
  const completedIds = new Set(progress.filter((item) => item.completed).map((item) => item.reelId));
  const eligible = reels.filter((item) => item.batchId === batchId && item.subjectId === subjectId).sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const nextReel = eligible.find((item) => !completedIds.has(item.id)) ?? eligible.at(-1);
  res.json({
    data: eligible,
    nextReel,
    completedCount: completedIds.size,
    remainingCount: Math.max(0, eligible.length - completedIds.size),
  });
});

app.post("/api/reels/:reelId/progress", requireAuth, (req: AuthRequest, res) => {
  const reel = reels.find((item) => item.id === req.params.reelId);
  if (!reel) {
    res.status(404).json({ message: "Reel not found" });
    return;
  }
  const parsed = z.object({ watchedSeconds: z.number().min(0), completed: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid progress details" });
    return;
  }
  const key = `${req.user?.id}:${reel.batchId}:${reel.subjectId}`;
  const progress = reelProgress.get(key) ?? [];
  const nextProgress = progress.filter((item) => item.reelId !== reel.id);
  nextProgress.push({ reelId: reel.id, watchedSeconds: parsed.data.watchedSeconds, completed: parsed.data.completed ?? parsed.data.watchedSeconds >= reel.duration });
  reelProgress.set(key, nextProgress);
  const nextReel = reels.filter((item) => item.batchId === reel.batchId && item.subjectId === reel.subjectId).sort((a, b) => a.sequenceNumber - b.sequenceNumber).find((item) => !nextProgress.some((entry) => entry.reelId === item.id && entry.completed));
  res.json({ data: nextProgress.find((item) => item.reelId === reel.id), nextReel: nextReel ?? null });
});

app.get("/api/lectures", requireAuth, (req, res) => {
  const filtered = req.query.batchId ? lectures.filter((item) => item.batchId === String(req.query.batchId)) : lectures;
  res.json({ data: filtered });
});
app.post("/api/lectures", requireAuth, requireRole("teacher", "admin"), (req, res) => {
  const parsed = z.object({ title:z.string().min(2), batchId:z.string(), subjectId:z.string(), chapter:z.string().optional(), videoUrl:z.string().url().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Invalid lecture details"}); return; }
  const lecture = { id:`lecture-${Date.now()}`, batchId:parsed.data.batchId, subjectId:parsed.data.subjectId, title:parsed.data.title, chapter:parsed.data.chapter ?? "Chapter", duration:"00:00", serialNumber:lectures.length+1, status:"pending" };
  lectures.push(lecture);
  res.status(201).json({ data:lecture });
});
app.post("/api/lectures/:lectureId/progress", requireAuth, (req: AuthRequest, res) => {
  const parsed = z.object({ watchedSeconds:z.number().min(0), completed:z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Invalid watch progress"}); return; }
  const lectureId = String(req.params.lectureId);
  const key = `${req.user?.id}:${lectureId}`;
  const entries = lectureProgress.get(key) ?? [];
  lectureProgress.set(key,[...entries.filter(item=>item.lectureId!==lectureId),{lectureId,watchedSeconds:parsed.data.watchedSeconds,completed:parsed.data.completed ?? false}]);
  res.json({ data:{ lectureId, ...parsed.data } });
});
app.get("/api/notes", requireAuth, (req, res) => {
  const filtered = req.query.subjectId ? notes.filter((item) => item.subjectId === String(req.query.subjectId)) : notes;
  res.json({ data:filtered });
});
app.get("/api/tests", requireAuth, (_req, res) => res.json({ data:tests }));
app.get("/api/tests/:testId", requireAuth, (req, res) => {
  const test = tests.find((item) => item.id === req.params.testId);
  if (!test) { res.status(404).json({message:"Test not found"}); return; }
  res.json({ data:test, questions:[
    { id:"q-1", type:"mcq", text:"Which quantity is a vector?", options:["Speed","Distance","Velocity","Time"], answerIndex:2, marks:1 },
    { id:"q-2", type:"true_false", text:"Mass remains constant everywhere.", options:["True","False"], answerIndex:0, marks:1 },
  ] });
});
app.post("/api/tests/:testId/submit", requireAuth, (req, res) => {
  const parsed = z.object({ answers:z.record(z.string(), z.union([z.string(),z.number(),z.boolean()])) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Invalid submission"}); return; }
  res.json({ data:{ submissionId:`submission-${Date.now()}`, score:2, maxScore:2, status:"evaluated", objectiveScore:2, descriptivePending:false } });
});
app.get("/api/live-classes", requireAuth, (_req, res) => res.json({ data:liveClasses }));
app.post("/api/live-classes", requireAuth, requireRole("teacher","admin"), (req, res) => {
  const parsed = z.object({ title:z.string().min(2), batchId:z.string(), teacher:z.string(), startsAt:z.string(), meetingUrl:z.string().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Invalid live class details"}); return; }
  const liveClass={id:`live-${Date.now()}`,title:parsed.data.title,batchId:parsed.data.batchId,teacher:parsed.data.teacher,startsAt:parsed.data.startsAt,meetingUrl:parsed.data.meetingUrl ?? "",status:"scheduled"};
  liveClasses.push(liveClass);
  res.status(201).json({data:liveClass});
});
app.get("/api/payments", requireAuth, (req:AuthRequest, res) => {
  res.json({ data:req.user?.role==="admin"?payments:payments.filter(item=>item.studentId==="student-1") });
});
app.post("/api/payments/verify", requireAuth, requireRole("student"), (req, res) => {
  const parsed = z.object({ razorpayOrderId:z.string(), razorpayPaymentId:z.string(), razorpaySignature:z.string(), batchId:z.string() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Payment verification data is incomplete"}); return; }
  res.json({data:{status:"pending_verification",batchId:parsed.data.batchId,message:"Configure Razorpay webhook and signature verification to activate the enrollment."}});
});
app.get("/api/notifications", requireAuth, (_req, res) => res.json({ data:notifications }));

app.get("/api/dashboard", requireAuth, (req: AuthRequest, res) => {
  const role = req.user?.role ?? "student";
  res.json({
    role,
    stats: role === "admin"
      ? { students: 2486, teachers: 42, batches: 18, revenue: 842400 }
      : role === "teacher"
        ? { batches: 6, subjects: 12, students: 486, pendingReviews: 18 }
        : { batches: 3, lecturesCompleted: 72, reelsCompleted: 20, averageScore: 86 },
  });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

async function start() {
  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      console.log("MongoDB connected");
    } catch (error) {
      console.warn("MongoDB unavailable; running in demo mode", error instanceof Error ? error.message : "");
    }
  } else {
    console.log("MONGODB_URI not set; running in demo mode");
  }
  app.listen(port, "0.0.0.0", () => console.log(`API listening on http://localhost:${port}`));
}

void start();
