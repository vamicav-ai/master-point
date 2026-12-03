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
    const studentCreated=await request("/api/admin/users",adminToken,{name:"Test Student",email:`student-${Date.now()}@example.test`,password:"StudentPassword123",role:"student"},"POST");
    assert.equal(studentCreated.status,201);
    const student=(await studentCreated.json()).data;
    const teacherToken=jwt.sign({id:teacher.id,role:"teacher"},secret);
    const studentToken=jwt.sign({id:student.id,role:"student"},secret);

    assert.equal((await request(`/api/batches/${createdBatch.id}/assignments`,adminToken,{userId:teacher.id,role:"teacher"},"POST")).status,200);
    assert.equal((await request(`/api/batches/${createdBatch.id}/assignments`,adminToken,{userId:student.id,role:"student"},"POST")).status,200);
    const subjectResponse=await request("/api/subjects",teacherToken,{name:"Mathematics",batchId:createdBatch.id},"POST");
    assert.equal(subjectResponse.status,201);
    const subject=(await subjectResponse.json()).data;

    const lectureResponse=await request("/api/lectures",teacherToken,{title:"Lesson 1",batchId:createdBatch.id,subjectId:subject.id,videoUrl:"https://media.example.test/lesson.mp4"},"POST");
    assert.equal(lectureResponse.status,201);
    const lecture=(await lectureResponse.json()).data;
    assert.equal((await request(`/api/lectures?batchId=${createdBatch.id}`,studentToken)).status,200);
    const progressResponse=await request(`/api/lectures/${lecture.id}/progress`,studentToken,{watchedSeconds:120,completed:true},"POST");
    assert.equal(progressResponse.status,200);

    const otherBatchResponse=await request("/api/batches",adminToken,{name:"Other batch",description:"Isolation check",fee:0,type:"free"},"POST");
    const otherBatch=(await otherBatchResponse.json()).data;
    const otherTeacherResponse=await request("/api/admin/users",adminToken,{name:"Other Teacher",email:`other-teacher-${Date.now()}@example.test`,password:"TeacherPassword123",role:"teacher"},"POST");
    const otherTeacher=(await otherTeacherResponse.json()).data;
    const otherStudentResponse=await request("/api/admin/users",adminToken,{name:"Other Student",email:`other-student-${Date.now()}@example.test`,password:"StudentPassword123",role:"student"},"POST");
    const otherStudent=(await otherStudentResponse.json()).data;
    const otherStudentToken=jwt.sign({id:otherStudent.id,role:"student"},secret);
    assert.equal((await request(`/api/batches/${otherBatch.id}/assignments`,adminToken,{userId:otherTeacher.id,role:"teacher"},"POST")).status,200);
    assert.equal((await request(`/api/batches/${otherBatch.id}/assignments`,adminToken,{userId:otherStudent.id,role:"student"},"POST")).status,200);
    const otherSubjectResponse=await request("/api/subjects",jwt.sign({id:otherTeacher.id,role:"teacher"},secret),{name:"Science",batchId:otherBatch.id},"POST");
    const otherSubject=(await otherSubjectResponse.json()).data;
    const otherLectureResponse=await request("/api/lectures",jwt.sign({id:otherTeacher.id,role:"teacher"},secret),{title:"Other lesson",batchId:otherBatch.id,subjectId:otherSubject.id,videoUrl:"https://media.example.test/other.mp4"},"POST");
    const otherLecture=(await otherLectureResponse.json()).data;
    assert.equal((await request(`/api/lectures/${otherLecture.id}/progress`,otherStudentToken,{watchedSeconds:120,completed:true},"POST")).status,200);
    const teacherDashboard=await request("/api/dashboard",teacherToken);
    assert.equal((await teacherDashboard.json()).stats.completedLessons,1);

    const testResponse=await request("/api/tests",teacherToken,{
      title:"Lesson check",batchId:createdBatch.id,subjectId:subject.id,durationMinutes:15,
      questions:[{prompt:"2 + 2?",options:["3","4"],correctOption:1,points:2}],
    },"POST");
    assert.equal(testResponse.status,201);
    const learningTest=(await testResponse.json()).data;
    const studentTestResponse=await request(`/api/tests/${learningTest.id}`,studentToken);
    const studentTest=(await studentTestResponse.json()).data;
    assert.equal("correctOption" in studentTest.questions[0],false);
    const submission=await request(`/api/tests/${learningTest.id}/submit`,studentToken,{answers:{[studentTest.questions[0].id]:1}},"POST");
    assert.equal((await submission.json()).data.score,2);
    assert.equal((await request(`/api/tests/${learningTest.id}/submissions`,teacherToken)).status,200);

    const noteResponse=await request("/api/notes",teacherToken,{title:"Study sheet",batchId:createdBatch.id,subjectId:subject.id,resourceUrl:"https://files.example.test/notes.pdf"},"POST");
    assert.equal(noteResponse.status,201);
    assert.equal((await request(`/api/notes?batchId=${createdBatch.id}`,studentToken)).status,200);
    const reelResponse=await request("/api/reels",teacherToken,{title:"Quick tip",batchId:createdBatch.id,subjectId:subject.id,sequenceNumber:1,duration:20,videoUrl:"https://media.example.test/reel.mp4"},"POST");
    assert.equal(reelResponse.status,201);
    assert.equal((await request(`/api/reels?batchId=${createdBatch.id}&subjectId=${subject.id}`,studentToken)).status,200);
    const liveResponse=await request("/api/live-classes",teacherToken,{title:"Review class",batchId:createdBatch.id,startsAt:new Date(Date.now()+3600000).toISOString(),meetingUrl:"https://meet.example.test/session"},"POST");
    assert.equal(liveResponse.status,201);
    assert.equal((await request(`/api/live-classes?batchId=${createdBatch.id}`,studentToken)).status,200);
    const originalFetch=globalThis.fetch;
    const previousKeyId=process.env.RAZORPAY_KEY_ID;
    const previousKeySecret=process.env.RAZORPAY_KEY_SECRET;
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
    } finally {
      globalThis.fetch=originalFetch;
      if(previousKeyId===undefined)delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID=previousKeyId;
      if(previousKeySecret===undefined)delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET=previousKeySecret;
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
