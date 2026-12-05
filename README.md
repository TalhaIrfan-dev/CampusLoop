# CampusLoop ♻️
### University Peer-to-Peer Marketplace with Smart Delivery

CampusLoop is a university-focused peer-to-peer marketplace designed to connect students within a campus community. It provides a platform where students can buy, sell, exchange, donate, and discover useful items from other students.

The project aims to encourage reuse, reduce waste, and make student-to-student transactions more organized and accessible.

One of its distinguishing concepts is a **Smart Delivery Recommendation System**, which aims to recommend suitable delivery methods based on item characteristics and delivery requirements.

---

## 🎯 Project Objectives

- Create a centralized marketplace for university students.
- Facilitate buying, selling, exchanging, and donating items.
- Make it easier for students to discover items they need.
- Introduce a smart, rule-based delivery recommendation mechanism.
- Encourage reuse and circulation of useful products within the campus community.
- Provide a convenient and user-friendly experience.

---

## ✨ Project Features

CampusLoop is being developed incrementally. The following features represent the current implementation and planned functionality.

### Implemented Features

- **Student Authentication:** Student registration, login, password hashing, session management, and logout.
- **Student Dashboard:** Display personalized information for the authenticated student.
- **Campus Marketplace:** Browse dynamically loaded listings from the database.
- **Product Listings:** Create, view, edit, and delete marketplace listings.
- **Search & Filtering:** Search products and filter listings by category, listing type, and condition.
- **Sorting:** Sort marketplace listings by relevant criteria, including price and listing date.
- **Product Details:** View detailed item information and seller details.
- **My Listings:** View and manage listings created by the currently logged-in student.
- **Item Requests:** Publish requests for needed items, browse active requests, and respond using an existing listing or a proposed item.
- **Offers:** Submit purchase, exchange, and donation offers; view sent and incoming offers; accept or reject incoming offers.
- **Transaction Management:** Automatically create transactions from accepted offers or request responses, reserve related listings, select pickup or delivery, update transaction status, and view status history.
- **Dashboard Activity:** Display live listing, offer, completed transaction, and reuse counts with recent transaction activity.
- **Image Uploads:** Upload and store listing images using Multer.
- **Protected Routes:** Restrict access to private pages and enforce listing ownership.

### Planned Features

- **Smart Delivery Recommendation:** Suggest suitable delivery options based on item and delivery requirements.
- **Delivery Management:** Manage delivery assignments and status updates.
- **Enhanced User Dashboard:** Display relevant marketplace and transaction activities.
- **Role-Based Access:** Provide appropriate interfaces and functionality for different user roles.

The planned features will be refined during requirement analysis and subsequent development phases.

---

## 🎨 Design Direction

CampusLoop follows a **Modern Green** visual design direction.

The design focuses on a clean, minimal, friendly, and professional user experience.

| Design Element | Selection |
|---|---|
| Theme | Modern Green |
| Primary Color | Forest Green (`#176B50`) |
| Background | Off White (`#F8F9F6`) |
| Typography | Poppins and Inter |
| Design Style | Clean and Minimal |
| Layout | Responsive and reusable components |

The visual identity reflects sustainability, resource circulation, and the university community.

---

## 🛠️ Technology Stack

CampusLoop uses the following technologies:

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | HTML5 | Page structure |
| Frontend | CSS3 | Styling and responsive layouts |
| Frontend | JavaScript (ES6+) | Client-side functionality |
| Templating | EJS | Dynamic page rendering |
| Backend | Node.js | Server-side runtime |
| Backend | Express.js | Routing and application logic |
| Database | MySQL | Relational data storage |
| Database Tool | MySQL Workbench | Database management |
| Authentication | bcrypt | Password hashing |
| Session Management | express-session | User session handling |
| File Uploads | Multer | Listing image uploads |
| Configuration | dotenv | Environment variable management |

---

## 👥 Team Members

| Member | Role |
|---|---|
| Talha Irfan | Project Development |
| Muhammad Waleed | Project Development |

Both members collaborate throughout the development lifecycle, including planning, implementation, testing, and documentation.

---

## 📂 Project Structure

CampusLoop follows a modular project structure to maintain separation of concerns and make development easier to manage.

```text
CampusLoop/
│
├── README.md
├── LICENSE
├── .gitignore
├── .env.example
├── package.json
├── package-lock.json
│
│
├── src/
│   ├── config/
│   │   └── db.js
│   ├── routes/
│   │   ├── requestRoutes.js
│   │   ├── requestResponseRoutes.js
│   │   ├── offerRoutes.js
│   │   └── transactionRoutes.js
│   ├── server.js
│   ├── signup.js
│   └── login.js
│
├── views/
│   ├── pages/
│   └── partials/
│
├── public/
│   ├── css/
│   ├── js/
│   ├── assets/
│   │   ├── images/
│   │   └── icons/
│   │
│   └── uploads/
│       └── listings/
│
├── database/
│   ├── database_schema.sql
│   └── migrations/
│       └── 001_offers_requests_transactions.sql
│
├── scripts/
│   └── validate.js
│
├── docs/
│
└── tests/
```

**Directory responsibilities:**

- `config/` — Database connection and configuration.
- `src/` — Backend application code, including server configuration and authentication routes.
- `views/` — EJS templates, including application pages and reusable partials.
- `public/` — Static frontend resources, stylesheets, browser-side JavaScript, and uploaded listing images.
- `database/` — Database schemas, SQL scripts, and related resources.
- `docs/` — Project documentation, requirements, diagrams, design decisions, and progress reports.
- `tests/` — Test cases and testing-related resources.

The structure will be expanded incrementally as development progresses.

For more information about directory responsibilities and development conventions, see [`docs/PROJECT_STRUCTURE.md`](docs/PROJECT_STRUCTURE.md).

---

## ⚙️ Installation and Setup

Follow these steps to run CampusLoop locally.

### Prerequisites

Make sure you have installed:

- Node.js
- npm
- MySQL Server
- MySQL Workbench

### 1. Clone the Repository

```bash
git clone https://github.com/TalhaIrfan-dev/CampusLoop.git
```

Navigate to the project directory:

```bash
cd CampusLoop
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root using `.env.example` as a reference.

Configure your MySQL credentials and session secret.

### 4. Configure the Database

- Start MySQL Server.
- Open MySQL Workbench.
- Create the CampusLoop database.
- For a fresh database, execute `database/database_schema.sql`.
- For an existing database that already has Migration 002 applied, back up the database and execute `database/migrations/003_optional_item_and_chat_images.sql` once.
- Do not rerun migrations that have already been applied.

### 5. Start the Application

```bash
npm run dev
```

Open the application in your browser:

```text
http://localhost:3000
```

---

## 🚀 Project Development

CampusLoop is being developed through a structured Software Development Life Cycle (SDLC), covering the following phases:

1. Requirement Analysis
2. Project Planning
3. System Design
4. Implementation
5. Testing and Quality Assurance
6. Documentation and Finalization

The project follows an iterative development approach, with activities, decisions, and progress documented throughout its development.

---

## 📊 Project Documentation

Project-related documentation, including requirements, design documents, diagrams, testing records, and weekly progress reports, is maintained in the [`docs/`](docs/) directory.

For information about repository organization, refer to [`docs/PROJECT_STRUCTURE.md`](docs/PROJECT_STRUCTURE.md).

---

## 🎓 Academic Information

This project is being developed as a semester project for the **Web Engineering** course as part of the **BS Software Engineering** program at **Sukkur IBA University**, Fall 2026.

The project provides an opportunity to apply practical Web Engineering concepts through the development of a collaborative, real-world-inspired web application.

---

**CampusLoop — Connecting students, circulating resources, and simplifying campus exchanges.** ♻️

## Email Notifications (SMTP)

CampusLoop sends email notifications to a student's registered email address when:
- Another student submits an offer on one of their listings.
- Another student responds to one of their item requests.
- The other participant sends a text or image in a transaction chat.

Email delivery uses Nodemailer and SMTP. Configure the following values in your local `.env` file (never commit real credentials):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_sender_email@gmail.com
SMTP_PASS=your_16_character_app_password
SMTP_FROM=CampusLoop <your_sender_email@gmail.com>
```

For Gmail, enable 2-Step Verification on the sender Google account and create an **App Password** for CampusLoop. Use that 16-character App Password as `SMTP_PASS`; do not use your normal Google account password. If you use another email provider, replace the SMTP host, port, security setting, username, and password with that provider's SMTP details.

After pulling the changes, run:

```bash
npm install
```

This installs Nodemailer and synchronizes `package-lock.json`. Restart the application after adding SMTP settings. If SMTP is not configured, the marketplace and chat continue working, but email notifications are skipped and a warning is written to the server console. SMTP failures are logged and do not undo a successfully saved offer, request response, or chat message.
