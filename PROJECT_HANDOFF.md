# Project Handoff and Development Guide

## 1. What this repository is

This monorepo contains an online classes/LMS platform:

- `apps/web/` - React + Vite student, teacher, and admin website
- `apps/mobile/` - Expo Android/iOS application shell
- `server/` - Node.js, Express, JWT, Zod, and Mongoose API
- `.env.example` - Provider configuration template
- `.github/workflows/ci.yml` - Build CI
- `render.yaml` - Render backend deployment configuration
- `apps/web/vercel.json` - Vercel website configuration

## 2. Basic setup

Requirements:

- Node.js 24+
- npm 11+
- MongoDB Atlas, for persistent production data
- Real provider accounts only for external integrations

Run:

```bash
npm install
cp .env.example .env
npm run dev
```

Open the website at `http://localhost:5173`.
The API is at `http://localhost:5000`.

## 3. Create the first administrator

Set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and
`BOOTSTRAP_ADMIN_PASSWORD` in the repository-root `.env`. Use a unique password
with at least 10 characters, then run `npm run create-admin -w server`. The command
requires MongoDB and refuses to run once any admin account exists. Remove the
bootstrap password from `.env` when the account is created. No demo users or
learning records are seeded.

## 4. Environment variables

Never commit `.env` or real secret values.
The API loads the repository-root `.env` file explicitly, including when started
through the `server` workspace command.

Required for local API operation:

- `PORT`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `CORS_ORIGIN`
- `APP_URL` (base URL inserted into password-reset links)
- `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD`
  (only needed for the one-time initial admin creation command)

In production, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
`CORS_ORIGIN`, and `APP_URL` are mandatory. JWT secrets must be distinct and at
least 32 characters. The API fails startup if production secrets or MongoDB are
missing, and Render checks `/api/health/ready` before routing traffic. User accounts,
password-reset tokens, batches, and learning records persist in MongoDB when
connected; the generic learning-record model includes content, progress, submissions,
payments, and notifications. Local development retains an in-memory fallback.

Optional integrations:

- `MONGODB_URI`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `BUNNY_LIBRARY_ID`
- `BUNNY_API_KEY`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM` (must be a verified sender for your Resend account)
- `FCM_PROJECT_ID`

Admins can generate 30-minute, one-use password reset links from the user directory.
When Resend is configured, the API emails the link to the account address. Without
Resend, the UI displays a copyable link for the administrator to send manually.
Reset tokens are stored hashed in MongoDB with a TTL expiration. The application
does not create sample accounts or return fabricated course data when collections
are empty.

## 5. Architecture

The browser/mobile app sends requests to the Express API. The API owns authentication,
role authorization, enrollment checks, reel sequence rules, payment activation,
progress, and test evaluation. Do not calculate paid access or reel eligibility only
inside a client.

Recommended production flow:

```text
React / Expo
    |
    v
Express API
    |
    +--> MongoDB Atlas
    +--> Razorpay
    +--> Bunny/Mux
    +--> Cloudinary/storage
    +--> Resend/FCM
    +--> Meeting provider
```

## 6. Website module map

The website uses role-specific navigation:

- Overview
- Batches
- Lectures
- Reels
- Tests
- Notes
- Live classes
- Payments
- Notifications
- Profile/settings
- Teacher: student progress
- Admin: users and reports

## 7. API map

Core endpoints:

- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/admin/users` (admin only)
- `POST /api/admin/users` (admin only; creates student or teacher accounts)
- `POST /api/admin/users/:userId/password-reset-link` (admin only)
- `PATCH /api/admin/users/:userId/status` (admin only)
- `GET /api/batches`
- `POST /api/batches` (admin only; persisted in MongoDB when connected)
- `POST /api/batches/:batchId/assignments` (admin only)
- `POST /api/batches/:batchId/enroll` (student enrollment)
- `GET /api/subjects`
- `POST /api/subjects`
- `GET /api/lectures`
- `POST /api/lectures`
- `POST /api/lectures/:lectureId/progress`
- `GET /api/reels`
- `POST /api/reels`
- `POST /api/reels/:reelId/progress`
- `GET /api/notes`
- `POST /api/notes`
- `GET /api/tests`
- `POST /api/tests`
- `GET /api/tests/:testId`
- `POST /api/tests/:testId/submit`
- `GET /api/live-classes`
- `POST /api/live-classes`
- `GET /api/teacher/students` (teacher roster and progress)
- `GET /api/payments`
- `POST /api/payments/order`
- `POST /api/payments/verify`
- `GET /api/notifications`
- `POST /api/notifications` (admin broadcast)
- `POST /api/notifications/:notificationId/read`
- `PUT /api/auth/me`
- `GET /api/dashboard`
- `GET /api/progress`

Public account registration is disabled. The initial administrator is created with
the one-time bootstrap command, then administrators create student and teacher
accounts from the user directory or the protected API route.

## 8. Basic-to-advanced continuation plan

### Stage 1: Persistence hardening

The current API persists the role workflows through a generic MongoDB learning-record
model plus dedicated user and batch models. For larger production deployments,
consider splitting learning records into domain-specific collections and adding
pagination, indexes, migrations, and audit history. Attendance, coupons, and richer
enrollment lifecycle management remain future features.

### Stage 2: Authentication

- Implement refresh-token rotation
- Persist server-managed device sessions
- Add OTP verification
- Add password reset tokens
- Add account activation/deactivation
- Add audit logs
- Enforce one account per active device

### Stage 3: Access control

- Keep server-side role middleware on every mutation
- Verify batch enrollment
- Check batch expiry
- Check maximum student limits
- Return signed URLs/tokens for lectures and reels
- Restrict teachers to assigned batches and subjects

### Stage 4: Media

- Add authenticated provider upload routes
- Store only provider IDs and metadata in MongoDB
- Generate signed playback URLs
- Track watch position and completion server-side
- Add reel sequence numbers and reorder transactions

### Stage 5: Payments

- Create Razorpay orders server-side
- Verify the checkout signature server-side
- Confirm captured status with Razorpay and process verified webhooks
- Activate enrollment only after provider-confirmed payment
- Add refunds, coupons, receipts, and finance reports

### Stage 6: Testing

- Add Vitest or Node test runners
- Test reel next-reel logic
- Test role authorization
- Test paid enrollment authorization
- Test payment verification
- Test test submission and scoring
- Add Playwright browser tests

### Stage 7: Production deployment

1. Set production secrets only in hosting dashboards.
2. Deploy the API to Render.
3. Deploy the web app to Vercel.
4. Configure CORS for the production domain.
5. Add a custom API/web domain.
6. Configure MongoDB network access.
7. Configure payment webhooks and provider callbacks.
8. Enable backup, monitoring, and error tracking.

## 9. Code conventions

- Keep business rules in services, not React components
- Keep route validation near API routes
- Never trust frontend payment or progress values
- Never store media files in MongoDB
- Never commit `.env`
- Use unique batch/subject reel sequence numbers
- Use one progress document per student/reel
- Use pagination for large lists
- Keep all provider credentials server-side
