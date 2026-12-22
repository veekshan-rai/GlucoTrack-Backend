# GlucoTrack Backend – API Documentation

**Base URL (local):** `http://localhost:5000`

All endpoints return JSON. Protected endpoints require a Bearer JWT in the `Authorization` header:

```http
Authorization: Bearer <your_jwt_token>
```

---

## Standard Error Format

```json
{
  "success": false,
  "message": "Readable error message"
}
```

Validation errors (`400`) also include an `errors` array:

```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": [
    { "field": "email", "message": "Please provide a valid email address." }
  ]
}
```

| Status Code | Meaning |
|---|---|
| `200 OK` | Request succeeded |
| `201 Created` | Resource created successfully |
| `400 Bad Request` | Validation error, malformed JSON, invalid ID, or daily 4-reading limit exceeded |
| `401 Unauthorized` | Invalid credentials, missing/invalid/expired JWT |
| `404 Not Found` | Route or reading not found (also returned when a reading belongs to another user) |
| `409 Conflict` | Duplicate email or duplicate time slot for the same date |
| `500 Internal Server Error` | Unexpected server error (internal details hidden) |
| `503 Service Unavailable` | Database temporarily unavailable |

---

## 1. Health Check

### `GET /api/health`
- **Auth:** Public
- **Success (`200`):**
```json
{
  "success": true,
  "message": "GlucoTrack API is running and database is connected.",
  "database": { "connected": true, "serverTime": "2026-12-22T07:11:03.023Z" },
  "timestamp": "2026-12-22T07:11:00.625Z"
}
```
- **Error (`503`):** Returned if PostgreSQL cannot be reached.

---

## 2. Authentication

### `POST /api/auth/register`
- **Auth:** Public
- **Request Body:**
```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "Password123"
}
```
- **Rules:** `name` required (max 100 chars), valid `email`, `password` minimum 8 characters.
- **Success (`201`):**
```json
{
  "success": true,
  "message": "User registered successfully.",
  "data": {
    "user": {
      "id": 1,
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "created_at": "2026-12-22T07:15:00.000Z"
    }
  }
}
```
- **Errors:** `400` validation failure, `409` email already exists.

### `POST /api/auth/login`
- **Auth:** Public
- **Request Body:**
```json
{
  "email": "aarav@example.com",
  "password": "Password123"
}
```
- **Success (`200`):**
```json
{
  "success": true,
  "message": "Login successful.",
  "data": {
    "token": "<jwt_token>",
    "user": {
      "id": 1,
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "created_at": "2026-12-22T07:15:00.000Z"
    }
  }
}
```
- **Errors:** `400` validation failure, `401` `"Invalid email or password."`.

### `GET /api/auth/me`
- **Auth:** Required (`Bearer <token>`)
- **Success (`200`):**
```json
{
  "success": true,
  "message": "Authenticated successfully.",
  "data": {
    "user": { "id": 1 }
  }
}
```
- **Errors:** `401` missing, invalid, or expired token.

---

## 3. Blood Glucose Readings (CRUD)

**Allowed `time_slot` values:**
- `Morning (fasting)`
- `After breakfast`
- `After lunch`
- `After dinner`

**Business & validation rules:**
1. Glucose value is required (`"Please enter a glucose value."`).
2. Glucose value must be a whole number between `40` and `600` mg/dL (`"Value must be between 40 and 600 mg/dl."`).
3. Only one reading per time slot per user per day (`409`).
4. Maximum 4 readings per user per day (`400`, concurrency-safe via PostgreSQL transaction + `FOR UPDATE`).
5. Future dates are not allowed (`"Date cannot be in the future."`).

### `POST /api/readings`
- **Auth:** Required
- **Request Body:**
```json
{
  "reading_date": "2026-12-22",
  "time_slot": "Morning (fasting)",
  "glucose_value": 95
}
```
- **Success (`201`):**
```json
{
  "success": true,
  "message": "Reading added successfully.",
  "data": {
    "reading": {
      "id": 10,
      "user_id": 1,
      "reading_date": "2026-12-22",
      "time_slot": "Morning (fasting)",
      "glucose_value": 95,
      "created_at": "2026-12-22T07:20:00.000Z",
      "updated_at": "2026-12-22T07:20:00.000Z"
    }
  }
}
```
- **Errors:** `400` invalid input / 4-per-day limit, `401` auth error, `409` duplicate slot.

### `GET /api/readings`
- **Auth:** Required
- **Success (`200`):**
```json
{
  "success": true,
  "count": 2,
  "data": {
    "readings": [
      {
        "id": 11,
        "user_id": 1,
        "reading_date": "2026-12-22",
        "time_slot": "After breakfast",
        "glucose_value": 132,
        "created_at": "2026-12-22T08:30:00.000Z",
        "updated_at": "2026-12-22T08:30:00.000Z"
      }
    ]
  }
}
```

### `GET /api/readings/:id`
- **Auth:** Required
- **Success (`200`):** `{ "success": true, "data": { "reading": { ... } } }`
- **Errors:** `400` invalid ID, `401` auth error, `404` reading not found (or owned by another user).

### `PUT /api/readings/:id`
- **Auth:** Required
- **Request Body** *(one or more fields)*:
```json
{
  "glucose_value": 105
}
```
- **Success (`200`):**
```json
{
  "success": true,
  "message": "Reading updated successfully.",
  "data": { "reading": { ... } }
}
```
- **Errors:** `400` validation / daily limit, `401` auth error, `404` not found/not owned, `409` duplicate slot.

### `DELETE /api/readings/:id`
- **Auth:** Required
- **Success (`200`):**
```json
{
  "success": true,
  "message": "Reading deleted successfully."
}
```
- **Errors:** `400` invalid ID, `401` auth error, `404` not found/not owned.

---

## 4. Glucose Reports

All reports are calculated strictly from the authenticated user's readings (`req.user.id`). Any `user_id` query/body parameter is ignored.

### `GET /api/reports/daily?date=YYYY-MM-DD`
- **Auth:** Required
- **Query Params:** `date` (required, `YYYY-MM-DD`, not in future)
- **Success (`200`):**
```json
{
  "success": true,
  "data": {
    "date": "2026-12-22",
    "summary": {
      "highest": 140,
      "lowest": 92,
      "average": 119,
      "total_readings": 3
    },
    "readings": [
      {
        "id": 1,
        "reading_date": "2026-12-22",
        "time_slot": "Morning (fasting)",
        "glucose_value": 92
      }
    ],
    "message": "Daily report generated successfully."
  }
}
```
- **Empty State (`200`):** `summary` has `highest: null, lowest: null, average: null, total_readings: 0`, `readings: []`.

### `GET /api/reports/month-to-date?date=YYYY-MM-DD`
- **Auth:** Required
- **Query Params:** `date` (required, `YYYY-MM-DD`, not in future)
- **Range:** First day of selected month through `date` (inclusive).
- **Success (`200`):**
```json
{
  "success": true,
  "data": {
    "start_date": "2026-12-01",
    "end_date": "2026-12-22",
    "summary": {
      "highest": 185,
      "lowest": 88,
      "average": 126.4,
      "total_readings": 24
    },
    "message": "Month-to-date report generated successfully."
  }
}
```

### `GET /api/reports/previous-month`
- **Auth:** Required
- **Query Params:** `date` (optional reference `YYYY-MM-DD`, defaults to today)
- **Range:** Complete previous calendar month (handles year rollovers and leap years).
- **Success (`200`):**
```json
{
  "success": true,
  "data": {
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "summary": {
      "highest": 192,
      "lowest": 82,
      "average": 121.3,
      "total_readings": 60
    },
    "message": "Previous month report generated successfully."
  }
}
```

---

## Quick `curl` Example

```bash
# Login and copy the token from the response
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@glucotrack.local","password":"DemoPass123"}'

# Fetch daily report using the token
curl "http://localhost:5000/api/reports/daily?date=2026-12-22" \
  -H "Authorization: Bearer <your_jwt_token>"
```
