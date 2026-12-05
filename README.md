# Master Point - Online Classes Platform

A monorepo for an online learning platform with a responsive React website, Node.js
API, MongoDB-backed accounts, and an Expo Android/iOS client application.

## Applications

- `apps/web` - Student, parent, teacher, and admin web experience
- `apps/mobile` - Expo mobile app
- `server` - Express + Mongoose REST API

## Quick start

```bash
npm install
cp .env.example .env
npm run dev
```

The web app runs on `http://localhost:5173`; the API runs on `http://localhost:5000`.

## Current feature status

The web app provides role-specific workflows. Admins can create and manage users,
create batches, assign teachers and students, and send notifications. Teachers can
manage learning content, take attendance for assigned batches, track each student's
check-in/check-out sessions and daily time present, and review student marks. Students
can enroll in free batches, access assigned learning content, record progress, take
scored tests, review their own answers and explanations after submission (even after
a test closes), and save test reviews as PDF or Word documents. Students can view
only their own attendance duration and marks. Teachers and admins can schedule,
update, and cancel live classes for their batches; students and linked parents can
view the schedule and open meeting links on web and mobile. Class cards show the
scheduled time, duration, teacher, and whether a session is upcoming, live, or ended.
YouTube live/video URLs play in an embedded player; other meeting providers use their
meeting links. YouTube streams must allow embedding. Linked parent accounts can view
their child's attendance duration and marks.

The API enforces role and batch access, and persists accounts, batches, and learning
records in MongoDB when connected; local development can use the in-memory fallback.
Razorpay checkout signatures, captured payment status, and signed payment webhooks are
verified before paid enrollment. Configure `RAZORPAY_WEBHOOK_SECRET` to enable webhook
reconciliation.
Video/file uploads, email/push delivery, and meeting-provider integrations still
require provider setup and implementation. The Expo app now includes authenticated
mobile login, batch, lecture, reel, test, attendance, profile, and notification workflows.

## Create the first administrator

Set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and
`BOOTSTRAP_ADMIN_PASSWORD` in the repository-root `.env` (use a unique password
with at least 10 characters), then run:

```bash
npm run create-admin -w server
```

The command refuses to create another admin once an admin account exists. Remove
`BOOTSTRAP_ADMIN_PASSWORD` from `.env` after the initial account is created. User
accounts and learning content are not pre-populated. Sign in as the admin and use
the Students & teachers page to create student or teacher accounts. Public
self-registration is disabled.

Admins can also create accounts through `POST /api/admin/users` with an admin
bearer token and `name`, `email`, `password`, and `role` (`student` or `teacher`).
Passwords must contain at least 10 characters. Student creation also requires a
`parent` object containing the parent's `name`, `email`, and `password`; the API
creates a linked parent login and returns its account ID. The created accounts appear
in the directory, where the admin can generate password-reset links.

Teachers and admins take attendance from the Attendance & marks page by selecting a
batch and date, then toggling each student's status between Present and Out. Students
see only their own attendance and test marks; parent accounts see only the linked
student's records.

## External integrations

Configure providers using `.env.example`: MongoDB Atlas, Razorpay, Bunny/Mux,
Cloudinary, Resend, FCM, and meeting providers. Never commit real secrets.

## Production deployment

The API requires MongoDB and strong, separate JWT secrets in production. It exits
instead of serving with temporary in-memory account storage when the database is
unavailable. The Render health check uses `/api/health/ready`.

1. Create a MongoDB Atlas database and allow connections from your API host. Use its
   connection string as `MONGODB_URI`.
2. Deploy the repository's `render.yaml` service to Render. Set `APP_URL` to the
   HTTPS website origin and `CORS_ORIGIN` to the matching HTTPS origin (multiple
   origins may be comma-separated). Render generates the JWT secrets.
3. Create a Vercel project with the root directory set to `apps/web`, build command
   `npm run build`, and output directory `dist`. Set `VITE_API_URL` to the deployed
   API origin, with no trailing slash, then redeploy.
4. Create the initial administrator using the bootstrap steps above. Remove the
   bootstrap password from the deployment environment when finished.
5. Add provider credentials only in the hosting provider's secret environment
   settings. Never commit them or send them in chat.

`npm run build`, `npm test`, and `npm run lint` are the local verification commands.
The Render blueprint currently uses its free instance plan; select a paid instance
if production uptime without cold starts is required. Deployment still requires
your hosting and database accounts, domain, and provider credentials.