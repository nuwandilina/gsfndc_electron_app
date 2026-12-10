import React, { useEffect, useRef } from "react";
import { S, K, key, resolveConfirmation } from "./lib/runtime.js";
import { ROLE, ROLE_LABELS, isManagerAccount } from "./lib/util.js";
import { icon, logoImg } from "./lib/widgets.jsx";
import { NAV_GROUP_OF, dashboardTypes, currentDashboard } from "./lib/data.js";
import { UI } from "./actions.js";
import { Flash } from "./components/Flash.jsx";
import LoginPage from "./pages/Login.jsx";
import { pageDashboard } from "./pages/Dashboard.jsx";
import pageIncidentReport from "./pages/IncidentReport.jsx";
import pageIncidentLog from "./pages/IncidentLog.jsx";
import { pageIncidentCategories } from "./pages/IncidentCategories.jsx";
import { pageEmployees } from "./pages/EditEmployees.jsx";
import { pageAddEmployee } from "./pages/AddEmployee.jsx";
import { pageEmpTypes } from "./pages/EmpTypes.jsx";
import { pageShifts } from "./pages/Shifts.jsx";
import { pageFinance } from "./pages/Finance.jsx";
import { pageSkills } from "./pages/Skills.jsx";
import { pageAttendance } from "./pages/Attendance.jsx";
import { pageAttendanceStatuses } from "./pages/AttendanceStatuses.jsx";
import {
  pagePlanningModelMetrics,
  pageAreas,
  pageLocations,
  pageLocationTypes,
  pagePassword,
  pageTeamLeaderFunctions,
  pageOperatorTargets,
} from "./pages/Employees.jsx";
import { pageEmployeeReport } from "./pages/EmployeeReport.jsx";
import { pagePlanningModel } from "./pages/PlanningModel.jsx";
import NewPlanningModel from "./pages/NewPlanningModel.jsx";
import pageProductivityUpload from "./pages/ProductivityUpload.jsx";
import pageGrActivityUpload from "./pages/GrActivityUpload.jsx";
import pageOperatorProductivityReport from "./pages/OperatorProductivityReport.jsx";
import pageGrActivityOperatorProductivityReport from "./pages/GrActivityOperatorProductivityReport.jsx";
import pageDailyReport from "./pages/DailyAttendanceReport.jsx";
import pageExtendedReport from "./pages/ExtendedAttendanceReport.jsx";
import pageFteReport from "./pages/FteReport.jsx";

const PAGES = {
  dashboard: pageDashboard,
  report: pageIncidentReport,
  log: pageIncidentLog,
  incidentCategories: pageIncidentCategories,
  employees: pageEmployees,
  addEmployee: pageAddEmployee,
  empTypes: pageEmpTypes,
  shifts: pageShifts,
  finances: pageFinance,
  planningModelMetrics: pagePlanningModelMetrics,
  planningModel: pagePlanningModel,
  newPlanningModel: NewPlanningModel,
  skills: pageSkills,
  areas: pageAreas,
  locationTypes: pageLocationTypes,
  attendance: pageAttendance,
  attendanceStatuses: pageAttendanceStatuses,
  locations: pageLocations,
  password: pagePassword,
  empReport: pageEmployeeReport,
  dailyReport: pageDailyReport,
  extReport: pageExtendedReport,
  fteReport: pageFteReport,
  tlFunctions: pageTeamLeaderFunctions,
  operatorTargets: pageOperatorTargets,
  productivityUpload: pageProductivityUpload,
  grActivityUpload: pageGrActivityUpload,
  operatorProductivity: pageOperatorProductivityReport,
  grActivityOperatorProductivity: pageGrActivityOperatorProductivityReport,
};

function ConfirmationDialog() {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const confirmation = S.confirmation;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmation && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!confirmation && dialog.open) {
      dialog.close();
    }
  }, [confirmation]);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
      onCancel={event => {
        event.preventDefault();
        resolveConfirmation(false);
      }}
    >
      {confirmation ? (
        <div className="confirm-dialog__content">
          <h2 id="confirm-dialog-title">{confirmation.title}</h2>
          <p id="confirm-dialog-description">{confirmation.description}</p>
          <div className="confirm-dialog__actions">
            <button
              ref={cancelRef}
              type="button"
              className="btn btn-outline-secondary"
              onClick={() => resolveConfirmation(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={"btn " + (confirmation.destructive ? "btn-danger" : "btn-primary")}
              onClick={() => resolveConfirmation(true)}
            >
              {confirmation.confirmLabel}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

/* ---------- shell ---------- */

function Shell() {
  const a = S.account;
  const nav = (page, label, iconName) => (
    <button
      key={page + label}
      className={"nav-item" + (S.page === page ? " active" : "")}
      onClick={() => UI.go(page)}
    >
      {icon(iconName)}
      {label}
    </button>
  );
  const dashboardNav = (type) => (
    <button
      key={"dashboard-" + type.id}
      className={
        "nav-item" +
        (S.page === "dashboard" && currentDashboard() === type.id ? " active" : "")
      }
      onClick={() => UI.dash(type.id)}
    >
      {icon(type.icon)}
      {type.title}
    </button>
  );
  const navParent = (k, label, iconName, items) => {
    const open = !!S.navOpen[k],
      id = "nav_" + k;
    return (
      <React.Fragment key={k}>
        <button
          className={
            "nav-item nav-parent" +
            (NAV_GROUP_OF[S.page] === k || (k === "dashboard" && S.page === "dashboard") ? " parent-active" : "")
          }
          onClick={() => UI.toggleNav(k)}
        >
          {icon(iconName)}
          {label}
          <span className="nav-caret" id={id + "_caret"}>
            {icon(open ? "expandLess" : "expandMore", 20)}
          </span>
        </button>
        <div
          className="nav-sub"
          id={id}
          style={open ? undefined : { display: "none" }}
        >
          {items}
        </div>
      </React.Fragment>
    );
  };
  const groups = [
    navParent("dashboard", "Dashboard", "dashboard", dashboardTypes().map(dashboardNav)),
    navParent("account", "Account", "lock", [
      nav("password", "Change password", "lock"),
    ]),
    navParent("incidents", "Incidents", "warning", [
      nav("report", "Report incident", "add"),
      nav("log", "Incident log", "warning"),
      ...(isManagerAccount(a) ? [nav("incidentCategories", "Incident categories", "warning")] : []),
    ]),
  ];
  if (isManagerAccount(a) || a.role === ROLE.TEAM_LEADER) {
    const employeeItems = [nav("attendance", "Attendance", "check")];
    if (a.role === ROLE.TEAM_LEADER)
      employeeItems.push(nav("employees", "Edit employees", "people"));
    employeeItems.push(
      nav("addEmployee", "Add employees", "add"),
      nav("empTypes", "Core/Agency master", "people"),
      nav("shifts", "Shift master", "home"),
      nav("finances", "Finance master", "people"),
      nav("skills", "Skill/Task master", "people"),
      nav("attendanceStatuses", "Attendance statuses", "check"),
    );
    if (a.role === ROLE.SUPER_ADMIN)
      employeeItems.push(nav("employees", "Edit employees", "people"));
    groups.push(navParent("employees", "Employees", "people", employeeItems));
    const reportItems = [
      nav("empReport", "Employee wise report", "person"),
      nav("dailyReport", "Daily attendance report", "check"),
      nav("extReport", "Extended attendance report", "people"),
      nav("fteReport", "FTE Report", "chart"),
    ];
    if (isManagerAccount(a) || a.role === ROLE.TEAM_LEADER) reportItems.push(nav("operatorProductivity", "Operator Productivity", "chart"), nav("grActivityOperatorProductivity", "Operator Productivity - GR Activity", "chart"));
    groups.push(navParent("reports", "Reports", "chart", reportItems));
    const warehouseItems = [
      nav("areas", "Warehouse areas", "home"),
      nav("locationTypes", "Location Type", "home"),
    ];
    if (isManagerAccount(a)) warehouseItems.push(nav("locations", "Locations", "home"));
    groups.push(navParent("warehouse", "Warehouse maintenance", "home", warehouseItems));
  }
  if (isManagerAccount(a))
    groups.push(
      navParent("functions", "Functions", "people", [
        nav("tlFunctions", "Team Leader Functions", "person"),
        nav("operatorTargets", "Operator Targets", "chart"),
        nav("planningModel", "Planning Model", "chart"),
        nav("newPlanningModel", "New Planning Model", "chart"),
        nav("planningModelMetrics", "Planning Model Metrics", "chart"),
      ]),
      navParent("productivity", "Productivity", "chart", [
        nav("productivityUpload", "Upload Productivity", "add"),
        nav("grActivityUpload", "Upload GR Activity", "add"),
      ]),
    );
  const PageComponent = PAGES[S.page] || pageDashboard;
  return (
    <div className="layout" id="layout">
      <div className="topbar">
        <button className="menu-btn" onClick={() => UI.menu()} title="Menu">
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
          </svg>
        </button>
        <span
          className="t-title"
          style={{ cursor: "pointer" }}
          title="Go to dashboard"
          onClick={() => UI.home()}
        >
          GSF NDC Warehouse Operations
        </span>
      </div>
      <div className="scrim" onClick={() => UI.menu()}></div>
      <div className="sidebar">
        <div
          className="brand"
          style={{ cursor: "pointer" }}
          title="Go to dashboard"
          onClick={() => UI.home()}
        >
          {logoImg("logo")}
          <div className="name">GSF NDC Warehouse Operations</div>
          <div className="sub">MIS Tools</div>
        </div>
        <div className="nav-wrap">{groups}</div>
        <div className="user-box">
          <div className="who">{a.name}</div>
          <div className="role">
            {ROLE_LABELS[a.role] + " \u00b7 " + a.employeeNumber}
          </div>
          <button
            className="btn btn-sm btn-outline-light"
            onClick={() => UI.logout()}
          >
            {icon("logout", 18)}Sign out
          </button>
        </div>
      </div>
      <div className="main" id="main">
        <Flash />
        <div id="content" key={"content:" + K.content}>
          <PageComponent />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    const route = { page: S.page, dash: S.dash, options: {} };
    window.history.replaceState({ gsfWmsRoute: route }, '', window.location.href);
    const handlePopState = event => {
      if (S.account && event.state?.gsfWmsRoute) UI.restoreHistoryRoute(event.state.gsfWmsRoute);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (!S.booted) return null;
  return (
    <React.Fragment key={"app:" + K.app}>
      {S.account ? <Shell /> : <LoginPage />}
      <ConfirmationDialog />
    </React.Fragment>
  );
}

export { key };
