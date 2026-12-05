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
import { getRuntimeConfig } from "./config.js";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });

export const app = express();
const config = getRuntimeConfig(process.env);
const { port, accessSecret: jwtSecret } = config;

app.use(helmet({ crossOriginResourcePolicy: false }));
const configuredOrigins = config.corsOrigins;
app.use(cors({
  origin(origin, callback) {
    const isCodespacesWebOrigin = !config.isProduction && origin !== undefined && /^https:\/\/[a-z0-9-]+-5173\.app\.github\.dev$/i.test(origin);
    callback(null, origin === undefined || configuredOrigins.includes(origin) || isCodespacesWebOrigin);
  },
}));

app.post("/api/payments/webhook", express.raw({ type:"application/json", limit:"1mb" }), async (req, res) => {
  const webhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    res.status(503).json({ message:"Payment webhook reconciliation is not configured" });
    return;
  }
  const signature=typeof req.headers["x-razorpay-signature"]==="string" ? req.headers["x-razorpay-signature"] : "";
  const body=Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  if (!/^[a-f0-9]{64}$/i.test(signature)) {
    res.status(400).json({ message:"Webhook signature is invalid" });
    return;
  }
  const expected=crypto.createHmac("sha256",webhookSecret).update(body).digest();
  const provided=Buffer.from(signature,"hex");
  if (provided.length!==expected.length || !crypto.timingSafeEqual(provided,expected)) {
    res.status(400).json({ message:"Webhook signature is invalid" });
    return;
  }

  let payload:unknown;
  try {
    payload=JSON.parse(body.toString("utf8"));
  } catch {
    res.status(400).json({ message:"Webhook payload is invalid" });
    return;
  }
  const parsed=z.object({
    event:z.string(),
    payload:z.object({
      payment:z.object({
        entity:z.object({
          id:z.string(),
          order_id:z.string(),
          amount:z.number().int().positive(),
          currency:z.string(),
          status:z.string(),
        }),
      }),
    }),
  }).safeParse(payload);
  if (!parsed.success) {
    res.status(400).json({ message:"Webhook payload is incomplete" });
    return;
  }
  if (parsed.data.event!=="payment.captured" || parsed.data.payload.payment.entity.status!=="captured") {
    res.status(200).json({ received:true });
    return;
  }
  const providerPayment=parsed.data.payload.payment.entity;
  const allPayments=await listLearningRecords<PaymentRecord>("payment",payments);
  const payment=allPayments.find(item=>item.orderId===providerPayment.order_id);
  if (!payment) {
    res.status(404).json({ message:"Payment order was not found" });
    return;
  }
  if (providerPayment.amount!==Math.round(payment.amount*100) || providerPayment.currency!=="INR") {
    res.status(400).json({ message:"Payment details do not match this order" });
    return;
  }
  payment.status="paid";
  payment.paymentId=providerPayment.id;
  await saveLearningRecord("payment",payment,payments,payment.studentId);

  const batch=await getBatch(payment.batchId);
  if (!batch) {
    res.status(404).json({ message:"The purchased batch no longer exists" });
    return;
  }
  if (mongoose.connection.readyState===1) {
    await BatchModel.updateOne({ id:batch.id,studentIds:{ $ne:payment.studentId } },{ $addToSet:{ studentIds:payment.studentId },$inc:{ students:1 } });
    if (mongoose.isValidObjectId(payment.studentId)) await UserModel.updateOne({ _id:payment.studentId },{ $addToSet:{ batchIds:batch.id } });
  } else {
    if (!batch.studentIds.includes(payment.studentId)) {
      batch.studentIds.push(payment.studentId);
      batch.students=batch.studentIds.length;
    }
    const user=memoryUsers.find(item=>item.id===payment.studentId);
    if (user && !user.batchIds.includes(batch.id)) user.batchIds.push(batch.id);
  }
  res.status(200).json({ received:true,status:"paid",batchId:batch.id });
});

app.use(express.json({ limit:"2mb" }));
app.use(morgan("dev"));

type Role = "student" | "parent" | "teacher" | "admin";
type Account = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  avatar: string;
  batchIds: string[];
  parentId?: string;
  status: "active"|"inactive";
};

const memoryUsers: Account[] = [];

const UserSchema = new mongoose.Schema({
  name: { type:String, required:true },
  email: { type:String, required:true, unique:true, lowercase:true, trim:true },
  passwordHash: { type:String, required:true },
  role: { type:String, enum:["student","parent","teacher","admin"], required:true },
  status: { type:String, enum:["active","inactive"], default:"active" },
  avatar: { type:String, default:"" },
  batchIds: { type:[String], default:[] },
  parentId: { type:String, default:"" },
}, { timestamps:true });
const UserModel = mongoose.models.User ?? mongoose.model("User", UserSchema);

const PasswordResetTokenSchema = new mongoose.Schema({
  tokenHash: { type:String, required:true, unique:true },
  userId: { type:String, required:true },
  expiresAt: { type:Date, required:true, index:{ expires:0 } },
}, { timestamps:true });
const PasswordResetTokenModel = mongoose.models.PasswordResetToken ?? mongoose.model("PasswordResetToken", PasswordResetTokenSchema);
type BatchRecord = { id:string; name:string; description:string; fee:number; type:"free"|"paid"; status:string; students:number; progress:number; accent:string; nextClass:string; teacherIds:string[]; studentIds:string[] };
const BatchSchema = new mongoose.Schema({
  id:{ type:String, required:true, unique:true, index:true },
  name:{ type:String, required:true, trim:true },
  description:{ type:String, default:"" },
  fee:{ type:Number, required:true, min:0 },
  type:{ type:String, enum:["free","paid"], required:true },
  status:{ type:String, default:"active" },
  students:{ type:Number, default:0 },
  progress:{ type:Number, default:0 },
  accent:{ type:String, default:"violet" },
  nextClass:{ type:String, default:"Not scheduled" },
  teacherIds:{ type:[String], default:[] },
  studentIds:{ type:[String], default:[] },
}, { timestamps:true });
const BatchModel = mongoose.models.Batch ?? mongoose.model("Batch", BatchSchema);
const batches: BatchRecord[] = [];
const subjects: { id:string; batchId:string; name:string; lectures:number; completed:number; reels:number; accent:string }[] = [];
const reels: { id:string; batchId:string; subjectId:string; title:string; description:string; sequenceNumber:number; duration:number; thumbnail:string; videoUrl:string }[] = [];

const reelProgress = new Map<string, { reelId: string; watchedSeconds: number; completed: boolean }[]>();
const lectureProgress = new Map<string, { lectureId: string; watchedSeconds: number; completed: boolean }[]>();

const lectures: { id:string; batchId:string; subjectId:string; title:string; chapter:string; duration:string; serialNumber:number; status:string; videoUrl:string }[] = [];
const notes: { id:string; batchId:string; subjectId:string; title:string; type:string; size:string; downloadable:boolean; resourceUrl:string }[] = [];
type TestQuestion={id:string;prompt:string;options:string[];correctOption:number;points:number;explanation?:string};
type TestRecord={id:string;batchId:string;subjectId:string;title:string;durationMinutes:number;status:string;questionCount:number;negativeMarking:boolean;questions:TestQuestion[];startAt?:string;endAt?:string};
function testWindowMessage(test:Pick<TestRecord,"startAt"|"endAt">,now=Date.now()):string|undefined {
  if(test.startAt&&now<Date.parse(test.startAt))return `This test opens on ${new Date(test.startAt).toLocaleString()}`;
  if(test.endAt&&now>=Date.parse(test.endAt))return "This test is closed";
  return undefined;
}
const tests: TestRecord[] = [];
const liveClasses: { id:string; batchId:string; title:string; teacher:string; startsAt:string; durationMinutes:number; status:string; meetingUrl:string }[] = [];
type PaymentRecord={id:string;studentId:string;batchId:string;amount:number;status:"created"|"paid";createdAt:string;orderId?:string;paymentId?:string};
const payments: PaymentRecord[] = [];
type NotificationRecord={id:string;studentId:string;title:string;message:string;createdAt:string;read:boolean};
const notifications: NotificationRecord[] = [];
const memoryResetTokens = new Map<string, { userId:string; expiresAt:number }>();

type LearningKind = "subject"|"reel"|"lecture"|"note"|"test"|"submission"|"attendance"|"liveClass"|"payment"|"notification"|"progress";
type LearningRecord = { id:string; batchId?:string; studentId?:string; [key:string]:unknown };
type ReelProgressRecord=LearningRecord & { kind:"reel";studentId:string;batchId:string;subjectId:string;reelId:string;watchedSeconds:number;completed:boolean };
type LectureProgressRecord=LearningRecord & { kind:"lecture";studentId:string;batchId:string;lectureId:string;watchedSeconds:number;completed:boolean };
type ProgressRecord=ReelProgressRecord|LectureProgressRecord;
type AttendanceSession={inAt:string;outAt?:string};
type AttendanceRecord=LearningRecord & { kind:"attendance";studentId:string;batchId:string;date:string;status:"present"|"out";updatedAt:string;marked:boolean;markedBy:string;sessions?:AttendanceSession[] };
type TestQuestionReview={questionId:string;prompt:string;selectedOption?:number;selectedAnswer?:string;correctOption:number;correctAnswer:string;correct:boolean;explanation:string};
type TestSubmission=LearningRecord & { studentId:string;testId:string;batchId:string;score:number;maxScore:number;submittedAt:string;attemptNumber?:number;answers?:Record<string,number>;questionResults?:TestQuestionReview[] };

function reviewTestAnswers(questions:TestQuestion[],answers:Record<string,number>={}):TestQuestionReview[]{
  return questions.map(question=>{
    const selectedOption=answers[question.id];
    return {
      questionId:question.id,
      prompt:question.prompt,
      ...(selectedOption!==undefined?{selectedOption,selectedAnswer:question.options[selectedOption]}:{}),
      correctOption:question.correctOption,
      correctAnswer:question.options[question.correctOption],
      correct:selectedOption===question.correctOption,
      explanation:question.explanation??"",
    };
  });
}
const LearningRecordSchema = new mongoose.Schema({
  kind:{ type:String, required:true },
  id:{ type:String, required:true },
  batchId:{ type:String, default:"" },
  ownerId:{ type:String, default:"" },
  payload:{ type:mongoose.Schema.Types.Mixed, required:true },
}, { timestamps:true });
LearningRecordSchema.index({ kind:1, id:1 }, { unique:true });
LearningRecordSchema.index({ kind:1, batchId:1, ownerId:1 });
const LearningRecordModel = mongoose.models.LearningRecord ?? mongoose.model("LearningRecord", LearningRecordSchema);
const learningProgress:ProgressRecord[]=[];
const learningSubmissions:TestSubmission[]=[];
const attendanceRecords:AttendanceRecord[]=[];

function attendanceSummary(record:AttendanceRecord|undefined,now=Date.now()){
  const recordedSessions=record?.sessions??(record?.status==="present"?[{inAt:record.updatedAt}]:[]);
  const sessions=recordedSessions.map(session=>{
    const start=Date.parse(session.inAt);
    const end=session.outAt?Date.parse(session.outAt):now;
    return {...session,durationSeconds:Math.max(0,Math.floor((end-start)/1000))};
  });
  return {sessions,totalPresentSeconds:sessions.reduce((total,session)=>total+session.durationSeconds,0)};
}

async function listLearningRecords<T extends LearningRecord>(
  kind:LearningKind,
  fallback:T[],
  filters:{batchId?:string;ownerId?:string;ownerIds?:string[]}={},
):Promise<T[]> {
  if (mongoose.connection.readyState === 1) {
    const query:Record<string,unknown>={ kind };
    if (filters.batchId) query.batchId=filters.batchId;
    if (filters.ownerId) query.ownerId=filters.ownerId;
    if (filters.ownerIds) query.ownerId={ $in:filters.ownerIds };
    const records=await LearningRecordModel.find(query).sort({ createdAt:1 }).lean();
    return records.map(record=>record.payload as T);
  }
  return fallback.filter(record=>
    (!filters.batchId || record.batchId===filters.batchId) &&
    (!filters.ownerId || record.studentId===filters.ownerId || record.id===filters.ownerId) &&
    (!filters.ownerIds || filters.ownerIds.includes(record.studentId??"")),
  );
}

async function saveLearningRecord<T extends LearningRecord>(
  kind:LearningKind,
  record:T,
  fallback:T[],
  ownerId="",
):Promise<void> {
  if (mongoose.connection.readyState === 1) {
    await LearningRecordModel.updateOne(
      { kind, id:record.id },
      { $set:{ batchId:record.batchId ?? "", ownerId, payload:record } },
      { upsert:true },
    );
    return;
  }
  const index=fallback.findIndex(item=>item.id===record.id);
  if (index<0) fallback.push(record);
  else fallback[index]=record;
}

async function deleteLearningRecord(kind:LearningKind,id:string,fallback:LearningRecord[]):Promise<void> {
  if (mongoose.connection.readyState===1) {
    await LearningRecordModel.deleteOne({ kind,id });
    return;
  }
  const index=fallback.findIndex(item=>item.id===id);
  if(index>=0)fallback.splice(index,1);
}

async function deleteRelatedLearningRecords(
  kind:LearningKind,
  field:string,
  value:string,
  fallback:LearningRecord[],
):Promise<void> {
  if (mongoose.connection.readyState===1) {
    await LearningRecordModel.deleteMany({ kind,[`payload.${field}`]:value });
    return;
  }
  for(let index=fallback.length-1;index>=0;index-=1){
    if(fallback[index][field]===value)fallback.splice(index,1);
  }
}

async function removeManagedContent(
  req:AuthRequest,
  res:Response,
  kind:"lecture"|"reel"|"note"|"test"|"liveClass",
  fallback:LearningRecord[],
  label:string,
):Promise<void> {
  const id=String(req.params.contentId);
  const record=(await listLearningRecords(kind,fallback)).find(item=>item.id===id);
  if(!record){
    res.status(404).json({ message:`${label} not found` });
    return;
  }
  const role=req.user?.role??"teacher";
  if(!await hasBatchAccess(req.user?.id??"",role,record.batchId??"")){
    res.status(403).json({ message:`You can only delete ${label.toLowerCase()} from your assigned batches` });
    return;
  }
  await deleteLearningRecord(kind,id,fallback);
  if(kind==="lecture"){
    await deleteRelatedLearningRecords("progress","lectureId",id,learningProgress);
    const remaining=await listLearningRecords("lecture",lectures,{ batchId:record.batchId });
    remaining.sort((a,b)=>a.serialNumber-b.serialNumber);
    for(let index=0;index<remaining.length;index+=1){
      if(remaining[index].serialNumber!==index+1){
        remaining[index].serialNumber=index+1;
        await saveLearningRecord("lecture",remaining[index],lectures);
      }
    }
  }else if(kind==="reel"){
    await deleteRelatedLearningRecords("progress","reelId",id,learningProgress);
    const remaining=await listLearningRecords("reel",reels,{ batchId:record.batchId });
    remaining.sort((a,b)=>a.sequenceNumber-b.sequenceNumber);
    for(let index=0;index<remaining.length;index+=1){
      if(remaining[index].sequenceNumber!==index+1){
        remaining[index].sequenceNumber=index+1;
        await saveLearningRecord("reel",remaining[index],reels);
      }
    }
  }else if(kind==="test"){
    await deleteRelatedLearningRecords("submission","testId",id,learningSubmissions);
  }
  res.json({ message:`${label} deleted` });
}

async function getBatch(batchId:string):Promise<BatchRecord|undefined> {
  if (mongoose.connection.readyState===1) {
    const record=await BatchModel.findOne({ id:batchId }).lean();
    return record ? {
      id:record.id,name:record.name,description:record.description,fee:record.fee,type:record.type as "free"|"paid",
      status:record.status,students:record.students,progress:record.progress,accent:record.accent,nextClass:record.nextClass,
      teacherIds:record.teacherIds ?? [],studentIds:record.studentIds ?? [],
    } : undefined;
  }
  return batches.find(batch=>batch.id===batchId);
}

async function hasBatchAccess(userId:string,role:Role,batchId:string):Promise<boolean> {
  if (role==="admin") return true;
  const batch=await getBatch(batchId);
  if (!batch) return false;
  if(role==="teacher")return batch.teacherIds.includes(userId);
  if(role==="parent")return (await getAccessibleBatchIds({id:userId,role}))?.includes(batchId)??false;
  return batch.studentIds.includes(userId);
}

async function getAccessibleBatchIds(user:{id:string;role:Role}):Promise<string[]|null> {
  if (user.role==="admin") return null;
  if(user.role==="parent"){
    const childBatchIds=mongoose.connection.readyState===1
      ? (await UserModel.find({parentId:user.id,role:"student"}).select("batchIds").lean()).flatMap(child=>child.batchIds??[])
      : memoryUsers.filter(account=>account.parentId===user.id&&account.role==="student").flatMap(child=>child.batchIds);
    return [...new Set(childBatchIds)];
  }
  if (mongoose.connection.readyState===1) {
    const key=user.role==="teacher"?"teacherIds":"studentIds";
    return BatchModel.find({ [key]:user.id }).distinct("id");
  }
  return batches.filter(batch=>(user.role==="teacher"?batch.teacherIds:batch.studentIds).includes(user.id)).map(batch=>batch.id);
}

async function getLinkedStudentIds(parentId:string):Promise<string[]> {
  return mongoose.connection.readyState===1
    ? (await UserModel.find({parentId,role:"student"}).select("_id").lean()).map(child=>String(child._id))
    : memoryUsers.filter(account=>account.parentId===parentId&&account.role==="student").map(child=>child.id);
}

type AuthRequest = Request & { user?: { id: string; role: Role } };

async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  let payload:{ id:string;role:Role };
  try {
    payload=jwt.verify(authorization.slice(7),jwtSecret) as { id:string;role:Role };
  } catch {
    res.status(401).json({ message:"Invalid or expired session" });
    return;
  }
  if (mongoose.connection.readyState===1) {
    const account=mongoose.isValidObjectId(payload.id)?await UserModel.findById(payload.id).select("role status").lean():null;
    if (!account || account.status!=="active") {
      res.status(401).json({ message:"This account is unavailable" });
      return;
    }
    req.user={ id:payload.id,role:account.role as Role };
    next();
    return;
  }
  const account=memoryUsers.find(user=>user.id===payload.id);
  if (account) {
    if (account.status!=="active") {
      res.status(401).json({ message:"This account is unavailable" });
      return;
    }
    req.user={ id:account.id,role:account.role };
    next();
    return;
  }
  req.user=payload;
  next();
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

app.get("/api/health/ready", (_req, res) => {
  const databaseReady = mongoose.connection.readyState === 1;
  const ready = databaseReady || !config.isProduction;
  res.status(ready ? 200 : 503).json({
    status: ready ? "ok" : "unavailable",
    database: databaseReady ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1), deviceId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid login details", errors: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const storedUser = mongoose.connection.readyState === 1 ? await UserModel.findOne({ email, status:"active" }) : null;
  const user = storedUser ?? memoryUsers.find((item) => item.email.toLowerCase() === email && item.status==="active");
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

app.put("/api/auth/me", requireAuth, async (req:AuthRequest,res) => {
  const parsed=z.object({ name:z.string().trim().min(2),email:z.string().email() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a name and valid email address" }); return; }
  const userId=req.user?.id ?? "";
  const email=parsed.data.email.toLowerCase();
  if (mongoose.connection.readyState===1) {
    if (!mongoose.isValidObjectId(userId)) { res.status(404).json({ message:"Account not found" }); return; }
    if (await UserModel.exists({ email,_id:{ $ne:userId } })) { res.status(409).json({ message:"That email address is already in use" }); return; }
    const user=await UserModel.findByIdAndUpdate(userId,{ name:parsed.data.name,email,avatar:parsed.data.name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase() },{ new:true }).select("name email role avatar").lean();
    if (!user) { res.status(404).json({ message:"Account not found" }); return; }
    res.json({ data:{ id:userId,name:user.name,email:user.email,role:user.role,avatar:user.avatar } });
    return;
  }
  const user=memoryUsers.find(item=>item.id===userId);
  if (!user) { res.status(404).json({ message:"Account not found" }); return; }
  if (memoryUsers.some(item=>item.id!==userId && item.email===email)) { res.status(409).json({ message:"That email address is already in use" }); return; }
  user.name=parsed.data.name;
  user.email=email;
  user.avatar=parsed.data.name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase();
  res.json({ data:{ id:user.id,name:user.name,email:user.email,role:user.role,avatar:user.avatar } });
});

app.post("/api/auth/register", (_req, res) => {
  res.status(403).json({ message:"Public registration is disabled. Ask an administrator to create your account." });
});

function isAllowedWebOrigin(origin: string): boolean {
  return configuredOrigins.includes(origin) || /^https:\/\/[a-z0-9-]+-5173\.app\.github\.dev$/i.test(origin);
}

app.get("/api/admin/users", requireAuth, requireRole("admin"), async (_req, res) => {
  if (mongoose.connection.readyState === 1) {
    const users = await UserModel.find().select("name email role status avatar batchIds parentId").sort({ name:1 }).lean();
    const namesById=new Map(users.map(user=>[String(user._id),user.name]));
    res.json({ data:users.map(user=>({
      id:String(user._id),name:user.name,email:user.email,role:user.role,status:user.status,avatar:user.avatar,
      batchIds:user.batchIds??[],parentId:user.parentId||undefined,parentName:user.parentId?namesById.get(user.parentId):undefined,
    })) });
    return;
  }
  const namesById=new Map(memoryUsers.map(user=>[user.id,user.name]));
  res.json({ data:memoryUsers.map(({ id,name,email,role,avatar,status,batchIds,parentId })=>({
    id,name,email,role,status,avatar,batchIds,parentId,parentName:parentId?namesById.get(parentId):undefined,
  })) });
});

app.post("/api/admin/users", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({
    name:z.string().trim().min(2),
    email:z.string().email(),
    password:z.string().min(10),
    role:z.enum(["student","teacher"]),
    parent:z.object({
      name:z.string().trim().min(2),
      email:z.string().email(),
      password:z.string().min(10),
    }).optional(),
  }).refine(data=>data.role!=="student"||Boolean(data.parent))
    .refine(data=>data.role!=="teacher"||!data.parent).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message:"Enter valid account details. Student accounts also require a parent name, email, and password.", errors:parsed.error.flatten() });
    return;
  }

  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  const avatar = name.split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const parentDetails=parsed.data.parent;
  if(parsed.data.role==="student"&&!parentDetails){
    res.status(400).json({message:"A parent account is required when creating a student"});
    return;
  }
  const parentEmail=parentDetails?.email.toLowerCase();
  if(parentEmail&&parentEmail===email){
    res.status(400).json({message:"Student and parent accounts must use different email addresses"});
    return;
  }
  const parentPasswordHash=parentDetails?await bcrypt.hash(parentDetails.password,10):undefined;

  if (mongoose.connection.readyState === 1) {
    const accountEmails=parentEmail?[email,parentEmail]:[email];
    if (await UserModel.exists({ email:{ $in:accountEmails } })) {
      res.status(409).json({ message:"An account with this email already exists" });
      return;
    }
    const parent=parentDetails&&parentPasswordHash?await UserModel.create({
      name:parentDetails.name,email:parentDetails.email.toLowerCase(),passwordHash:parentPasswordHash,role:"parent",
      avatar:parentDetails.name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase(),batchIds:[],
    }):null;
    let created:{_id:mongoose.Types.ObjectId;name:string;email:string;role:string;status:string;avatar:string};
    try{
      created=await UserModel.create({ name, email, passwordHash, role:parsed.data.role, avatar, batchIds:[],parentId:parent?parent._id.toString():"" });
    }catch(error){
      if(parent)await UserModel.deleteOne({_id:parent._id});
      throw error;
    }
    res.status(201).json({
    message:parent?"Student and parent accounts created":`${parsed.data.role === "teacher" ? "Teacher" : "Student"} account created`,
    data:{ id:created._id.toString(), name:created.name, email:created.email, role:created.role, status:created.status, avatar:created.avatar,parentId:parent?parent._id.toString():undefined },
    ...(parent?{parent:{id:parent._id.toString(),name:parent.name,email:parent.email,role:parent.role}}:{}),
    });
    return;
  }

  const accountEmails=parentEmail?[email,parentEmail]:[email];
  if (memoryUsers.some(item=>accountEmails.includes(item.email.toLowerCase()))) {
    res.status(409).json({ message:"An account with this email already exists" });
    return;
  }
  const parent:Account|undefined=parentDetails&&parentPasswordHash?{
    id:crypto.randomUUID(),name:parentDetails.name,email:parentEmail!,passwordHash:parentPasswordHash,role:"parent",
    avatar:parentDetails.name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase(),batchIds:[],status:"active",
  }:undefined;
  const created:Account={ id:crypto.randomUUID(), name, email, passwordHash, role:parsed.data.role, avatar, batchIds:[],parentId:parent?.id,status:"active" };
  if(parent)memoryUsers.push(parent);
  memoryUsers.push(created);
  res.status(201).json({
    message:parent?"Student and parent accounts created":`${parsed.data.role === "teacher" ? "Teacher" : "Student"} account created`,
    data:{ id:created.id, name:created.name, email:created.email, role:created.role, status:"active", avatar:created.avatar,parentId:parent?.id },
    ...(parent?{parent:{id:parent.id,name:parent.name,email:parent.email,role:parent.role}}:{}),
  });
});

app.patch("/api/admin/users/:userId/status", requireAuth, requireRole("admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ status:z.enum(["active","inactive"]) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Choose an active or inactive account status" }); return; }
  const userId=String(req.params.userId);
  if (userId===req.user?.id && parsed.data.status==="inactive") { res.status(400).json({ message:"You cannot deactivate your own administrator account" }); return; }
  if (mongoose.connection.readyState===1) {
    const user=mongoose.isValidObjectId(userId)?await UserModel.findByIdAndUpdate(userId,{ status:parsed.data.status },{ new:true }).select("name status").lean():null;
    if (!user) { res.status(404).json({ message:"User account not found" }); return; }
    res.json({ message:`${user.name} account ${parsed.data.status}`,data:{ id:userId,status:user.status } });
    return;
  }
  const user=memoryUsers.find(item=>item.id===userId);
  if (!user) { res.status(404).json({ message:"User account not found" }); return; }
  user.status=parsed.data.status;
  res.json({ message:`${user.name} account ${parsed.data.status}`,data:{ id:userId,status:user.status } });
});

app.post("/api/admin/users/:userId/password-reset-link", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({ origin:z.string().url().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message:"Invalid website origin" }); return; }
  const requestedOrigin=parsed.data.origin ? new URL(parsed.data.origin).origin : "";
  const appOrigin=requestedOrigin && isAllowedWebOrigin(requestedOrigin)
    ? requestedOrigin
    : process.env.APP_URL ?? config.appUrl ?? configuredOrigins[0];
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
      if (mongoose.connection.readyState === 1) await PasswordResetTokenModel.deleteOne({ tokenHash });
      memoryResetTokens.delete(tokenHash);
      res.status(502).json({ message:"Email provider could not deliver the reset link. Check the Resend sender configuration and try again." });
      return;
    }
    res.status(201).json({ message:`Password reset link sent to ${targetUser.email}`, delivery:"sent", expiresInMinutes:30 });
  } catch (error) {
    if (mongoose.connection.readyState === 1) await PasswordResetTokenModel.deleteOne({ tokenHash });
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

app.get("/api/batches", requireAuth, async (req:AuthRequest, res) => {
  const accessibleIds=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  let data=mongoose.connection.readyState===1
    ? await BatchModel.find().sort({ name:1 }).lean()
    : batches;
  if ((req.user?.role==="teacher"||req.user?.role==="parent")&&accessibleIds) data=data.filter(batch=>accessibleIds.includes(batch.id));
  const visible=data.map(batch=>({
    id:batch.id,name:batch.name,description:batch.description,fee:batch.fee,type:batch.type,status:batch.status,
    students:batch.students,progress:batch.progress,accent:batch.accent,nextClass:batch.nextClass,
    enrolled:req.user?.role==="student" ? batch.studentIds?.includes(req.user.id) ?? false : undefined,
  }));
  res.json({ data:visible });
});
app.get("/api/batches/:id", requireAuth, async (req:AuthRequest, res) => {
  const batch = await getBatch(String(req.params.id));
  if (!batch) {
    res.status(404).json({ message: "Batch not found" });
    return;
  }
  const canAccess=await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "student",batch.id);
  if ((req.user?.role==="parent"&&!canAccess)||(req.user?.role==="student"&&!canAccess&&batch.type==="paid")) {
    res.status(403).json({ message:"Enroll in this batch to access its subjects and learning materials" });
    return;
  }
  const batchSubjects=await listLearningRecords("subject",subjects,{ batchId:batch.id });
  res.json({ data:{ id:batch.id,name:batch.name,description:batch.description,fee:batch.fee,type:batch.type,status:batch.status,students:batch.students,progress:batch.progress,accent:batch.accent,nextClass:batch.nextClass }, subjects:batchSubjects });
});
app.post("/api/batches/:id/assignments", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed=z.object({ userId:z.string().min(1), role:z.enum(["student","teacher"]) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Provide a valid student or teacher account" }); return; }
  const batchId=String(req.params.id);
  if (mongoose.connection.readyState===1) {
    const [batch,user]=await Promise.all([
      BatchModel.findOne({ id:batchId }),
      mongoose.isValidObjectId(parsed.data.userId)?UserModel.findById(parsed.data.userId):null,
    ]);
    if (!batch || !user) { res.status(404).json({ message:"Batch or user account not found" }); return; }
    if (user.role!==parsed.data.role) { res.status(400).json({ message:"Selected account does not match the requested role" }); return; }
    const userId=user._id.toString();
    const assignmentField=parsed.data.role==="teacher"?"teacherIds":"studentIds";
    const update:Record<string,unknown>={ $addToSet:{ [assignmentField]:userId } };
    if (parsed.data.role==="student") update.$inc={ students:1 };
    await BatchModel.updateOne({ id:batchId,[assignmentField]:{ $ne:userId } },update);
    await UserModel.updateOne({ _id:user._id },{ $addToSet:{ batchIds:batchId } });
    res.json({ message:`${user.name} assigned to ${batch.name}` });
    return;
  }
  const batch=batches.find(item=>item.id===batchId);
  const user=memoryUsers.find(item=>item.id===parsed.data.userId);
  if (!batch || !user) { res.status(404).json({ message:"Batch or user account not found" }); return; }
  if (user.role!==parsed.data.role) { res.status(400).json({ message:"Selected account does not match the requested role" }); return; }
  const ids=parsed.data.role==="teacher"?batch.teacherIds:batch.studentIds;
  if (!ids.includes(user.id)) ids.push(user.id);
  if (!user.batchIds.includes(batchId)) user.batchIds.push(batchId);
  batch.students=batch.studentIds.length;
  res.json({ message:`${user.name} assigned to ${batch.name}` });
});
app.post("/api/batches/:id/enroll", requireAuth, requireRole("student"), async (req:AuthRequest, res) => {
  const batch=await getBatch(String(req.params.id));
  if (!batch) { res.status(404).json({ message:"Batch not found" }); return; }
  if (batch.type==="paid") {
    res.status(402).json({ message:"Payment checkout is not configured for this batch yet" });
    return;
  }
  const studentId=req.user?.id ?? "";
  if (mongoose.connection.readyState===1) {
    await BatchModel.updateOne({ id:batch.id,studentIds:{ $ne:studentId } },{ $addToSet:{ studentIds:studentId },$inc:{ students:1 } });
    if (mongoose.isValidObjectId(studentId)) await UserModel.updateOne({ _id:studentId },{ $addToSet:{ batchIds:batch.id } });
  } else {
    if (!batch.studentIds.includes(studentId)) {
      batch.studentIds.push(studentId);
      batch.students=batch.studentIds.length;
    }
    const user=memoryUsers.find(item=>item.id===studentId);
    if (user && !user.batchIds.includes(batch.id)) user.batchIds.push(batch.id);
  }
  res.json({ message:`Enrolled in ${batch.name}`, data:{ id:batch.id,enrolled:true } });
});
app.get("/api/teacher/students", requireAuth, requireRole("teacher"), async (req:AuthRequest,res) => {
  const batchIds=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:"teacher" }) ?? [];
  const allLectures=await listLearningRecords("lecture",lectures);
  const allProgress=await listLearningRecords<ProgressRecord>("progress",learningProgress);
  const progressFor=(studentId:string,studentBatchIds:string[])=>{
    const assignedLectures=allLectures.filter(lecture=>studentBatchIds.includes(lecture.batchId));
    if(!assignedLectures.length)return "0%";
    const completed=new Set(allProgress.filter(progress=>progress.kind==="lecture"&&progress.studentId===studentId&&progress.completed).map(progress=>progress.lectureId));
    return `${Math.round(assignedLectures.filter(lecture=>completed.has(lecture.id)).length/assignedLectures.length*100)}%`;
  };
  if (mongoose.connection.readyState===1) {
    const students=await UserModel.find({ role:"student",status:"active",batchIds:{ $in:batchIds } }).select("name email avatar batchIds parentId").sort({ name:1 }).lean();
    const assignedBatches=await BatchModel.find({ id:{ $in:batchIds } }).select("id name").lean();
    const parentIds=[...new Set(students.map(student=>student.parentId).filter((id):id is string=>Boolean(id)))];
    const parents=await UserModel.find({_id:{$in:parentIds}}).select("name").lean();
    const parentNames=new Map(parents.map(parent=>[String(parent._id),parent.name]));
    res.json({ data:students.map(student=>({
      id:student._id.toString(),name:student.name,email:student.email,avatar:student.avatar,
      batches:assignedBatches.filter(batch=>student.batchIds?.includes(batch.id)).map(batch=>batch.name),
      progress:progressFor(student._id.toString(),student.batchIds??[]),status:"active",
      parentId:student.parentId||undefined,parentName:student.parentId?parentNames.get(student.parentId):undefined,
    })) });
    return;
  }
  const assignedBatches=batches.filter(batch=>batchIds.includes(batch.id));
  const students=memoryUsers.filter(user=>user.role==="student" && user.batchIds.some(id=>batchIds.includes(id)));
  res.json({ data:students.map(student=>({
    id:student.id,name:student.name,email:student.email,avatar:student.avatar,
    batches:assignedBatches.filter(batch=>student.batchIds.includes(batch.id)).map(batch=>batch.name),
    progress:progressFor(student.id,student.batchIds),status:student.status,
    parentId:student.parentId,parentName:memoryUsers.find(parent=>parent.id===student.parentId)?.name,
  })) });
});
function isAttendanceDate(value:string):boolean {
  const timestamp=Date.parse(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value;
}

app.get("/api/attendance",requireAuth,async(req:AuthRequest,res)=>{
  const role=req.user?.role??"student";
  const userId=req.user?.id??"";
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  const requestedDate=req.query.date?String(req.query.date):undefined;
  if(requestedDate&&!isAttendanceDate(requestedDate)){
    res.status(400).json({message:"Use a valid attendance date in YYYY-MM-DD format"});
    return;
  }
  if(role==="admin"||role==="teacher"){
    if(!batchId){
      res.status(400).json({message:"Choose a batch to take attendance"});
      return;
    }
    if(!await hasBatchAccess(userId,role,batchId)){
      res.status(403).json({message:"You can only view attendance in your assigned batches"});
      return;
    }
    const batch=await getBatch(batchId);
    if(!batch){
      res.status(404).json({message:"Batch not found"});
      return;
    }
    const date=requestedDate??new Date().toISOString().slice(0,10);
    const roster: {id:string;name:string;parentId?:string}[]=mongoose.connection.readyState===1
      ? (await UserModel.find({_id:{$in:batch.studentIds},role:"student",status:"active"}).select("name parentId").sort({name:1}).lean())
        .map(student=>({id:String(student._id),name:student.name,parentId:student.parentId||undefined}))
      : memoryUsers.filter(account=>account.role==="student"&&account.status==="active"&&batch.studentIds.includes(account.id))
        .sort((a,b)=>a.name.localeCompare(b.name)).map(student=>({id:student.id,name:student.name,parentId:student.parentId}));
    const rows=await listLearningRecords<AttendanceRecord>("attendance",attendanceRecords,{batchId});
    const byStudent=new Map(rows.filter(record=>record.date===date).map(record=>[record.studentId,record]));
    const parentIds=[...new Set(roster.map(student=>student.parentId).filter((id):id is string=>Boolean(id)))];
    const parentNames=new Map<string,string>();
    if(mongoose.connection.readyState===1){
      const parents=await UserModel.find({_id:{$in:parentIds}}).select("name").lean();
      parents.forEach(parent=>parentNames.set(String(parent._id),parent.name));
    }else{
      memoryUsers.filter(account=>parentIds.includes(account.id)).forEach(parent=>parentNames.set(parent.id,parent.name));
    }
    res.json({batchId,date,data:roster.map(student=>{
      const record=byStudent.get(student.id);
      return {
        studentId:student.id,name:student.name,date,parentName:student.parentId?parentNames.get(student.parentId):undefined,
        status:record?.status??"out",marked:Boolean(record?.marked),updatedAt:record?.updatedAt,
        ...attendanceSummary(record),
      };
    })});
    return;
  }
  const childIds=role==="parent"?await getLinkedStudentIds(userId):[userId];
  if(batchId){
    const allowed=await getAccessibleBatchIds({id:userId,role});
    if(!allowed?.includes(batchId)){
      res.status(403).json({message:"You can only view your own attendance"});
      return;
    }
  }
  let data=await listLearningRecords<AttendanceRecord>("attendance",attendanceRecords,{ownerIds:childIds});
  if(batchId)data=data.filter(record=>record.batchId===batchId);
  if(requestedDate)data=data.filter(record=>record.date===requestedDate);
  const students:{id:string;name:string}[]=mongoose.connection.readyState===1
    ? (await UserModel.find({_id:{$in:childIds}}).select("name").lean()).map(student=>({id:String(student._id),name:student.name}))
    : memoryUsers.filter(account=>childIds.includes(account.id)).map(student=>({id:student.id,name:student.name}));
  const namesById=new Map(students.map(student=>[student.id,student.name]));
  res.json({data:data.sort((a,b)=>b.date.localeCompare(a.date)).map(record=>({
    ...record,    name:namesById.get(record.studentId)??"Student",...attendanceSummary(record),
  }))});
});

app.put("/api/attendance/:batchId/:studentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({date:z.string(),status:z.enum(["present","out"])}).safeParse(req.body);
  if(!parsed.success||!isAttendanceDate(parsed.data.date)){
    res.status(400).json({message:"Choose a valid attendance date and status"});
    return;
  }
  const batchId=String(req.params.batchId);
  const studentId=String(req.params.studentId);
  const role=req.user?.role??"teacher";
  if(!await hasBatchAccess(req.user?.id??"",role,batchId)){
    res.status(403).json({message:"You can only update attendance in your assigned batches"});
    return;
  }
  const batch=await getBatch(batchId);
  if(!batch){
    res.status(404).json({message:"Batch not found"});
    return;
  }
  const student=mongoose.connection.readyState===1
    ? mongoose.isValidObjectId(studentId)?await UserModel.findById(studentId).select("name role status").lean():null
    : memoryUsers.find(account=>account.id===studentId);
  if(!student||student.role!=="student"||student.status!=="active"||!batch.studentIds.includes(studentId)){
    res.status(404).json({message:"Active student is not assigned to this batch"});
    return;
  }
  const updatedAt=new Date().toISOString();
  const rosterIds=mongoose.connection.readyState===1
    ? (await UserModel.find({_id:{$in:batch.studentIds},role:"student",status:"active"}).select("_id").lean()).map(account=>String(account._id))
    : memoryUsers.filter(account=>account.role==="student"&&account.status==="active"&&batch.studentIds.includes(account.id)).map(account=>account.id);
  const currentRecords=await listLearningRecords<AttendanceRecord>("attendance",attendanceRecords,{batchId});
  const dateRecords=currentRecords.filter(record=>record.date===parsed.data.date);
  const previousRecord=dateRecords.find(record=>record.studentId===studentId);
  const recordedStudentIds=new Set(dateRecords.map(record=>record.studentId));
  for(const rosterStudentId of rosterIds){
    if(recordedStudentIds.has(rosterStudentId))continue;
    const defaultRecord:AttendanceRecord={
      id:`${batchId}:${parsed.data.date}:${rosterStudentId}`,kind:"attendance",batchId,studentId:rosterStudentId,
      date:parsed.data.date,status:"out",updatedAt,marked:false,markedBy:"",sessions:[],
    };
    await saveLearningRecord("attendance",defaultRecord,attendanceRecords,rosterStudentId);
  }
  const sessions=[...(previousRecord?.sessions??[])];
  const previousStatus=previousRecord?.status??"out";
  if(previousStatus==="present"&&!sessions.some(session=>!session.outAt)){
    sessions.push({inAt:previousRecord?.updatedAt??updatedAt});
  }
  if(previousStatus!==parsed.data.status){
    if(parsed.data.status==="present"){
      sessions.push({inAt:updatedAt});
    }else if(previousStatus==="present"){
      let openSessionIndex=-1;
      for(let index=sessions.length-1;index>=0;index-=1){
        if(!sessions[index].outAt){openSessionIndex=index;break}
      }
      if(openSessionIndex>=0){
        sessions[openSessionIndex]={...sessions[openSessionIndex],outAt:updatedAt};
      }else{
        sessions.push({inAt:previousRecord?.updatedAt??updatedAt,outAt:updatedAt});
      }
    }
  }
  const record:AttendanceRecord={
    id:`${batchId}:${parsed.data.date}:${studentId}`,kind:"attendance",batchId,studentId,date:parsed.data.date,
    status:parsed.data.status,updatedAt,marked:true,markedBy:req.user?.id??"",sessions,
  };
  await saveLearningRecord("attendance",record,attendanceRecords,studentId);
  res.json({data:{...record,...attendanceSummary(record)}});
});

app.get("/api/marks",requireAuth,async(req:AuthRequest,res)=>{
  const role=req.user?.role??"student";
  const userId=req.user?.id??"";
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  const accessibleIds=await getAccessibleBatchIds({id:userId,role});
  if((role==="teacher"||role==="parent")&&batchId&&!accessibleIds?.includes(batchId)){
    res.status(403).json({message:"You can only view marks for your assigned students"});
    return;
  }
  let submissions:TestSubmission[];
  let studentIds:string[]=[];
  if(role==="student"||role==="parent"){
    studentIds=role==="student"?[userId]:await getLinkedStudentIds(userId);
    submissions=await listLearningRecords<TestSubmission>("submission",learningSubmissions,{ownerIds:studentIds});
  }else{
    submissions=await listLearningRecords<TestSubmission>("submission",learningSubmissions);
    if(batchId)submissions=submissions.filter(item=>item.batchId===batchId);
    else if(accessibleIds)submissions=submissions.filter(item=>accessibleIds.includes(item.batchId));
    studentIds=[...new Set(submissions.map(item=>item.studentId))];
  }
  const visibleTests=await listLearningRecords<TestRecord>("test",tests);
  const testById=new Map(visibleTests.map(item=>[item.id,item]));
  const visibleStudents:{id:string;name:string}[]=mongoose.connection.readyState===1
    ? (await UserModel.find({_id:{$in:studentIds}}).select("name").lean()).map(student=>({id:String(student._id),name:student.name}))
    : memoryUsers.filter(account=>studentIds.includes(account.id)).map(student=>({id:student.id,name:student.name}));
  const studentNameById=new Map(visibleStudents.map(student=>[student.id,student.name]));
  const data=submissions.filter(item=>{
    const record=testById.get(item.testId);
    return record&&(!batchId||record.batchId===batchId)&&(!accessibleIds||role==="admin"||role==="student"||role==="parent"||accessibleIds.includes(record.batchId));
  }).map(item=>({
    id:item.id,studentId:item.studentId,studentName:studentNameById.get(item.studentId)??"Student",
    testId:item.testId,testName:testById.get(item.testId)?.title??"Test",batchId:item.batchId,
    score:item.score,maxScore:item.maxScore,submittedAt:item.submittedAt,
  })).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt));
  res.json({data});
});

app.post("/api/batches", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2), description: z.string().optional(), fee: z.number().min(0), type: z.enum(["free", "paid"]) })
    .refine(({ fee, type }) => type === "free" ? fee === 0 : fee > 0)
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid batch details" });
    return;
  }
  const batch: BatchRecord = { id: crypto.randomUUID(), name: parsed.data.name, description: parsed.data.description ?? "", fee: parsed.data.fee, type: parsed.data.type, status: "active", students: 0, progress: 0, accent: "violet", nextClass: "Not scheduled", teacherIds:[],studentIds:[] };
  if (mongoose.connection.readyState === 1) {
    await BatchModel.create(batch);
  } else {
    batches.push(batch);
  }
  res.status(201).json({ data: batch });
});

app.get("/api/subjects", requireAuth, async (req:AuthRequest,res) => {
  const batchId=req.query.batchId ? String(req.query.batchId) : undefined;
  const accessibleIds=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  if (batchId && req.user?.role!=="admin" && !accessibleIds?.includes(batchId)) {
    res.status(403).json({ message:"You do not have access to this batch" });
    return;
  }
  let data=await listLearningRecords("subject",subjects,batchId?{batchId}:{});
  if (!batchId && accessibleIds) data=data.filter(subject=>accessibleIds.includes(subject.batchId));
  res.json({ data });
});
app.post("/api/subjects/bulk", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({
    batchId:z.string().min(1),
    names:z.array(z.string().trim().min(2)).max(50).default([]),
    reuseSubjectIds:z.array(z.string().min(1)).max(50).default([]),
  }).refine(data=>data.names.length+data.reuseSubjectIds.length>0).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter subject names or choose existing subjects to add" }); return; }
  const { batchId,names,reuseSubjectIds }=parsed.data;
  const role=req.user?.role ?? "teacher";
  const userId=req.user?.id ?? "";
  const accessibleIds=await getAccessibleBatchIds({ id:userId,role });
  if (accessibleIds && !accessibleIds.includes(batchId)) {
    res.status(403).json({ message:"You can only add subjects to your assigned batches" });
    return;
  }
  const catalog=await listLearningRecords("subject",subjects);
  const reusedSubjects=reuseSubjectIds.map(id=>catalog.find(subject=>subject.id===id));
  if (reusedSubjects.some(subject=>!subject || (accessibleIds && !accessibleIds.includes(subject.batchId)))) {
    res.status(403).json({ message:"You can only reuse subjects from batches you can access" });
    return;
  }
  const currentSubjects=await listLearningRecords("subject",subjects,{ batchId });
  const existingNames=new Set(currentSubjects.map(subject=>subject.name.trim().toLowerCase()));
  const requestedNames=[...names,...reusedSubjects.map(subject=>subject!.name)];
  const created:typeof currentSubjects=[];
  const skipped:string[]=[];
  for (const rawName of requestedNames) {
    const name=rawName.trim();
    const key=name.toLowerCase();
    if (existingNames.has(key)) {
      skipped.push(name);
      continue;
    }
    const subject={ id:crypto.randomUUID(),batchId,name,lectures:0,completed:0,reels:0,accent:"violet" };
    await saveLearningRecord("subject",subject,subjects);
    currentSubjects.push(subject);
    created.push(subject);
    existingNames.add(key);
  }
  res.status(201).json({ data:created,skipped });
});
app.post("/api/subjects", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ name:z.string().trim().min(2),batchId:z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a subject name and batch" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) {
    res.status(403).json({ message:"You can only add subjects to your assigned batches" });
    return;
  }
  const subject={ id:crypto.randomUUID(),batchId:parsed.data.batchId,name:parsed.data.name,lectures:0,completed:0,reels:0,accent:"violet" };
  await saveLearningRecord("subject",subject,subjects);
  res.status(201).json({ data:subject });
});

app.get("/api/reels", requireAuth, async (req: AuthRequest, res) => {
  if (!req.query.subjectId || !req.query.batchId) {
    res.json({ data:[], nextReel:null, completedCount:0, remainingCount:0 });
    return;
  }
  const subjectId = String(req.query.subjectId);
  const batchId = String(req.query.batchId);
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "student",batchId)) {
    res.status(403).json({ message:"You do not have access to this batch" });
    return;
  }
  const allReels=await listLearningRecords("reel",reels,{batchId});
  const allProgress=await listLearningRecords<ProgressRecord>("progress",learningProgress,{ownerId:req.user?.id ?? ""});
  const progress=allProgress.filter((item):item is ReelProgressRecord=>item.kind==="reel" && item.batchId===batchId && item.subjectId===subjectId);
  const completedIds = new Set(progress.filter((item) => item.completed).map((item) => item.reelId));
  const eligible = allReels.filter((item) => item.subjectId === subjectId).sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const nextReel = eligible.find((item) => !completedIds.has(item.id)) ?? eligible.at(-1);
  res.json({
    data: eligible,
    nextReel,
    completedCount: completedIds.size,
    remainingCount: Math.max(0, eligible.length - completedIds.size),
  });
});

app.post("/api/reels", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ title:z.string().trim().min(2),description:z.string().optional(),batchId:z.string(),subjectId:z.string(),sequenceNumber:z.number().int().min(1),duration:z.number().positive(),videoUrl:z.string().url(),thumbnail:z.string().url().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Invalid reel details" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) { res.status(403).json({ message:"You can only add reels to your assigned batches" }); return; }
  const reel={ id:crypto.randomUUID(),...parsed.data,description:parsed.data.description ?? "",thumbnail:parsed.data.thumbnail ?? "" };
  await saveLearningRecord("reel",reel,reels);
  res.status(201).json({ data:reel });
});
app.patch("/api/reels/:reelId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({
    title:z.string().trim().min(2),description:z.string().optional(),subjectId:z.string().min(1),
    sequenceNumber:z.number().int().min(1),duration:z.number().positive(),videoUrl:z.string().url(),thumbnail:z.string().url().optional(),
  }).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Invalid reel details"});return}
  const reel=(await listLearningRecords("reel",reels)).find(item=>item.id===req.params.reelId);
  if(!reel){res.status(404).json({message:"Reel not found"});return}
  if(!await hasBatchAccess(req.user?.id??"",req.user?.role??"teacher",reel.batchId)){res.status(403).json({message:"You can only edit reels in your assigned batches"});return}
  const batchSubjects=await listLearningRecords("subject",subjects,{batchId:reel.batchId});
  if(!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)){res.status(400).json({message:"Choose a subject from this reel's batch"});return}
  Object.assign(reel,parsed.data,{description:parsed.data.description??"",thumbnail:parsed.data.thumbnail??""});
  await saveLearningRecord("reel",reel,reels);
  res.json({data:reel});
});
app.post("/api/reels/:reelId/progress", requireAuth, requireRole("student"), async (req: AuthRequest, res) => {
  const allReels=await listLearningRecords("reel",reels);
  const reel = allReels.find((item) => item.id === req.params.reelId);
  if (!reel) {
    res.status(404).json({ message: "Reel not found" });
    return;
  }
  if (req.user?.role==="student" && !await hasBatchAccess(req.user.id,"student",reel.batchId)) { res.status(403).json({ message:"Enroll in this batch to record progress" }); return; }
  const parsed = z.object({ watchedSeconds: z.number().min(0), completed: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid progress details" });
    return;
  }
  const progressRecord:ReelProgressRecord={ id:`${req.user?.id}:${reel.id}`,kind:"reel",studentId:req.user?.id ?? "",batchId:reel.batchId,subjectId:reel.subjectId,reelId:reel.id,watchedSeconds:Math.min(parsed.data.watchedSeconds,reel.duration),completed:parsed.data.watchedSeconds >= reel.duration };
  const existingProgress=await listLearningRecords<ProgressRecord>("progress",learningProgress);
  await saveLearningRecord("progress",progressRecord,learningProgress,req.user?.id ?? "");
  const nextProgress=existingProgress.filter((item):item is ReelProgressRecord=>item.kind==="reel" && item.batchId===reel.batchId && item.subjectId===reel.subjectId);
  const nextReel = allReels.filter((item) => item.batchId === reel.batchId && item.subjectId === reel.subjectId).sort((a, b) => a.sequenceNumber - b.sequenceNumber).find((item) => !nextProgress.some((entry) => entry.reelId === item.id && entry.completed));
  res.json({ data:progressRecord, nextReel:nextReel ?? null });
});

app.get("/api/lectures", requireAuth, async (req:AuthRequest,res) => {
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  const allowed=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  if (batchId && req.user?.role!=="admin" && !allowed?.includes(batchId)) { res.status(403).json({ message:"You do not have access to this batch" }); return; }
  let data=await listLearningRecords("lecture",lectures,batchId?{batchId}:{});
  if (!batchId && allowed) data=data.filter(item=>allowed.includes(item.batchId));
  res.json({ data });
});
app.post("/api/lectures", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ title:z.string().trim().min(2),batchId:z.string(),subjectId:z.string(),chapter:z.string().optional(),videoUrl:z.string().url() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a title, batch, subject, and valid video URL" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) { res.status(403).json({ message:"You can only publish lectures to your assigned batches" }); return; }
  const batchSubjects=await listLearningRecords("subject",subjects,{ batchId:parsed.data.batchId });
  if (!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)) { res.status(400).json({ message:"Choose a subject from the selected batch" }); return; }
  const existing=await listLearningRecords("lecture",lectures,{ batchId:parsed.data.batchId });
  const lecture={ id:crypto.randomUUID(),batchId:parsed.data.batchId,subjectId:parsed.data.subjectId,title:parsed.data.title,chapter:parsed.data.chapter ?? "Chapter",duration:"00:00",serialNumber:existing.length+1,status:"published",videoUrl:parsed.data.videoUrl };
  await saveLearningRecord("lecture",lecture,lectures);
  res.status(201).json({ data:lecture });
});
app.patch("/api/lectures/:lectureId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({title:z.string().trim().min(2),subjectId:z.string().min(1),chapter:z.string().optional(),videoUrl:z.string().url()}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Enter a title, subject, and valid video URL"});return}
  const lecture=(await listLearningRecords("lecture",lectures)).find(item=>item.id===req.params.lectureId);
  if(!lecture){res.status(404).json({message:"Lecture not found"});return}
  if(!await hasBatchAccess(req.user?.id??"",req.user?.role??"teacher",lecture.batchId)){res.status(403).json({message:"You can only edit lectures in your assigned batches"});return}
  const batchSubjects=await listLearningRecords("subject",subjects,{batchId:lecture.batchId});
  if(!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)){res.status(400).json({message:"Choose a subject from this lecture's batch"});return}
  Object.assign(lecture,parsed.data,{chapter:parsed.data.chapter??"Chapter"});
  await saveLearningRecord("lecture",lecture,lectures);
  res.json({data:lecture});
});
app.post("/api/lectures/:lectureId/progress", requireAuth, requireRole("student"), async (req:AuthRequest,res) => {
  const parsed=z.object({ watchedSeconds:z.number().min(0),completed:z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Invalid watch progress" }); return; }
  const allLectures=await listLearningRecords("lecture",lectures);
  const lecture=allLectures.find(item=>item.id===req.params.lectureId);
  if (!lecture) { res.status(404).json({ message:"Lecture not found" }); return; }
  const studentId=req.user?.id ?? "";
  if (!await hasBatchAccess(studentId,"student",lecture.batchId)) { res.status(403).json({ message:"Enroll in this batch to record progress" }); return; }
  const allProgress=await listLearningRecords<ProgressRecord>("progress",learningProgress,{ ownerId:studentId });
  const previousProgress=allProgress.find((item):item is LectureProgressRecord=>item.kind==="lecture"&&item.lectureId===lecture.id);
  if (parsed.data.completed) {
    const earlierLectures=allLectures
      .filter(item=>item.batchId===lecture.batchId&&(item.serialNumber??0)<(lecture.serialNumber??0))
      .sort((a,b)=>(a.serialNumber??0)-(b.serialNumber??0));
    const completedLectureIds=new Set(allProgress.filter((item):item is LectureProgressRecord=>item.kind==="lecture"&&item.completed).map(item=>item.lectureId));
    if (earlierLectures.some(item=>!completedLectureIds.has(item.id))) {
      res.status(409).json({ message:"Complete the previous lecture before moving on" });
      return;
    }
  }
  const progressRecord:LectureProgressRecord={
    id:`${studentId}:${lecture.id}`,kind:"lecture",studentId,batchId:lecture.batchId,lectureId:lecture.id,
    watchedSeconds:Math.max(previousProgress?.watchedSeconds??0,parsed.data.watchedSeconds),
    completed:Boolean(previousProgress?.completed||parsed.data.completed),
  };
  await saveLearningRecord("progress",progressRecord,learningProgress,req.user?.id ?? "");
  res.json({ data:progressRecord });
});
app.get("/api/notes", requireAuth, async (req:AuthRequest,res) => {
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  const allowed=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  if (batchId && req.user?.role!=="admin" && !allowed?.includes(batchId)) { res.status(403).json({ message:"You do not have access to this batch" }); return; }
  let data=await listLearningRecords("note",notes,batchId?{batchId}:{});
  if (!batchId && allowed) data=data.filter(item=>allowed.includes(item.batchId));
  res.json({ data });
});
app.post("/api/notes", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ title:z.string().trim().min(2),batchId:z.string(),subjectId:z.string(),resourceUrl:z.string().url(),type:z.string().default("Resource") }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a title, batch, subject, and valid resource URL" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) { res.status(403).json({ message:"You can only add resources to your assigned batches" }); return; }
  const note={ id:crypto.randomUUID(),...parsed.data,size:"External resource",downloadable:true };
  await saveLearningRecord("note",note,notes);
  res.status(201).json({ data:note });
});
app.patch("/api/notes/:noteId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({title:z.string().trim().min(2),subjectId:z.string().min(1),resourceUrl:z.string().url(),type:z.string().optional()}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Enter a title, subject, and valid resource URL"});return}
  const note=(await listLearningRecords("note",notes)).find(item=>item.id===req.params.noteId);
  if(!note){res.status(404).json({message:"Resource not found"});return}
  if(!await hasBatchAccess(req.user?.id??"",req.user?.role??"teacher",note.batchId)){res.status(403).json({message:"You can only edit resources in your assigned batches"});return}
  const batchSubjects=await listLearningRecords("subject",subjects,{batchId:note.batchId});
  if(!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)){res.status(400).json({message:"Choose a subject from this resource's batch"});return}
  Object.assign(note,parsed.data);
  await saveLearningRecord("note",note,notes);
  res.json({data:note});
});
app.get("/api/tests", requireAuth, async (req:AuthRequest,res) => {
  const allowed=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  if (batchId && req.user?.role!=="admin" && !allowed?.includes(batchId)) { res.status(403).json({ message:"You do not have access to this batch" }); return; }
  let data=await listLearningRecords("test",tests);
  if (batchId) data=data.filter(item=>item.batchId===batchId);
  if (allowed) data=data.filter(item=>allowed.includes(item.batchId));
  const studentId=req.user?.id??"";
  const submissions=req.user?.role==="student"
    ?await listLearningRecords<TestSubmission>("submission",learningSubmissions,{ownerId:studentId})
    :[];
  res.json({ data:data.map(item=>{
    const attemptsUsed=submissions.filter(submission=>submission.testId===item.id).length;
    return {
      ...item,
      questions:req.user?.role==="student"||req.user?.role==="parent"?item.questions.map(({ id,prompt,options,points })=>({ id,prompt,options,points })):item.questions,
      ...(req.user?.role==="student"?{attemptsUsed,attemptsRemaining:Math.max(0,3-attemptsUsed)}:{}),
    };
  }) });
});
app.post("/api/tests", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({
    title:z.string().trim().min(2),batchId:z.string(),subjectId:z.string(),durationMinutes:z.number().int().positive(),
    questions:z.array(z.object({ prompt:z.string().trim().min(2),options:z.array(z.string().trim().min(1)).min(2),correctOption:z.number().int().min(0),points:z.number().int().positive().default(1),explanation:z.string().trim().min(2) })).min(1),
    startAt:z.string().datetime().nullable().optional(),endAt:z.string().datetime().nullable().optional(),
  }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter test details and at least one valid question" }); return; }
  if(parsed.data.startAt&&parsed.data.endAt&&Date.parse(parsed.data.endAt)<=Date.parse(parsed.data.startAt)){res.status(400).json({message:"The test end time must be after its start time"});return}
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) { res.status(403).json({ message:"You can only create tests for your assigned batches" }); return; }
  if (parsed.data.questions.some(question=>question.correctOption>=question.options.length)) { res.status(400).json({ message:"Each answer key must match one of its options" }); return; }
  const batchSubjects=await listLearningRecords("subject",subjects,{ batchId:parsed.data.batchId });
  if (!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)) { res.status(400).json({ message:"Choose a subject from the selected batch" }); return; }
  const record:TestRecord={
    id:crypto.randomUUID(),title:parsed.data.title,batchId:parsed.data.batchId,subjectId:parsed.data.subjectId,
    durationMinutes:parsed.data.durationMinutes,status:"available",questionCount:parsed.data.questions.length,negativeMarking:false,
    questions:parsed.data.questions.map(question=>({ ...question,id:crypto.randomUUID() })),
    ...(parsed.data.startAt?{startAt:parsed.data.startAt}:{}),
    ...(parsed.data.endAt?{endAt:parsed.data.endAt}:{}),
  };
  await saveLearningRecord("test",record,tests);
  res.status(201).json({ data:record });
});
app.patch("/api/tests/:testId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({
    title:z.string().trim().min(2),subjectId:z.string().min(1),durationMinutes:z.number().int().positive(),
    questions:z.array(z.object({id:z.string().optional(),prompt:z.string().trim().min(2),options:z.array(z.string().trim().min(1)).min(2),correctOption:z.number().int().min(0),points:z.number().int().positive().default(1),explanation:z.string().trim().min(2).optional()})).min(1),
    startAt:z.string().datetime().nullable().optional(),endAt:z.string().datetime().nullable().optional(),
  }).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Enter valid test details and at least one question"});return}
  if(parsed.data.startAt&&parsed.data.endAt&&Date.parse(parsed.data.endAt)<=Date.parse(parsed.data.startAt)){res.status(400).json({message:"The test end time must be after its start time"});return}
  const record=(await listLearningRecords("test",tests)).find(item=>item.id===req.params.testId);
  if(!record){res.status(404).json({message:"Test not found"});return}
  if(!await hasBatchAccess(req.user?.id??"",req.user?.role??"teacher",record.batchId)){res.status(403).json({message:"You can only edit tests in your assigned batches"});return}
  const batchSubjects=await listLearningRecords("subject",subjects,{batchId:record.batchId});
  if(!batchSubjects.some(subject=>subject.id===parsed.data.subjectId)){res.status(400).json({message:"Choose a subject from this test's batch"});return}
  if(parsed.data.questions.some(question=>question.correctOption>=question.options.length)){res.status(400).json({message:"Each answer key must match one of its options"});return}
  const questions=parsed.data.questions.map(question=>({
    ...question,
    explanation:question.explanation??record.questions.find(existing=>existing.id===question.id)?.explanation??"",
    id:record.questions.find(existing=>existing.id===question.id)?.id??crypto.randomUUID(),
  }));
  const questionsChanged=record.questions.length!==questions.length||record.questions.some((question,index)=>{
    const updated=questions[index];
    return question.id!==updated.id
      ||question.prompt!==updated.prompt
      ||question.correctOption!==updated.correctOption
      ||question.points!==updated.points
      ||question.explanation!==updated.explanation
      ||JSON.stringify(question.options)!==JSON.stringify(updated.options);
  });
  Object.assign(record,{
    title:parsed.data.title,subjectId:parsed.data.subjectId,durationMinutes:parsed.data.durationMinutes,
    questionCount:questions.length,questions,
    ...(parsed.data.startAt?{startAt:parsed.data.startAt}:{startAt:undefined}),
    ...(parsed.data.endAt?{endAt:parsed.data.endAt}:{endAt:undefined}),
  });
  if(questionsChanged)await deleteRelatedLearningRecords("submission","testId",record.id,learningSubmissions);
  await saveLearningRecord("test",record,tests);
  res.json({data:record,submissionsReset:questionsChanged});
});
app.get("/api/tests/:testId", requireAuth, async (req:AuthRequest,res) => {
  const allTests=await listLearningRecords("test",tests);
  const testRecord=allTests.find(item=>item.id===req.params.testId);
  if (!testRecord) { res.status(404).json({ message:"Test not found" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "student",testRecord.batchId)) { res.status(403).json({ message:"Enroll in this batch to take this test" }); return; }
  const studentId=req.user?.id??"";
  const studentSubmissions=req.user?.role==="student"
    ? await listLearningRecords<TestSubmission>("submission",learningSubmissions,{ownerId:studentId})
    : [];
  const attemptsUsed=studentSubmissions.filter(item=>item.testId===testRecord.id).length;
  const windowMessage=testWindowMessage(testRecord);
  if(req.user?.role==="student"&&windowMessage){res.status(409).json({message:windowMessage});return}
  const data=req.user?.role==="student"||req.user?.role==="parent"
    ? {
      ...testRecord,
      questions:testRecord.questions.map(({ id,prompt,options,points })=>({ id,prompt,options,points })),
      ...(req.user?.role==="student"?{attemptsUsed,attemptsRemaining:Math.max(0,3-attemptsUsed)}:{}),
    }
    : testRecord;
  res.json({ data });
});
app.post("/api/tests/:testId/submit", requireAuth, requireRole("student"), async (req:AuthRequest,res) => {
  const parsed=z.object({ answers:z.record(z.string(),z.number().int().min(0)) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Submit an option index for each answered question" }); return; }
  const allTests=await listLearningRecords("test",tests);
  const testRecord=allTests.find(item=>item.id===req.params.testId);
  if (!testRecord) { res.status(404).json({ message:"Test not found" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "","student",testRecord.batchId)) { res.status(403).json({ message:"Enroll in this batch to submit this test" }); return; }
  const windowMessage=testWindowMessage(testRecord);
  if(windowMessage){res.status(409).json({message:windowMessage});return}
  const studentId=req.user?.id ?? "";
  const submissions=await listLearningRecords<TestSubmission>("submission",learningSubmissions,{ ownerId:studentId });
  const previousSubmissions=submissions.filter(item=>item.testId===testRecord.id);
  if(previousSubmissions.length>=3){res.status(409).json({message:"You have used all 3 attempts for this test"});return}
  const attemptNumber=previousSubmissions.length+1;
  const score=testRecord.questions.reduce((total,question)=>total+(parsed.data.answers[question.id]===question.correctOption?question.points:0),0);
  const maxScore=testRecord.questions.reduce((total,question)=>total+question.points,0);
  const questionResults=reviewTestAnswers(testRecord.questions,parsed.data.answers);
  const submission:TestSubmission={
    id:`${studentId}:${testRecord.id}:${attemptNumber}`,studentId,testId:testRecord.id,batchId:testRecord.batchId,
    answers:parsed.data.answers,score,maxScore,submittedAt:new Date().toISOString(),attemptNumber,questionResults,
  };
  await saveLearningRecord("submission",submission,learningSubmissions,studentId);
  res.json({ data:{ testId:testRecord.id,score,maxScore,submittedAt:submission.submittedAt,attemptNumber,attemptsRemaining:Math.max(0,3-attemptNumber),questionResults } });
});
app.get("/api/tests/:testId/my-submissions",requireAuth,requireRole("student"),async(req:AuthRequest,res)=>{
  const testRecord=(await listLearningRecords("test",tests)).find(item=>item.id===req.params.testId);
  if(!testRecord){res.status(404).json({message:"Test not found"});return}
  const studentId=req.user?.id??"";
  if(!await hasBatchAccess(studentId,"student",testRecord.batchId)){
    res.status(403).json({message:"Enroll in this batch to view your test results"});
    return;
  }
  const submissions=await listLearningRecords<TestSubmission>("submission",learningSubmissions,{ownerId:studentId});
  const ownSubmissions=submissions.filter(item=>item.testId===testRecord.id)
    .sort((a,b)=>a.submittedAt.localeCompare(b.submittedAt));
  res.json({data:ownSubmissions.map((item,index)=>({
    ...item,
    attemptNumber:item.attemptNumber??index+1,
    questionResults:item.questionResults??reviewTestAnswers(testRecord.questions,item.answers),
  }))});
});
app.get("/api/tests/:testId/submissions", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const testRecord=(await listLearningRecords("test",tests)).find(item=>item.id===req.params.testId);
  if (!testRecord) { res.status(404).json({ message:"Test not found" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",testRecord.batchId)) { res.status(403).json({ message:"You can only view submissions for your assigned batches" }); return; }
  const submissions=await listLearningRecords<TestSubmission>("submission",learningSubmissions);
  const testSubmissions=submissions.filter(item=>item.testId===testRecord.id);
  const namesById=new Map(memoryUsers.map(user=>[user.id,user.name]));
  if(mongoose.connection.readyState===1){
    const users=await UserModel.find().select("name").lean();
    users.forEach(user=>namesById.set(String(user._id),user.name));
  }
  res.json({ data:testSubmissions.map(item=>({
    ...item,
    studentName:namesById.get(item.studentId)??"Unknown student",
    attemptNumber:item.attemptNumber??1,
    questionResults:item.questionResults??reviewTestAnswers(testRecord.questions,item.answers),
  })).sort((a,b)=>a.submittedAt.localeCompare(b.submittedAt)) });
});
app.get("/api/live-classes", requireAuth, async (req:AuthRequest,res) => {
  const allowed=await getAccessibleBatchIds({ id:req.user?.id ?? "",role:req.user?.role ?? "student" });
  const batchId=req.query.batchId?String(req.query.batchId):undefined;
  if (batchId && req.user?.role!=="admin" && !allowed?.includes(batchId)) { res.status(403).json({ message:"You do not have access to this batch" }); return; }
  let data=await listLearningRecords("liveClass",liveClasses);
  if (batchId) data=data.filter(item=>item.batchId===batchId);
  if (allowed) data=data.filter(item=>allowed.includes(item.batchId));
  res.json({ data });
});
app.post("/api/live-classes", requireAuth, requireRole("teacher","admin"), async (req:AuthRequest,res) => {
  const parsed=z.object({ title:z.string().trim().min(2),batchId:z.string(),startsAt:z.string().datetime(),durationMinutes:z.number().int().min(1).max(1440).optional(),meetingUrl:z.string().url() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a title, batch, valid date/time, and meeting URL" }); return; }
  if (!await hasBatchAccess(req.user?.id ?? "",req.user?.role ?? "teacher",parsed.data.batchId)) { res.status(403).json({ message:"You can only schedule classes for your assigned batches" }); return; }
  const actor=mongoose.connection.readyState===1 && mongoose.isValidObjectId(req.user?.id ?? "")?await UserModel.findById(req.user?.id).select("name").lean():null;
  const memoryActor=memoryUsers.find(user=>user.id===req.user?.id);
  const liveClass:(typeof liveClasses)[number]={ id:crypto.randomUUID(),batchId:parsed.data.batchId,title:parsed.data.title,teacher:actor?.name ?? memoryActor?.name ?? "Teacher",startsAt:parsed.data.startsAt,durationMinutes:parsed.data.durationMinutes??60,status:"scheduled",meetingUrl:parsed.data.meetingUrl };
  await saveLearningRecord("liveClass",liveClass,liveClasses);
  res.status(201).json({ data:liveClass });
});
app.patch("/api/live-classes/:classId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  const parsed=z.object({title:z.string().trim().min(2),startsAt:z.string().datetime(),durationMinutes:z.number().int().min(1).max(1440).optional(),meetingUrl:z.string().url()}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Enter a title, valid date/time, and meeting URL"});return}
  const liveClass=(await listLearningRecords("liveClass",liveClasses)).find(item=>item.id===req.params.classId);
  if(!liveClass){res.status(404).json({message:"Live class not found"});return}
  if(!await hasBatchAccess(req.user?.id??"",req.user?.role??"teacher",liveClass.batchId)){res.status(403).json({message:"You can only edit live classes in your assigned batches"});return}
  Object.assign(liveClass,{...parsed.data,durationMinutes:parsed.data.durationMinutes??liveClass.durationMinutes??60});
  await saveLearningRecord("liveClass",liveClass,liveClasses);
  res.json({data:liveClass});
});
app.delete("/api/lectures/:contentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  await removeManagedContent(req,res,"lecture",lectures,"Lecture");
});
app.delete("/api/reels/:contentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  await removeManagedContent(req,res,"reel",reels,"Reel");
});
app.delete("/api/notes/:contentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  await removeManagedContent(req,res,"note",notes,"Resource");
});
app.delete("/api/tests/:contentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  await removeManagedContent(req,res,"test",tests,"Test");
});
app.delete("/api/live-classes/:contentId",requireAuth,requireRole("teacher","admin"),async(req:AuthRequest,res)=>{
  await removeManagedContent(req,res,"liveClass",liveClasses,"Live class");
});
app.get("/api/payments", requireAuth, async (req:AuthRequest,res) => {
  const data=await listLearningRecords<PaymentRecord>("payment",payments,req.user?.role==="admin"?{}:{ ownerId:req.user?.id ?? "" });
  res.json({ data });
});
app.post("/api/payments/order", requireAuth, requireRole("student"), async (req:AuthRequest,res) => {
  const parsed=z.object({ batchId:z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Select a batch to purchase" }); return; }
  const batch=await getBatch(parsed.data.batchId);
  if (!batch) { res.status(404).json({ message:"Batch not found" }); return; }
  if (batch.type!=="paid" || batch.fee<=0) { res.status(400).json({ message:"This batch does not require payment" }); return; }
  const keyId=process.env.RAZORPAY_KEY_ID;
  const keySecret=process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) { res.status(503).json({ message:"Online payments are not configured. Contact the administrator to enroll." }); return; }
  const amount=Math.round(batch.fee*100);
  const orderResponse=await fetch("https://api.razorpay.com/v1/orders",{
    method:"POST",
    headers:{ Authorization:`Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,"Content-Type":"application/json" },
    body:JSON.stringify({ amount,currency:"INR",receipt:`mp_${crypto.randomUUID().replaceAll("-","").slice(0,20)}` }),
  });
  if (!orderResponse.ok) {
    console.error("Razorpay order creation failed",orderResponse.status);
    res.status(502).json({ message:"Payment provider could not create an order. Please try again later." });
    return;
  }
  const orderParsed=z.object({ id:z.string(),amount:z.number(),currency:z.string() }).safeParse(await orderResponse.json());
  if (!orderParsed.success) {
    res.status(502).json({ message:"Payment provider returned an invalid order response" });
    return;
  }
  const payment:PaymentRecord={ id:crypto.randomUUID(),studentId:req.user?.id ?? "",batchId:batch.id,amount:batch.fee,status:"created",createdAt:new Date().toISOString(),orderId:orderParsed.data.id };
  await saveLearningRecord("payment",payment,payments,payment.studentId);
  res.status(201).json({ data:{ orderId:orderParsed.data.id,amount:orderParsed.data.amount,currency:orderParsed.data.currency,keyId } });
});
app.post("/api/payments/verify", requireAuth, requireRole("student"), async (req:AuthRequest,res) => {
  const parsed=z.object({ razorpayOrderId:z.string().min(1),razorpayPaymentId:z.string().min(1),razorpaySignature:z.string().regex(/^[a-f0-9]{64}$/i),batchId:z.string().optional() }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Payment verification data is incomplete" }); return; }
  const secret=process.env.RAZORPAY_KEY_SECRET;
  if (!secret) { res.status(503).json({ message:"Payment verification is not configured" }); return; }
  const expected=crypto.createHmac("sha256",secret).update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`).digest();
  const provided=Buffer.from(parsed.data.razorpaySignature,"hex");
  if (provided.length!==expected.length || !crypto.timingSafeEqual(provided,expected)) {
    res.status(400).json({ message:"Payment signature is invalid" });
    return;
  }
  const studentId=req.user?.id ?? "";
  const studentPayments=await listLearningRecords<PaymentRecord>("payment",payments,{ ownerId:studentId });
  const payment=studentPayments.find(item=>item.orderId===parsed.data.razorpayOrderId);
  if (!payment || (parsed.data.batchId && parsed.data.batchId!==payment.batchId)) { res.status(404).json({ message:"Payment order was not found for this account" }); return; }
  if (payment.status==="paid") { res.json({ data:{ status:"paid",batchId:payment.batchId } }); return; }
  const keyId=process.env.RAZORPAY_KEY_ID;
  if (!keyId) { res.status(503).json({ message:"Payment provider verification is not configured" }); return; }
  const providerResponse=await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(parsed.data.razorpayPaymentId)}`,{
    headers:{ Authorization:`Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}` },
  });
  if (!providerResponse.ok) {
    console.error("Razorpay payment lookup failed",providerResponse.status);
    res.status(502).json({ message:"Payment provider could not confirm this payment. Please try again later." });
    return;
  }
  const providerPayment=z.object({
    id:z.string(),order_id:z.string(),amount:z.number().int().positive(),currency:z.string(),status:z.string(),
  }).safeParse(await providerResponse.json());
  if (!providerPayment.success) {
    res.status(502).json({ message:"Payment provider returned invalid payment details" });
    return;
  }
  if (providerPayment.data.id!==parsed.data.razorpayPaymentId
    || providerPayment.data.order_id!==payment.orderId
    || providerPayment.data.amount!==Math.round(payment.amount*100)
    || providerPayment.data.currency!=="INR") {
    res.status(400).json({ message:"Payment details do not match this order" });
    return;
  }
  if (providerPayment.data.status!=="captured") {
    res.status(409).json({ message:"Payment has not been captured yet" });
    return;
  }
  payment.status="paid";
  payment.paymentId=parsed.data.razorpayPaymentId;
  await saveLearningRecord("payment",payment,payments,studentId);
  const batch=await getBatch(payment.batchId);
  if (!batch) { res.status(404).json({ message:"The purchased batch no longer exists" }); return; }
  if (mongoose.connection.readyState===1) {
    await BatchModel.updateOne({ id:batch.id,studentIds:{ $ne:studentId } },{ $addToSet:{ studentIds:studentId },$inc:{ students:1 } });
    if (mongoose.isValidObjectId(studentId)) await UserModel.updateOne({ _id:studentId },{ $addToSet:{ batchIds:batch.id } });
  } else {
    if (!batch.studentIds.includes(studentId)) { batch.studentIds.push(studentId);batch.students=batch.studentIds.length; }
    const user=memoryUsers.find(item=>item.id===studentId);
    if (user && !user.batchIds.includes(batch.id)) user.batchIds.push(batch.id);
  }
  res.json({ data:{ status:"paid",batchId:batch.id } });
});
app.get("/api/notifications", requireAuth, async (req:AuthRequest,res) => {
  const data=await listLearningRecords<NotificationRecord>("notification",notifications,req.user?.role==="admin"?{}:{ ownerId:req.user?.id ?? "" });
  res.json({ data });
});
app.post("/api/notifications", requireAuth, requireRole("admin"), async (req,res) => {
  const parsed=z.object({ title:z.string().trim().min(2),message:z.string().trim().min(2) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message:"Enter a notification title and message" }); return; }
  const recipients=mongoose.connection.readyState===1
    ? (await UserModel.find({ status:"active" }).select("_id").lean()).map(user=>user._id.toString())
    : memoryUsers.filter(user=>user.status==="active").map(user=>user.id);
  const createdAt=new Date().toISOString();
  for (const studentId of recipients) {
    const notification:NotificationRecord={ id:crypto.randomUUID(),studentId,...parsed.data,createdAt,read:false };
    await saveLearningRecord("notification",notification,notifications,studentId);
  }
  res.status(201).json({ message:`Notification sent to ${recipients.length} active accounts`,data:{ recipientCount:recipients.length } });
});
app.post("/api/notifications/:notificationId/read", requireAuth, async (req:AuthRequest,res) => {
  const ownerId=req.user?.role==="admin"?undefined:req.user?.id ?? "";
  const userNotifications=await listLearningRecords<NotificationRecord>("notification",notifications,ownerId?{ ownerId }:{});
  const notification=userNotifications.find(item=>item.id===req.params.notificationId);
  if (!notification) { res.status(404).json({ message:"Notification not found" }); return; }
  notification.read=true;
  await saveLearningRecord("notification",notification,notifications,notification.studentId);
  res.json({ data:notification });
});

app.get("/api/progress", requireAuth, async (req:AuthRequest,res) => {
  const user={ id:req.user?.id ?? "",role:req.user?.role ?? "student" };
  const ownedStudentIds=user.role==="parent"?await getLinkedStudentIds(user.id):[user.id];
  const allProgress=await listLearningRecords<ProgressRecord>("progress",learningProgress,user.role==="student"?{ownerId:user.id}:user.role==="parent"?{ownerIds:ownedStudentIds}:{});
  const batchIds=await getAccessibleBatchIds(user);
  const data=user.role==="admin"?allProgress:allProgress.filter(progress=>
    user.role==="student"?progress.studentId===user.id:user.role==="parent"?ownedStudentIds.includes(progress.studentId):batchIds?.includes(progress.batchId),
  );
  res.json({ data });
});

app.get("/api/dashboard", requireAuth, async (req: AuthRequest, res) => {
  const role=req.user?.role ?? "student";
  const userId=req.user?.id ?? "";
  const batchIds=await getAccessibleBatchIds({ id:userId,role });
  const [allBatches,allSubjects,allLectures,allReels,allNotes,allTests,allClasses,allPayments,allNotifications]=await Promise.all([
    mongoose.connection.readyState===1?BatchModel.find().lean():Promise.resolve(batches),
    listLearningRecords("subject",subjects),listLearningRecords("lecture",lectures),listLearningRecords("reel",reels),
    listLearningRecords("note",notes),listLearningRecords("test",tests),listLearningRecords("liveClass",liveClasses),
    listLearningRecords<PaymentRecord>("payment",payments,role==="admin"?{}:{ ownerId:userId }),
    listLearningRecords<NotificationRecord>("notification",notifications,role==="admin"?{}:{ ownerId:userId }),
  ]);
  const inScope=<T extends {batchId?:string}>(items:T[])=>batchIds?items.filter(item=>item.batchId&&batchIds.includes(item.batchId)):items;
  const visibleBatches=batchIds?allBatches.filter(batch=>batchIds.includes(batch.id)):allBatches;
  const visibleLectures=inScope(allLectures);
  const linkedStudentIds=role==="parent"?await getLinkedStudentIds(userId):[userId];
  const progress=await listLearningRecords<ProgressRecord>("progress",learningProgress,role==="student"?{ownerId:userId}:role==="parent"?{ownerIds:linkedStudentIds}:{});
  const users=role==="admin"
    ? mongoose.connection.readyState===1
      ? await UserModel.countDocuments({ role:"student",status:"active" })
      : memoryUsers.filter(account=>account.role==="student"&&account.status==="active").length
    : role==="teacher"
      ? mongoose.connection.readyState===1
        ? await UserModel.countDocuments({ role:"student",status:"active",batchIds:{ $in:batchIds??[] } })
        : memoryUsers.filter(account=>account.role==="student"&&account.status==="active"&&account.batchIds.some(id=>batchIds?.includes(id))).length
      : 0;
  const visibleProgress=role==="admin"?progress:progress.filter(item=>
    role==="student"?item.studentId===userId:role==="parent"?linkedStudentIds.includes(item.studentId):batchIds?.includes(item.batchId),
  );
  const completedLessons=visibleProgress.filter(item=>item.kind==="lecture"&&item.completed).length;
  const totalLessons=role==="student"?visibleLectures.length:0;
  res.json({
    role,
    stats:{
      batches:visibleBatches.length,students:users,subjects:inScope(allSubjects).length,lectures:visibleLectures.length,
      reels:inScope(allReels).length,notes:inScope(allNotes).length,tests:inScope(allTests).length,
      liveClasses:inScope(allClasses).length,payments:allPayments.length,notifications:allNotifications.length,
      completedLessons,lessonProgress:totalLessons?Math.round(completedLessons/totalLessons*100):0,
    },
  });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

export async function start() {
  if (config.mongoUri) {
    try {
      await mongoose.connect(config.mongoUri);
      console.log("MongoDB connected");
    } catch (error) {
      if (config.isProduction) throw error;
      console.error("MongoDB connection failed; running with temporary in-memory account storage", error instanceof Error ? error.message : "");
    }
  } else {
    console.warn("MONGODB_URI not set; accounts and content will not persist across restarts");
  }
  const server = app.listen(port, "0.0.0.0", () => console.log(`API listening on http://localhost:${port}`));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      server.close(() => {
        void mongoose.disconnect().finally(() => {
          process.exitCode = 0;
        });
      });
    });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void start().catch((error: unknown) => {
    console.error("API startup failed", error);
    process.exitCode = 1;
  });
}
