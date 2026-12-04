import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
const { app } = await import("./server.js");

test("API exposes health and protects authenticated routes", async () => {
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, "ok");
    const readiness = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readiness.status, 200);

    const protectedResponse = await fetch(`${baseUrl}/api/lectures`);
    assert.equal(protectedResponse.status, 401);

    const secret = process.env.JWT_ACCESS_SECRET?.trim() || "development-only-change-me";
    const adminToken = jwt.sign({ id:"test-admin", role:"admin" }, secret);
    async function request(path:string,token:string,body?:unknown,method="GET") {
      return fetch(`${baseUrl}${path}`,{
        method,
        headers:{ Authorization:`Bearer ${token}`,"Content-Type":"application/json" },
        ...(body===undefined?{}:{body:JSON.stringify(body)}),
      });
    }
    const created = await fetch(`${baseUrl}/api/batches`, {
      method:"POST",
      headers:{ Authorization:`Bearer ${adminToken}`, "Content-Type":"application/json" },
      body:JSON.stringify({ name:"Test batch", description:"API test", fee:0, type:"free" }),
    });
    assert.equal(created.status, 201);
    const createdBatch = (await created.json()).data;
    assert.equal(createdBatch.name, "Test batch");

    const batchList = await request("/api/batches",adminToken);
    assert.equal(batchList.status, 200);
    assert((await batchList.json()).data.some((batch: { id:string }) => batch.id === createdBatch.id));

    const invalidPaidBatch = await fetch(`${baseUrl}/api/batches`, {
      method:"POST",
      headers:{ Authorization:`Bearer ${adminToken}`, "Content-Type":"application/json" },
      body:JSON.stringify({ name:"Invalid paid batch", fee:0, type:"paid" }),
    });
    assert.equal(invalidPaidBatch.status, 400);

    const deniedCreate = await request("/api/batches",jwt.sign({ id:"test-student",role:"student" },secret),{name:"Unauthorized batch",fee:0,type:"free"},"POST");
    assert.equal(deniedCreate.status,403);

    const teacherCreated=await request("/api/admin/users",adminToken,{name:"Test Teacher",email:`teacher-${Date.now()}@example.test`,password:"TeacherPassword123",role:"teacher"},"POST");
    assert.equal(teacherCreated.status,201);
    const teacher=(await teacherCreated.json()).data;
    const missingParent=await request("/api/admin/users",adminToken,{
      name:"Student Without Parent",email:`missing-parent-${Date.now()}@example.test`,password:"StudentPassword123",role:"student",
    },"POST");
    assert.equal(missingParent.status,400);
    const studentCreated=await request("/api/admin/users",adminToken,{
      name:"Test Student",email:`student-${Date.now()}@example.test`,password:"StudentPassword123",role:"student",
      parent:{name:"Test Parent",email:`parent-${Date.now()}@example.test`,password:"ParentPassword123"},
    },"POST");
    assert.equal(studentCreated.status,201);
    const studentCreation=(await studentCreated.json());
    const student=studentCreation.data;
    const parent=studentCreation.parent;
    assert.equal(student.parentId,parent.id);
    const parentLogin=await fetch(`${baseUrl}/api/auth/login`,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:parent.email,password:"ParentPassword123"}),
    });
    assert.equal(parentLogin.status,200);
    const parentToken=(await parentLogin.json()).token;
    const teacherToken=jwt.sign({id:teacher.id,role:"teacher"},secret);
    const studentToken=jwt.sign({id:student.id,role:"student"},secret);
    const previousResendApiKey=process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const websiteOrigin="https://master-point-5173.app.github.dev";
      const resetLinkResponse=await request(`/api/admin/users/${teacher.id}/password-reset-link`,adminToken,{origin:websiteOrigin},"POST");
      assert.equal(resetLinkResponse.status,201);
      const resetLinkResult=await resetLinkResponse.json();
      assert.equal(new URL(resetLinkResult.resetUrl).origin,websiteOrigin);
      const resetToken=new URL(resetLinkResult.resetUrl).searchParams.get("reset");
      assert(resetToken);
      const resetResponse=await fetch(`${baseUrl}/api/auth/reset-password`,{
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({token:resetToken,password:"UpdatedTeacherPassword123"}),
      });
      assert.equal(resetResponse.status,200);
      const oldPasswordLogin=await fetch(`${baseUrl}/api/auth/login`,{
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({email:teacher.email,password:"TeacherPassword123"}),
      });
      assert.equal(oldPasswordLogin.status,401);
      const newPasswordLogin=await fetch(`${baseUrl}/api/auth/login`,{
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({email:teacher.email,password:"UpdatedTeacherPassword123"}),
      });
      assert.equal(newPasswordLogin.status,200);
    } finally {
      if(previousResendApiKey===undefined)delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY=previousResendApiKey;
    }

    assert.equal((await request(`/api/batches/${createdBatch.id}/assignments`,adminToken,{userId:teacher.id,role:"teacher"},"POST")).status,200);
    assert.equal((await request(`/api/batches/${createdBatch.id}/assignments`,adminToken,{userId:student.id,role:"student"},"POST")).status,200);
    const subjectResponse=await request("/api/subjects",teacherToken,{name:"Mathematics",batchId:createdBatch.id},"POST");
    assert.equal(subjectResponse.status,201);
    const subject=(await subjectResponse.json()).data;

    const lectureResponse=await request("/api/lectures",teacherToken,{title:"Lesson 1",batchId:createdBatch.id,subjectId:subject.id,videoUrl:"https://media.example.test/lesson.mp4"},"POST");
    assert.equal(lectureResponse.status,201);
    let lecture=(await lectureResponse.json()).data;
    const updatedLectureResponse=await request(`/api/lectures/${lecture.id}`,teacherToken,{
      title:"Lesson 1 edited",subjectId:subject.id,chapter:"Updated chapter",videoUrl:"https://media.example.test/lesson-updated.mp4",
    },"PATCH");
    assert.equal(updatedLectureResponse.status,200);
    lecture=(await updatedLectureResponse.json()).data;
    assert.equal(lecture.title,"Lesson 1 edited");
    const nextLectureResponse=await request("/api/lectures",teacherToken,{title:"Lesson 2",batchId:createdBatch.id,subjectId:subject.id,videoUrl:"https://media.example.test/lesson-2.mp4"},"POST");
    assert.equal(nextLectureResponse.status,201);
    const nextLecture=(await nextLectureResponse.json()).data;
    assert.equal((await request(`/api/lectures?batchId=${createdBatch.id}`,studentToken)).status,200);
    const prematureCompletion=await request(`/api/lectures/${nextLecture.id}/progress`,studentToken,{watchedSeconds:120,completed:true},"POST");
    assert.equal(prematureCompletion.status,409);
    const progressResponse=await request(`/api/lectures/${lecture.id}/progress`,studentToken,{watchedSeconds:120,completed:true},"POST");
    assert.equal(progressResponse.status,200);

    const otherBatchResponse=await request("/api/batches",adminToken,{name:"Other batch",description:"Isolation check",fee:0,type:"free"},"POST");
    const otherBatch=(await otherBatchResponse.json()).data;
    const otherTeacherResponse=await request("/api/admin/users",adminToken,{name:"Other Teacher",email:`other-teacher-${Date.now()}@example.test`,password:"TeacherPassword123",role:"teacher"},"POST");
    const otherTeacher=(await otherTeacherResponse.json()).data;
    const otherStudentResponse=await request("/api/admin/users",adminToken,{
      name:"Other Student",email:`other-student-${Date.now()}@example.test`,password:"StudentPassword123",role:"student",
      parent:{name:"Other Parent",email:`other-parent-${Date.now()}@example.test`,password:"ParentPassword123"},
    },"POST");
    const otherStudentCreation=await otherStudentResponse.json();
    const otherStudent=otherStudentCreation.data;
    const otherParent=otherStudentCreation.parent;
    const otherStudentToken=jwt.sign({id:otherStudent.id,role:"student"},secret);
    const otherParentToken=jwt.sign({id:otherParent.id,role:"parent"},secret);
    assert.equal((await request(`/api/batches/${otherBatch.id}/assignments`,adminToken,{userId:otherTeacher.id,role:"teacher"},"POST")).status,200);
    assert.equal((await request(`/api/batches/${otherBatch.id}/assignments`,adminToken,{userId:otherStudent.id,role:"student"},"POST")).status,200);
    const otherSubjectResponse=await request("/api/subjects",jwt.sign({id:otherTeacher.id,role:"teacher"},secret),{name:"Science",batchId:otherBatch.id},"POST");
    const otherSubject=(await otherSubjectResponse.json()).data;
    const inaccessibleReuse=await request("/api/subjects/bulk",teacherToken,{batchId:createdBatch.id,names:["Physics"],reuseSubjectIds:[otherSubject.id]},"POST");
    assert.equal(inaccessibleReuse.status,403);
    const bulkSubjects=await request("/api/subjects/bulk",adminToken,{
      batchId:createdBatch.id,
      names:["Physics","Chemistry","Physics","Mathematics"],
      reuseSubjectIds:[otherSubject.id],
    },"POST");
    assert.equal(bulkSubjects.status,201);
    const bulkSubjectResult=await bulkSubjects.json();
    assert.deepEqual(bulkSubjectResult.data.map((item:{name:string})=>item.name),["Physics","Chemistry","Science"]);
    assert.deepEqual(bulkSubjectResult.skipped,["Physics","Mathematics"]);
    const duplicateBulkSubjects=await request("/api/subjects/bulk",adminToken,{
      batchId:createdBatch.id,
      names:["Physics","Chemistry"],
      reuseSubjectIds:[otherSubject.id],
    },"POST");
    assert.equal(duplicateBulkSubjects.status,201);
    assert.equal((await duplicateBulkSubjects.json()).data.length,0);
    const otherLectureResponse=await request("/api/lectures",jwt.sign({id:otherTeacher.id,role:"teacher"},secret),{title:"Other lesson",batchId:otherBatch.id,subjectId:otherSubject.id,videoUrl:"https://media.example.test/other.mp4"},"POST");
    const otherLecture=(await otherLectureResponse.json()).data;
    const otherTeacherToken=jwt.sign({id:otherTeacher.id,role:"teacher"},secret);
    const otherTestResponse=await request("/api/tests",otherTeacherToken,{
      title:"Other batch check",batchId:otherBatch.id,subjectId:otherSubject.id,durationMinutes:10,
      questions:[{prompt:"Pick A",options:["A","B"],correctOption:0,explanation:"Option A is the correct choice."}],
    },"POST");
    const otherTest=(await otherTestResponse.json()).data;
    const otherStudentTest=(await (await request(`/api/tests/${otherTest.id}`,otherStudentToken)).json()).data;
    assert.equal((await request(`/api/tests/${otherTest.id}/submit`,otherStudentToken,{answers:{[otherStudentTest.questions[0].id]:0}},"POST")).status,200);
    assert.equal((await request(`/api/lectures/${lecture.id}`,otherTeacherToken,undefined,"DELETE")).status,403);
    assert.equal((await request(`/api/lectures/${otherLecture.id}/progress`,otherStudentToken,{watchedSeconds:120,completed:true},"POST")).status,200);
    const teacherDashboard=await request("/api/dashboard",teacherToken);
    assert.equal((await teacherDashboard.json()).stats.completedLessons,1);
    const nextProgressResponse=await request(`/api/lectures/${nextLecture.id}/progress`,studentToken,{watchedSeconds:60,completed:true},"POST");
    assert.equal(nextProgressResponse.status,200);
    const savedNextProgress=(await nextProgressResponse.json()).data;
    assert.equal(savedNextProgress.completed,true);
    const repeatedProgressResponse=await request(`/api/lectures/${nextLecture.id}/progress`,studentToken,{watchedSeconds:10,completed:false},"POST");
    const repeatedProgress=(await repeatedProgressResponse.json()).data;
    assert.equal(repeatedProgress.completed,true);
    assert.equal(repeatedProgress.watchedSeconds,60);

    const missingExplanationResponse=await request("/api/tests",teacherToken,{
      title:"Missing explanation",batchId:createdBatch.id,subjectId:subject.id,durationMinutes:15,
      questions:[{prompt:"2 + 2?",options:["3","4"],correctOption:1,points:2}],
    },"POST");
    assert.equal(missingExplanationResponse.status,400);
    const testResponse=await request("/api/tests",teacherToken,{
      title:"Lesson check",batchId:createdBatch.id,subjectId:subject.id,durationMinutes:15,
      questions:[{prompt:"2 + 2?",options:["3","4"],correctOption:1,points:2,explanation:"Adding two and two gives four."}],
    },"POST");
    assert.equal(testResponse.status,201);
    const learningTest=(await testResponse.json()).data;
    const studentTestResponse=await request(`/api/tests/${learningTest.id}`,studentToken);
    const studentTest=(await studentTestResponse.json()).data;
    assert.equal("correctOption" in studentTest.questions[0],false);
    assert.equal("explanation" in studentTest.questions[0],false);
    assert.equal(studentTest.attemptsRemaining,3);
    const firstSubmission=await request(`/api/tests/${learningTest.id}/submit`,studentToken,{answers:{[studentTest.questions[0].id]:0}},"POST");
    const firstResult=(await firstSubmission.json()).data;
    assert.equal(firstSubmission.status,200);
    assert.equal(firstResult.score,0);
    assert.equal(firstResult.attemptNumber,1);
    assert.equal(firstResult.attemptsRemaining,2);
    const listedStudentTests=(await (await request(`/api/tests?batchId=${createdBatch.id}`,studentToken)).json()).data;
    const listedStudentTest=listedStudentTests.find((item:{id:string})=>item.id===learningTest.id);
    assert.equal(listedStudentTest.attemptsRemaining,2);
    assert.equal("correctOption" in listedStudentTest.questions[0],false);
    assert.equal("explanation" in listedStudentTest.questions[0],false);
    assert.deepEqual(firstResult.questionResults[0],{
      questionId:studentTest.questions[0].id,
      prompt:"2 + 2?",
      selectedOption:0,
      selectedAnswer:"3",
      correctOption:1,
      correctAnswer:"4",
      correct:false,
      explanation:"Adding two and two gives four.",
    });
    const secondSubmission=await request(`/api/tests/${learningTest.id}/submit`,studentToken,{answers:{[studentTest.questions[0].id]:1}},"POST");
    assert.equal((await secondSubmission.json()).data.attemptNumber,2);
    const thirdSubmission=await request(`/api/tests/${learningTest.id}/submit`,studentToken,{answers:{[studentTest.questions[0].id]:0}},"POST");
    assert.equal((await thirdSubmission.json()).data.attemptNumber,3);
    assert.equal((await request(`/api/tests/${learningTest.id}/submit`,studentToken,{answers:{[studentTest.questions[0].id]:1}},"POST")).status,409);
    const exhaustedTest=(await (await request(`/api/tests/${learningTest.id}`,studentToken)).json()).data;
    assert.equal(exhaustedTest.attemptsRemaining,0);
    const teacherSubmissionsResponse=await request(`/api/tests/${learningTest.id}/submissions`,teacherToken);
    assert.equal(teacherSubmissionsResponse.status,200);
    const teacherSubmissions=(await teacherSubmissionsResponse.json()).data;
    assert.equal(teacherSubmissions.length,3);
    assert.deepEqual(teacherSubmissions.map((item:{attemptNumber:number})=>item.attemptNumber),[1,2,3]);
    assert.equal(teacherSubmissions[0].studentName,student.name);
    assert.equal(teacherSubmissions[0].questionResults[0].explanation,"Adding two and two gives four.");
    assert.equal((await request(`/api/tests/${learningTest.id}/submissions`,studentToken)).status,403);
    assert.equal((await request(`/api/tests/${learningTest.id}/submissions`,parentToken)).status,403);
    assert.equal((await request(`/api/tests/${learningTest.id}/submissions`,otherTeacherToken)).status,403);
    const ownMarks=(await (await request("/api/marks?studentId="+otherStudent.id,studentToken)).json()).data;
    assert.equal(ownMarks.length,3);
    assert.equal(ownMarks[0].studentId,student.id);
    assert.equal((await (await request("/api/marks",parentToken)).json()).data.length,3);
    const otherStudentMarks=(await (await request("/api/marks",otherStudentToken)).json()).data;
    const otherParentMarks=(await (await request("/api/marks",otherParentToken)).json()).data;
    assert.equal(otherStudentMarks.length,1);
    assert.equal(otherParentMarks.length,1);
    assert.equal(ownMarks.some((mark:{studentId:string})=>mark.studentId===otherStudent.id),false);
    assert.equal((await request(`/api/marks?batchId=${otherBatch.id}`,parentToken)).status,403);
    assert.equal((await (await request(`/api/marks?batchId=${createdBatch.id}`,teacherToken)).json()).data.length,3);
    const today=new Date().toISOString().slice(0,10);
    const attendanceRoster=(await (await request(`/api/attendance?batchId=${createdBatch.id}&date=${today}`,teacherToken)).json()).data;
    assert.equal(attendanceRoster.length,1);
    assert.equal(attendanceRoster[0].status,"out");
    assert.equal(attendanceRoster[0].parentName,parent.name);
    const markedPresent=await request(`/api/attendance/${createdBatch.id}/${student.id}`,adminToken,{date:today,status:"present"},"PUT");
    assert.equal(markedPresent.status,200);
    const presentRecord=(await markedPresent.json()).data;
    assert.equal(presentRecord.sessions.length,1);
    assert.ok(presentRecord.sessions[0].inAt);
    assert.equal(presentRecord.sessions[0].outAt,undefined);
    assert.ok(Number.isInteger(presentRecord.totalPresentSeconds));
    const studentAttendance=(await (await request(`/api/attendance?date=${today}`,studentToken)).json()).data[0];
    assert.equal(studentAttendance.status,"present");
    assert.equal(studentAttendance.sessions.length,1);
    assert.equal((await (await request(`/api/attendance?date=${today}`,parentToken)).json()).data[0].studentId,student.id);
    assert.equal((await (await request(`/api/attendance?date=${today}`,otherStudentToken)).json()).data.length,0);
    assert.equal((await (await request(`/api/attendance?date=${today}`,otherParentToken)).json()).data.length,0);
    assert.equal((await request(`/api/attendance?batchId=${createdBatch.id}&date=${today}`,otherParentToken)).status,403);
    assert.equal((await request(`/api/batches/${createdBatch.id}`,otherParentToken)).status,403);
    assert.equal((await request(`/api/attendance/${createdBatch.id}/${student.id}`,parentToken,{date:today,status:"out"},"PUT")).status,403);
    const markedOut=await request(`/api/attendance/${createdBatch.id}/${student.id}`,teacherToken,{date:today,status:"out"},"PUT");
    assert.equal(markedOut.status,200);
    const outRecord=(await markedOut.json()).data;
    assert.equal(outRecord.status,"out");
    assert.ok(outRecord.sessions[0].outAt);
    assert.equal(outRecord.totalPresentSeconds,outRecord.sessions.reduce((total:number,session:{durationSeconds:number})=>total+session.durationSeconds,0));
    assert.equal((await (await request(`/api/attendance?date=${today}`,parentToken)).json()).data[0].status,"out");
    await request(`/api/attendance/${createdBatch.id}/${student.id}`,teacherToken,{date:today,status:"present"},"PUT");
    const checkedInAgain=await request(`/api/attendance/${createdBatch.id}/${student.id}`,teacherToken,{date:today,status:"out"},"PUT");
    const multipleSessions=(await checkedInAgain.json()).data;
    assert.equal(multipleSessions.sessions.length,2);
    assert.ok(multipleSessions.sessions.every((session:{inAt:string;outAt?:string})=>session.inAt&&session.outAt));
    assert.equal(multipleSessions.totalPresentSeconds,multipleSessions.sessions.reduce((total:number,session:{durationSeconds:number})=>total+session.durationSeconds,0));
    assert.equal((await request(`/api/attendance/${otherBatch.id}/${otherStudent.id}`,teacherToken,{date:today,status:"present"},"PUT")).status,403);
    const updatedTestResponse=await request(`/api/tests/${learningTest.id}`,teacherToken,{
      title:"Updated lesson check",subjectId:subject.id,durationMinutes:20,
      questions:learningTest.questions,startAt:null,endAt:null,
    },"PATCH");
    assert.equal(updatedTestResponse.status,200);
    const updatedTest=(await updatedTestResponse.json());
    assert.equal(updatedTest.data.title,"Updated lesson check");
    assert.equal(updatedTest.submissionsReset,false);
    assert.equal((await (await request(`/api/tests/${learningTest.id}/submissions`,teacherToken)).json()).data.length,3);
    const closedTestResponse=await request(`/api/tests/${learningTest.id}`,teacherToken,{
      title:"Updated lesson check",subjectId:subject.id,durationMinutes:20,
      questions:learningTest.questions,startAt:null,endAt:new Date(Date.now()-60000).toISOString(),
    },"PATCH");
    assert.equal(closedTestResponse.status,200);
    assert.equal((await request(`/api/tests/${learningTest.id}`,studentToken)).status,409);
    const studentHistoryResponse=await request(`/api/tests/${learningTest.id}/my-submissions`,studentToken);
    assert.equal(studentHistoryResponse.status,200);
    const studentHistory=(await studentHistoryResponse.json()).data;
    assert.equal(studentHistory.length,3);
    assert.equal(studentHistory[0].studentId,student.id);
    assert.equal(studentHistory[0].questionResults[0].correct,false);
    assert.equal(studentHistory[0].questionResults[0].selectedAnswer,"3");
    assert.equal(studentHistory[0].questionResults[0].correctAnswer,"4");
    assert.equal((await request(`/api/tests/${learningTest.id}/my-submissions`,otherStudentToken)).status,403);
    assert.equal((await request(`/api/tests/${learningTest.id}/my-submissions`,parentToken)).status,403);
    assert.equal((await request(`/api/tests/${learningTest.id}/my-submissions`,teacherToken)).status,403);
    const invalidScheduleResponse=await request("/api/tests",teacherToken,{
      title:"Invalid schedule",batchId:createdBatch.id,subjectId:subject.id,durationMinutes:10,
      questions:[{prompt:"Choose one",options:["A","B"],correctOption:0,explanation:"A is correct."}],
      startAt:new Date(Date.now()+3600000).toISOString(),endAt:new Date(Date.now()+1800000).toISOString(),
    },"POST");
    assert.equal(invalidScheduleResponse.status,400);
    const scheduledStart=new Date(Date.now()+3600000).toISOString();
    const scheduledTestResponse=await request("/api/tests",teacherToken,{
      title:"Scheduled exam",batchId:createdBatch.id,subjectId:subject.id,durationMinutes:10,
      questions:[{prompt:"Choose one",options:["A","B"],correctOption:0,explanation:"A is correct."}],
      startAt:scheduledStart,
    },"POST");
    assert.equal(scheduledTestResponse.status,201);
    const scheduledTest=(await scheduledTestResponse.json()).data;
    assert.equal((await request(`/api/tests/${scheduledTest.id}`,studentToken)).status,409);
    assert.equal((await request(`/api/tests/${scheduledTest.id}/submit`,studentToken,{answers:{}},"POST")).status,409);

    const noteResponse=await request("/api/notes",teacherToken,{title:"Study sheet",batchId:createdBatch.id,subjectId:subject.id,resourceUrl:"https://files.example.test/notes.pdf"},"POST");
    assert.equal(noteResponse.status,201);
    let note=(await noteResponse.json()).data;
    const updatedNoteResponse=await request(`/api/notes/${note.id}`,teacherToken,{
      title:"Updated study sheet",subjectId:subject.id,resourceUrl:"https://files.example.test/updated-notes.pdf",
    },"PATCH");
    assert.equal(updatedNoteResponse.status,200);
    note=(await updatedNoteResponse.json()).data;
    assert.equal(note.title,"Updated study sheet");
    assert.equal((await request(`/api/notes?batchId=${createdBatch.id}`,studentToken)).status,200);
    const reelResponse=await request("/api/reels",teacherToken,{title:"Quick tip",batchId:createdBatch.id,subjectId:subject.id,sequenceNumber:1,duration:20,videoUrl:"https://media.example.test/reel.mp4"},"POST");
    assert.equal(reelResponse.status,201);
    let reel=(await reelResponse.json()).data;
    const updatedReelResponse=await request(`/api/reels/${reel.id}`,teacherToken,{
      title:"Updated quick tip",subjectId:subject.id,sequenceNumber:1,duration:25,videoUrl:"https://media.example.test/reel-updated.mp4",
    },"PATCH");
    assert.equal(updatedReelResponse.status,200);
    reel=(await updatedReelResponse.json()).data;
    assert.equal(reel.title,"Updated quick tip");
    assert.equal((await request(`/api/reels?batchId=${createdBatch.id}&subjectId=${subject.id}`,studentToken)).status,200);
    const liveResponse=await request("/api/live-classes",teacherToken,{title:"Review class",batchId:createdBatch.id,startsAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:45,meetingUrl:"https://meet.example.test/session"},"POST");
    assert.equal(liveResponse.status,201);
    let liveClass=(await liveResponse.json()).data;
    assert.equal(liveClass.durationMinutes,45);
    const updatedLiveResponse=await request(`/api/live-classes/${liveClass.id}`,teacherToken,{
      title:"Updated review class",startsAt:new Date(Date.now()+7200000).toISOString(),durationMinutes:75,meetingUrl:"https://meet.example.test/updated-session",
    },"PATCH");
    assert.equal(updatedLiveResponse.status,200);
    liveClass=(await updatedLiveResponse.json()).data;
    assert.equal(liveClass.durationMinutes,75);
    const studentLiveClasses=await request(`/api/live-classes?batchId=${createdBatch.id}`,studentToken);
    assert.equal(studentLiveClasses.status,200);
    assert.equal((await studentLiveClasses.json()).data[0].durationMinutes,75);
    assert.equal((await request(`/api/live-classes?batchId=${otherBatch.id}`,otherStudentToken)).status,200);
    assert.equal((await request(`/api/live-classes?batchId=${createdBatch.id}`,otherStudentToken)).status,403);
    const invalidLiveDuration=await request("/api/live-classes",teacherToken,{
      title:"Invalid duration",batchId:createdBatch.id,startsAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:0,meetingUrl:"https://meet.example.test/session",
    },"POST");
    assert.equal(invalidLiveDuration.status,400);
    const originalFetch=globalThis.fetch;
    const previousKeyId=process.env.RAZORPAY_KEY_ID;
    const previousKeySecret=process.env.RAZORPAY_KEY_SECRET;
    const previousWebhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET;
    const testKeyId="test-razorpay-key";
    const testKeySecret="test-razorpay-secret";
    process.env.RAZORPAY_KEY_ID=testKeyId;
    process.env.RAZORPAY_KEY_SECRET=testKeySecret;
    globalThis.fetch=async (input,init) => {
      const url=input instanceof Request?input.url:input.toString();
      if(url==="https://api.razorpay.com/v1/orders")return new Response(JSON.stringify({id:"order_test_paid",amount:50000,currency:"INR"}),{status:200});
      if(url==="https://api.razorpay.com/v1/payments/pay_test_captured")return new Response(JSON.stringify({id:"pay_test_captured",order_id:"order_test_paid",amount:50000,currency:"INR",status:"captured"}),{status:200});
      if(url==="https://api.razorpay.com/v1/payments/pay_test_pending")return new Response(JSON.stringify({id:"pay_test_pending",order_id:"order_test_paid",amount:50000,currency:"INR",status:"authorized"}),{status:200});
      return originalFetch(input,init);
    };
    try {
      const paidBatchResponse=await request("/api/batches",adminToken,{name:"Paid batch",description:"Checkout test",fee:500,type:"paid"},"POST");
      const paidBatch=(await paidBatchResponse.json()).data;
      const orderResponse=await request("/api/payments/order",studentToken,{batchId:paidBatch.id},"POST");
      assert.equal(orderResponse.status,201);
      const signPayment=(paymentId:string)=>createHmac("sha256",testKeySecret).update(`order_test_paid|${paymentId}`).digest("hex");
      const pendingResponse=await request("/api/payments/verify",studentToken,{razorpayOrderId:"order_test_paid",razorpayPaymentId:"pay_test_pending",razorpaySignature:signPayment("pay_test_pending"),batchId:paidBatch.id},"POST");
      assert.equal(pendingResponse.status,409);
      const verifiedResponse=await request("/api/payments/verify",studentToken,{razorpayOrderId:"order_test_paid",razorpayPaymentId:"pay_test_captured",razorpaySignature:signPayment("pay_test_captured"),batchId:paidBatch.id},"POST");
      assert.equal(verifiedResponse.status,200);
      assert.equal((await verifiedResponse.json()).data.status,"paid");

      process.env.RAZORPAY_WEBHOOK_SECRET="test-razorpay-webhook-secret";
      const webhookBody=JSON.stringify({
        event:"payment.captured",
        payload:{payment:{entity:{
          id:"pay_test_captured",order_id:"order_test_paid",amount:50000,currency:"INR",status:"captured",
        }}},
      });
      const webhookSignature=createHmac("sha256","test-razorpay-webhook-secret").update(webhookBody).digest("hex");
      const webhookResponse=await fetch(`${baseUrl}/api/payments/webhook`,{
        method:"POST",
        headers:{ "Content-Type":"application/json","x-razorpay-signature":webhookSignature },
        body:webhookBody,
      });
      const webhookResult=await webhookResponse.text();
      assert.equal(webhookResponse.status,200,webhookResult);
      assert.equal(JSON.parse(webhookResult).status,"paid");
    } finally {
      globalThis.fetch=originalFetch;
      if(previousKeyId===undefined)delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID=previousKeyId;
      if(previousKeySecret===undefined)delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET=previousKeySecret;
      if(previousWebhookSecret===undefined)delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET=previousWebhookSecret;
    }
    const roster=(await request("/api/teacher/students",teacherToken)).json();
    assert.equal((await roster).data[0].id,student.id);
    assert.equal((await roster).data[0].progress,"100%");

    const profile=await request("/api/auth/me",studentToken,{name:"Updated Student",email:student.email},"PUT");
    assert.equal((await profile.json()).data.name,"Updated Student");
    assert.equal((await request("/api/notifications",adminToken,{title:"Welcome",message:"Your new course is ready"},"POST")).status,201);
    const notificationsResponse=await request("/api/notifications",studentToken);
    const userNotifications=(await notificationsResponse.json()).data;
    assert.equal(userNotifications.length,1);
    assert.equal((await request(`/api/notifications/${userNotifications[0].id}/read`,studentToken,{},"POST")).status,200);
    assert.equal((await request(`/api/tests/${learningTest.id}`,otherTeacherToken,undefined,"DELETE")).status,403);
    assert.equal((await request(`/api/tests/${learningTest.id}`,teacherToken,undefined,"DELETE")).status,200);
    assert.equal((await request(`/api/tests/${scheduledTest.id}`,teacherToken,undefined,"DELETE")).status,200);
    assert.equal((await request(`/api/tests/${learningTest.id}`,studentToken)).status,404);
    assert.equal((await request(`/api/tests/${learningTest.id}/submissions`,teacherToken)).status,404);
    assert.equal((await request(`/api/notes/${note.id}`,teacherToken,undefined,"DELETE")).status,200);
    assert.equal((await request(`/api/reels/${reel.id}`,teacherToken,undefined,"DELETE")).status,200);
    assert.equal((await request(`/api/live-classes/${liveClass.id}`,teacherToken,undefined,"DELETE")).status,200);
    assert.equal((await request(`/api/lectures/${lecture.id}`,teacherToken,undefined,"DELETE")).status,200);
    const remainingLectures=(await (await request(`/api/lectures?batchId=${createdBatch.id}`,studentToken)).json()).data;
    assert.equal(remainingLectures.find((item:{id:string})=>item.id===nextLecture.id).serialNumber,1);
    const inactive=await request(`/api/admin/users/${student.id}/status`,adminToken,{status:"inactive"},"PATCH");
    assert.equal(inactive.status,200);
    assert.equal((await request("/api/teacher/students",studentToken)).status,401);
    const forbidden = await request("/api/batches",studentToken,{name:"Unauthorized batch",fee:0,type:"free"},"POST");
    assert.equal(forbidden.status, 401);
  } finally {
    server.close();
    await once(server, "close");
  }
});
