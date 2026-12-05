# CampusLoop

**A campus-only peer-to-peer marketplace for students**

CampusLoop helps students in the same university community buy, sell, exchange, donate, and request useful items. It supports student accounts, item listings, offers and request responses, transaction workflows, and private messaging.

The project is built with Node.js, Express, EJS, and MySQL.

---

## Table of contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Requirements](#requirements)
- [Get the project](#1-get-the-project)
- [Install dependencies](#2-install-dependencies)
- [Create and configure the database](#3-create-and-configure-the-database)
- [Configure environment variables](#4-configure-environment-variables)
- [Run CampusLoop](#5-run-campusloop)
- [Create your student account](#6-create-your-student-account)
- [Important routes](#important-routes)
- [Project structure](#project-structure)
- [Database migrations](#database-migrations)
- [Marketplace not loading?](#marketplace-not-loading)
- [Common setup problems](#common-setup-problems)
- [Testing](#testing)
- [Email notifications (optional)](#email-notifications-optional)
- [Team](#team)

---

## Features

### Student accounts
- Student registration and login.
- Password hashing and session-based authentication.
- Logout and protected student pages.

### Marketplace
- Browse active student listings.
- Search by item title, description, or category.
- Filter by category, listing type, and condition.
- Sort by newest or price.
- View listing details and seller information.
- Create, edit, and remove your own active listings.
- Upload listing images (JPG, PNG, WEBP; up to 5 MB).

### Listing types
- Sell
- Exchange
- Donate
- Request an item

Exchange listings can optionally include details and a reference image of the item the student would like in return.

### Requests and offers
- Publish an item request with an optional budget.
- Respond using an existing listing or a proposed item.
- Include optional proposed-item images.
- Submit, view, accept, and reject offers.

### Transactions and private chat
- Accepting an offer or request response creates a transaction.
- Transaction participants can view and update their transaction.
- Private conversation is available for accepted transactions.
- Text and image messages are stored and shared with the transaction participants.
- Chat image uploads support JPG, PNG, and WEBP up to 5 MB.
- Chat images are stored outside the public directory and served through an authenticated route.
- The buyer/requester can confirm completion.

### Email notifications (optional)
When SMTP is configured, students receive email notifications for new offers, request responses, and messages from the other transaction participant. Email notifications are optional; the core application works without SMTP.

> **Current scope note:** Physical delivery, rider assignment, live tracking, and the Smart Delivery Recommendation concept are not part of the current working MVP. Students arrange item handover themselves through the transaction chat.

---

## Technology stack

| Area | Technology |
|---|---|
| Runtime | Node.js |
| Backend | Express.js |
| Page templates | EJS |
| Frontend | HTML, CSS, JavaScript |
| Database | MySQL |
| Database driver | mysql2 |
| Authentication | bcrypt, express-session |
| Image uploads | Multer |
| Real-time chat | Socket.IO |
| Email | Nodemailer (SMTP) |
| Configuration | dotenv |

---

## Requirements

Install the following before running the project:

1. **Node.js 18 or later** (an active LTS version is recommended).
2. **npm** (installed with Node.js).
3. **MySQL Server 8 or compatible MySQL installation**.
4. A database client such as **MySQL Workbench**.
5. **Git**.

Check your installations:

```bash
node --version
npm --version
git --version
```

Make sure the MySQL service is running before starting CampusLoop.

---

## 1. Get the project

Clone the repository:

```bash
git clone https://github.com/TalhaIrfan-dev/CampusLoop.git
cd CampusLoop
```

For the current development version, switch to the shared development branch:

```bash
git checkout feature/product-offers
git pull origin feature/product-offers
```

If the branch has not been checked out locally yet, use:

```bash
git fetch origin
git checkout -b feature/product-offers origin/feature/product-offers
```

Do not commit directly to `main` unless the team has agreed to do so.

---

## 2. Install dependencies

From the project root (the folder containing `package.json`), run:

```bash
npm install
```

This installs the project dependencies, including Express, EJS, MySQL, Socket.IO, Multer, Nodemailer, and Nodemon.

If installation fails, check your internet connection and Node/npm versions, then run `npm install` again.

---

## 3. Create and configure the database

### Fresh database (recommended for a new team member)

1. Start MySQL Server.
2. Open MySQL Workbench and connect to your local MySQL instance.
3. Open the file `database/database_schema.sql` from this repository.
4. Execute the **entire SQL script**.
5. Confirm that the database `campusloop_db` and its tables were created.

The schema script creates and selects `campusloop_db`. It includes the current tables and columns required by the application, including the marketplace, offers, requests, transactions, conversations, and messages.

### Existing database

If you already have a CampusLoop database containing data, **do not execute the fresh schema or migrations blindly**. Back up the database first. Then check which migrations have already been applied and execute only the missing ones, in order:

1. `database/migrations/001_offers_requests_transactions.sql`
2. `database/migrations/002_persistent_chat_no_delivery.sql`
3. `database/migrations/003_optional_item_and_chat_images.sql`

Each migration is intended to be run once. Do not rerun an `ALTER TABLE ... ADD COLUMN` migration after its columns have already been added.

### Check the marketplace columns

The current marketplace query reads these columns from the `listings` table:

- `wanted_item_description`
- `wanted_item_image_path`

They are included in the current fresh schema and are added to an older database by Migration 003. If your teammate's database was created before these fields were added, the marketplace can fail with a MySQL error such as `Unknown column 'l.wanted_item_description'`.

To check the columns in MySQL Workbench:

```sql
USE campusloop_db;

SHOW COLUMNS FROM listings LIKE 'wanted_item_description';
SHOW COLUMNS FROM listings LIKE 'wanted_item_image_path';
```

If either column is missing, back up the database and apply Migration 003 **only if it has not already been applied**. Migration 003 also adds image-related fields used by offers, request responses, and chat.

---

## 4. Configure environment variables

In the project root, create a file named `.env`.

Copy the contents of `.env.example` into `.env`, then replace the example values with your own local configuration.

Example for a local MySQL installation:

```env
PORT=3000

DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=campusloop_db
DB_PORT=3306

SESSION_SECRET=replace_with_a_long_random_secret

# Optional SMTP settings. Leave these out if email is not being configured.
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_sender_email@gmail.com
SMTP_PASS=your_16_character_app_password
SMTP_FROM=CampusLoop <your_sender_email@gmail.com>
```

Important:
- Use the MySQL username and password configured on **your own computer**.
- If your MySQL server uses another port, update `DB_PORT`.
- If your MySQL root account has no password, set `DB_PASSWORD=` (leave the value empty).
- Use a long, private value for `SESSION_SECRET`.
- The database name must match the database created by the schema: `campusloop_db`.
- Never commit `.env` or share database passwords, session secrets, or SMTP app passwords.
- SMTP variables are optional. The application can run without them.

---

## 5. Run CampusLoop

Make sure MySQL is running and your `.env` file is configured.

Start the development server:

```bash
npm run dev
```

Or start without Nodemon:

```bash
npm start
```

When the server starts successfully, the terminal should show a message similar to:

```text
CampusLoop server running at http://localhost:3000
```

Open this address in your browser:

**http://localhost:3000**

Keep the terminal open while using the application. Press `Ctrl + C` to stop the server.

---

## 6. Create your student account

There are no shared demo credentials documented for this project.

1. Open `http://localhost:3000/signup`.
2. Register using a name, email, student ID, department, and password.
3. Accept the marketplace terms.
4. After registration, open the login page.
5. Log in using the email and password you registered.

To test student-to-student features such as offers and private chat, create two separate student accounts (for example, use two different browsers or one normal and one private/incognito window).

---

## Important routes

| Page / action | URL | Access |
|---|---|---|
| Home | `/` | Public |
| Login | `/login` | Public |
| Registration | `/signup` | Public |
| Marketplace | `/marketplace` | Public |
| Product details | `/product-detail/:id` | Public |
| Student dashboard | `/dashboard` | Login required |
| My listings | `/my-listings` | Login required |
| Create listing | `/add-listing` | Login required |
| Requests | `/requests` | Login required |
| Incoming offers | `/offers/incoming` | Login required |
| Sent offers | `/offers/sent` | Login required |
| Transactions | `/transactions` | Login required |
| Messages | `/messages` | Login required |
| Logout | `POST /auth/logout` | Login required |

The marketplace page is public, but creating listings, submitting offers, responding to requests, transactions, and private messages require a student login.

---

## Project structure

```text
CampusLoop/
├── database/
│   ├── database_schema.sql
│   └── migrations/
│       ├── 001_offers_requests_transactions.sql
│       ├── 002_persistent_chat_no_delivery.sql
│       └── 003_optional_item_and_chat_images.sql
├── docs/
├── public/
│   ├── assets/
│   │   └── images/
│   ├── css/
│   ├── js/
│   └── uploads/
│       └── listings/
├── scripts/
│   └── validate.js
├── src/
│   ├── config/
│   ├── routes/
│   ├── services/
│   ├── login.js
│   ├── signup.js
│   └── server.js
├── storage/
│   └── chat-images/       # Created automatically; private chat uploads
├── tests/
├── views/
│   ├── pages/
│   └── partials/
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

- `src/server.js`: Express application, public routes, marketplace routes, sessions, Socket.IO setup, and server startup.
- `src/routes/`: Request, offer, transaction, and chat route handlers.
- `src/services/`: Transaction and email service logic.
- `src/config/`: MySQL and upload configuration.
- `views/pages/`: EJS page templates.
- `views/partials/`: Shared EJS components such as navigation and footer.
- `public/`: Public CSS, JavaScript, brand assets, and listing images.
- `storage/chat-images/`: Private chat image storage; created automatically by the application and should not be moved into `public/`.
- `database/`: Fresh-install schema and one-time database migrations.

---

## Database migrations

Migration files are for **existing databases**. A new developer who has just executed `database/database_schema.sql` does not need to run migrations 001–003 again.

| Migration | Purpose |
|---|---|
| 001 | Adds request budget, offers, request responses, transactions, and transaction history |
| 002 | Adds transaction contact details and persistent private conversations/messages; removes the old delivery-method field |
| 003 | Adds optional wanted/offered/proposed item images and image-message fields |

Always back up an existing database before applying a migration. Keep the database schema and application branch in sync.

---

## Marketplace not loading?

If the homepage works but `/marketplace` displays **“Unable to load marketplace listings”**, the server is usually encountering a database query error. Follow these checks.

### 1. Look at the server terminal

Open `http://localhost:3000/marketplace` and read the terminal where `npm run dev` is running. The server logs the detailed error after:

```text
Marketplace error:
```

Share that full error with the project developer if the checks below do not solve it.

### 2. Confirm the database connection settings

Check that the `.env` file has the correct values:

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=campusloop_db
DB_PORT=3306
```

Confirm MySQL is running and that the database exists.

### 3. Confirm the current schema is installed

Run in MySQL Workbench:

```sql
USE campusloop_db;
SHOW TABLES;
SHOW COLUMNS FROM listings;
```

The `listings` table must contain the columns used by the current marketplace query, including `wanted_item_description` and `wanted_item_image_path`. If these are missing from an older database, review the Migration 003 instructions above.

### 4. Restart the application

After correcting the database or `.env` settings, stop the server with `Ctrl + C` and start it again:

```bash
npm run dev
```

### 5. Send the exact error if it still fails

Do not just report “marketplace not working.” Send:
- The complete terminal error beginning with `Marketplace error:`.
- The result of `SHOW COLUMNS FROM listings;`.
- Your Node.js version from `node --version`.

Do not send your real `.env` file or passwords.

---

## Common setup problems

### `npm run dev` is not recognized

Run `npm install` from the project root. Confirm that `package.json` is in the current folder.

### Database connection error

- Confirm MySQL Server is running.
- Verify `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_PORT`.
- Confirm that `campusloop_db` exists.
- Check that the MySQL account has permission to access the database.

### `Unknown database 'campusloop_db'`

Execute `database/database_schema.sql` in MySQL Workbench.

### `Unknown column` or `Table doesn't exist`

The database schema is older than the application branch. Back up the database, check the migration status, and apply only the missing migrations in order.

### Port 3000 is already in use

Stop the other process using port 3000, or set another available port in `.env`, for example:

```env
PORT=3001
```

Then open the matching URL, such as `http://localhost:3001`.

### Listing images do not upload

- Use JPG, PNG, or WEBP.
- Keep each image at or below 5 MB.
- Make sure the application can write to `public/uploads/listings/`.

### Chat images do not appear

Chat image files are private and are not served from the public uploads folder. Use the application route while logged in as one of the transaction participants. Do not manually move chat files into `public/`.

---

## Testing

Run the repository validation script:

```bash
npm test
```

The current `npm test` script runs `node scripts/validate.js`. It performs the project's configured validation checks; it is not a substitute for manually testing the complete application against a working MySQL database.

Recommended manual smoke test:

1. Open the homepage and marketplace while logged out.
2. Register two student accounts and log in.
3. Create a listing with an image using the first account.
4. Find the listing in the marketplace using the second account.
5. Submit an offer.
6. Accept the offer from the listing owner's account and provide the requested contact information.
7. Open the transaction and send text and image messages.
8. Verify that both participants can access the conversation.
9. Test request creation and a request response.
10. Log out and verify that protected pages redirect to login.

---

## Email notifications (optional)

Email notifications use SMTP through Nodemailer. Configure these variables in `.env` if you want to test notifications:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_sender_email@gmail.com
SMTP_PASS=your_16_character_app_password
SMTP_FROM=CampusLoop <your_sender_email@gmail.com>
```

For Gmail, enable 2-Step Verification and create an App Password. Use that App Password as `SMTP_PASS`, not your normal Google password.

If SMTP is not configured, the main application features continue to work, but email notifications are skipped. SMTP errors are logged in the server terminal and do not undo a successfully saved offer, request response, or chat message.

---

## Team

| Member | Responsibility |
|---|---|
| Talha Irfan | Project Development |
| Muhammad Waleed | Project Development |

Academic project: **Web Engineering**, BS Software Engineering, Sukkur IBA University, Fall 2026.

---

**CampusLoop — Your campus. Your community. Share more. Waste less.**
