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
type Account = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  avatar: string;
};

const memoryUsers: Account[] = [];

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
const batches: { id:string; name:string; description:string; fee:number; type:"free"|"paid"; status:string; students:number; progress:number; accent:string; nextClass:string }[] = [];
const subjects: { id:string; batchId:string; name:string; lectures:number; completed:number; reels:number; accent:string }[] = [];
const reels: { id:string; batchId:string; subjectId:string; title:string; description:string; sequenceNumber:number; duration:number; thumbnail:string }[] = [];

const reelProgress = new Map<string, { reelId: string; watchedSeconds: number; completed: boolean }[]>();
const lectureProgress = new Map<string, { lectureId: string; watchedSeconds: number; completed: boolean }[]>();

const lectures: { id:string; batchId:string; subjectId:string; title:string; chapter:string; duration:string; serialNumber:number; status:string }[] = [];
const notes: { id:string; batchId:string; subjectId:string; title:string; type:string; size:string; downloadable:boolean }[] = [];
const tests: { id:string; batchId:string; subjectId:string; title:string; durationMinutes:number; status:string; questionCount:number; negativeMarking:boolean }[] = [];
const liveClasses: { id:string; batchId:string; title:string; teacher:string; startsAt:string; status:string; meetingUrl:string }[] = [];
const payments: { id:string; studentId:string; batchId:string; amount:number; status:string; createdAt:string }[] = [];
const notifications: { id:string; title:string; message:string; createdAt:string; read:boolean }[] = [];
const memoryResetTokens = new Map<string, { userId:string; expiresAt:number }>();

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
  res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected", timestamp: new Date().toISOString() });
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1), deviceId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid login details", errors: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const storedUser = mongoose.connection.readyState === 1 ? await UserModel.findOne({ email, status:"active" }) : null;
  const user = storedUser ?? memoryUsers.find((item) => item.email.toLowerCase() === email);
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
  const userId = req.user?.id ?? "";
  const storedUser = mongoose.connection.readyState === 1 && mongoose.isValidObjectId(userId) ? await UserModel.findById(userId) : null;
  const user = storedUser ?? memoryUsers.find((item) => item.id === userId);
  if (!user) {
    res.status(404).json({ message: "User not found" });
    return;
  }
  res.json({ id: "id" in user ? user.id : user._id.toString(), name: user.name, email: user.email, role: user.role, avatar: user.avatar });
});

app.post("/api/auth/register", (_req, res) => {
  res.status(403).json({ message:"Public registration is disabled. Ask an administrator to create your account." });
});

function isAllowedWebOrigin(origin: string): boolean {
  return configuredOrigins.includes(origin) || /^https:\/\/[a-z0-9-]+-5173\.app\.github\.dev$/i.test(origin);
}

app.get("/api/admin/users", requireAuth, requireRole("admin"), async (_req, res) => {
  if (mongoose.connection.readyState === 1) {
    const users = await UserModel.find().select("name email role status avatar").sort({ name:1 }).lean();
    res.json({ data:users.map((user) => ({ id:String(user._id), name:user.name, email:user.email, role:user.role, status:user.status, avatar:user.avatar })) });
    return;
  }
  res.json({ data:memoryUsers.map(({ id, name, email, role, avatar }) => ({ id, name, email, role, status:"active", avatar })) });
});

app.post("/api/admin/users", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({
    name:z.string().trim().min(2),
    email:z.string().email(),
    password:z.string().min(10),
    role:z.enum(["student","teacher"]),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message:"Enter a name, valid email, password with at least 10 characters, and student or teacher role.", errors:parsed.error.flatten() });
    return;
  }

  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  const avatar = name.split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  if (mongoose.connection.readyState === 1) {
    if (await UserModel.exists({ email })) {
      res.status(409).json({ message:"An account with this email already exists" });
      return;
    }
    const created = await UserModel.create({ name, email, passwordHash, role:parsed.data.role, avatar });
    res.status(201).json({
      message:`${parsed.data.role === "teacher" ? "Teacher" : "Student"} account created`,
      data:{ id:created._id.toString(), name:created.name, email:created.email, role:created.role, status:created.status, avatar:created.avatar },
    });
    return;
  }

  if (memoryUsers.some((item)=>item.email.toLowerCase()===email)) {
    res.status(409).json({ message:"An account with this email already exists" });
    return;
  }
  const created:Account={ id:crypto.randomUUID(), name, email, passwordHash, role:parsed.data.role, avatar };
  memoryUsers.push(created);
  res.status(201).json({
    message:`${parsed.data.role === "teacher" ? "Teacher" : "Student"} account created`,
    data:{ id:created.id, name:created.name, email:created.email, role:created.role, status:"active", avatar:created.avatar },
  });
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
  const user = mongoose.connection.readyState === 1 && mongoose.isValidObjectId(userId) ? await UserModel.findById(userId) : null;
  const memoryUser = memoryUsers.find((item) => item.id === userId);
  if (!user && !memoryUser) { res.status(404).json({ message:"User not found" }); return; }
  const targetUser = user ?? memoryUser;
  if (!targetUser) { res.status(404).json({ message:"User not found" }); return; }
  const resetUserId = user ? user._id.toString() : memoryUser?.id ?? userId;

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now()+30*60*1000);
  if (mongoose.connection.readyState === 1) {
    await PasswordResetTokenModel.deleteMany({ userId:resetUserId });
    await PasswordResetTokenModel.create({ tokenHash, userId:resetUserId, expiresAt });
  } else {
    for (const [hash, record] of memoryResetTokens) if (record.userId===resetUserId) memoryResetTokens.delete(hash);
    memoryResetTokens.set(tokenHash,{ userId:resetUserId, expiresAt:expiresAt.getTime() });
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
      memoryResetTokens.delete(tokenHash);
      res.status(502).json({ message:"Email provider could not deliver the reset link. Check the Resend sender configuration and try again." });
      return;
    }
    res.status(201).json({ message:`Password reset link sent to ${targetUser.email}`, delivery:"sent", expiresInMinutes:30 });
  } catch (error) {
    await PasswordResetTokenModel.deleteOne({ tokenHash });
    memoryResetTokens.delete(tokenHash);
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
    const resetToken = memoryResetTokens.get(tokenHash);
    if (resetToken && resetToken.expiresAt>Date.now()) userId=resetToken.userId;
    memoryResetTokens.delete(tokenHash);
  }
  if (!userId) { res.status(400).json({ message:"This password reset link is invalid, expired, or already used" }); return; }
  const passwordHash = bcrypt.hashSync(parsed.data.password,10);
  if (mongoose.connection.readyState === 1) {
    const updated = mongoose.isValidObjectId(userId) ? await UserModel.findByIdAndUpdate(userId,{ passwordHash },{ new:true }) : null;
    if (!updated) { res.status(400).json({ message:"The account for this reset link no longer exists" }); return; }
  } else {
    const user = memoryUsers.find((item)=>item.id===userId);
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
  if (!req.query.subjectId || !req.query.batchId) {
    res.json({ data:[], nextReel:null, completedCount:0, remainingCount:0 });
    return;
  }
  const subjectId = String(req.query.subjectId);
  const batchId = String(req.query.batchId);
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
  res.json({ data:test });
});
app.post("/api/tests/:testId/submit", requireAuth, (req, res) => {
  if (!tests.some((item) => item.id === req.params.testId)) { res.status(404).json({message:"Test not found"}); return; }
  const parsed = z.object({ answers:z.record(z.string(), z.union([z.string(),z.number(),z.boolean()])) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({message:"Invalid submission"}); return; }
  res.status(501).json({message:"Test submission storage and scoring are not configured"});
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
  res.json({ data:req.user?.role==="admin"?payments:payments.filter(item=>item.studentId===req.user?.id) });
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
    stats: { batches:batches.length, subjects:subjects.length, lectures:lectures.length, reels:reels.length, tests:tests.length, liveClasses:liveClasses.length, payments:payments.length, notifications:notifications.length },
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
      console.error("MongoDB connection failed; running with temporary in-memory account storage", error instanceof Error ? error.message : "");
    }
  } else {
    console.warn("MONGODB_URI not set; accounts and content will not persist across restarts");
  }
  app.listen(port, "0.0.0.0", () => console.log(`API listening on http://localhost:${port}`));
}

void start();
