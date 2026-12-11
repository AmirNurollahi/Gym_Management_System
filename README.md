# 🏋️ Gym Management System

A modern, responsive Gym Management System built with **HTML5, CSS3, and Vanilla JavaScript**. This application provides gym owners with an easy-to-use platform to manage members, membership plans, attendance, payments, and business reports through a professional admin dashboard.

## ✨ Features

### 📊 Dashboard
- Overview of total members.
- Active and expired membership statistics.
- Today's attendance count.
- Monthly revenue tracking.
- Recent activity overview.

### 👥 Member Management
- Add, edit, and delete members.
- Search members by name or phone number.
- Filter and sort member records.
- View detailed member profiles.
- Manage membership information.

### 🎫 Membership Management
- Create, edit, and delete membership plans.
- Assign membership plans to members.
- Predefined membership options:
  - Monthly
  - Quarterly
  - Semi-Annual
  - Annual

### 📅 Attendance Management
- Member check-in and check-out.
- Attendance history tracking.
- Today's attendance list.
- Prevent duplicate daily check-ins.
- Automatically save attendance records.

### 💳 Payment Management
- Record member payments.
- View payment history.
- Search payment transactions.
- Support multiple payment methods:
  - Cash
  - Card
  - Bank Transfer
- Track monthly revenue.

### 📈 Reports
- Active members report.
- Expired memberships report.
- Monthly revenue report.
- Attendance reports.

### 🎨 User Interface
- Modern admin dashboard.
- Light and dark themes.
- Responsive design for desktop and mobile devices.
- Sidebar navigation.
- Smooth transitions and hover effects.
- Confirmation dialogs before deleting records.
- User-friendly empty states.

## 🛠️ Technologies Used

- **HTML5** – Application structure.
- **CSS3** – Styling, responsive layouts, and themes.
- **Vanilla JavaScript (ES6+)** – Application logic and functionality.
- **LocalStorage API** – Client-side data persistence.

## 🏗️ Project Architecture

The application follows a structured architecture with separation of concerns:

- **State Management Layer:** Manages application data and state.
- **Storage Layer:** Handles saving and loading data using LocalStorage.
- **UI Rendering Layer:** Responsible for displaying application components.
- **Event Handling Layer:** Manages user interactions and application events.

## 📂 Project Structure

```text
gym-management-system/
│
├── index.html
├── style.css
└── app.js
```

## 🚀 Getting Started

No installation or additional dependencies are required.

1. Clone the repository:

   ```bash
   git clone https://github.com/your-username/gym-management-system.git
   ```

2. Navigate to the project directory:

   ```bash
   cd gym-management-system
   ```

3. Open `index.html` in your web browser.

That's it! The application runs directly in your browser.

## 💾 Data Storage

The application uses the browser's **LocalStorage API** to store data.

- Data is automatically saved.
- Existing data is loaded when reopening the application.
- Data persists after refreshing the browser.

**Note:** Data is stored locally in the browser and is not synchronized between different devices or browsers.

## 🔮 Future Improvements

- Backend integration and database connectivity.
- User authentication and role-based access.
- Cloud-based data synchronization.
- Export reports to PDF or Excel.
- Automated membership expiration notifications.

## 📄 License

This project is available for educational and personal use.

## 📸 Preview

| Dashboard | Membership Management |
|:---:|:---:|
| ![Dashboard](./screenshot/gym_overview.png) | ![Membership Management](./screenshot/membership_overview.png) |

---
