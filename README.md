# Master Point - Online Classes Platform

A modern monorepo for a complete online learning platform: responsive React website,
Node.js API, MongoDB models, and Expo Android/iOS app.

## Applications

- `apps/web` - Student, teacher, and admin web experience
- `apps/mobile` - Expo mobile app
- `server` - Express + Mongoose REST API

## Quick start

```bash
npm install
cp .env.example .env
npm run dev
```

The web app runs on `http://localhost:5173`; the API runs on `http://localhost:5000`.

## Features in this MVP

- Role-based JWT authentication
- Student, teacher, and admin dashboards
- Batch and subject management
- Recorded lecture metadata and watch progress
- Vertical educational reel feed with server-calculated next reel
- Enrollment and payment-ready APIs
- MongoDB-backed accounts and empty states until real course data is added
- Admin-managed student and teacher account creation
- Responsive Tailwind-ready React interface
- Expo mobile client shell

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
Passwords must contain at least 10 characters. The created account appears in the
directory, where the admin can generate a password-reset link for the user.

## External integrations

Configure providers using `.env.example`: MongoDB Atlas, Razorpay, Bunny/Mux,
Cloudinary, Resend, FCM, and meeting providers. Never commit real secrets.