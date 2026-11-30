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

- Role-based JWT authentication and demo accounts
- Student, teacher, and admin dashboards
- Batch and subject management
- Recorded lecture metadata and watch progress
- Vertical educational reel feed with server-calculated next reel
- Enrollment and payment-ready APIs
- MongoDB persistence with an in-memory demo fallback
- Responsive Tailwind-ready React interface
- Expo mobile client shell

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Student | student@masterpoint.com | Student@123 |
| Teacher | teacher@masterpoint.com | Teacher@123 |
| Admin | admin@masterpoint.com | Admin@123 |

Demo accounts work without MongoDB or when the API starts in demo mode.

## External integrations

Configure providers using `.env.example`: MongoDB Atlas, Razorpay, Bunny/Mux,
Cloudinary, Resend, FCM, and meeting providers. Never commit real secrets.