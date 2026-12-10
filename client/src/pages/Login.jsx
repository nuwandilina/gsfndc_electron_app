import React, { useEffect } from "react";
import { UI } from "../actions.js";
import { logoImg } from "../lib/widgets.jsx";
import { Flash } from "../components/Flash.jsx";

export default function LoginPage() {
  useEffect(() => {
    const focus = document.getElementById("l_user");
    if (focus) focus.focus();
  }, []);

  const field = (id, label, type, extra) => (
    <div className="form-group">
      <label htmlFor={id}>{label}</label>
      <input
        className="form-control"
        id={id}
        type={type || "text"}
        {...(extra || {})}
      />
    </div>
  );
  const submit = (fn) => (event) => {
    event.preventDefault();
    fn();
  };

  return (
    <div className="auth-wrap">
      <div className="auth-visual">
        <img
          className="auth-visual-image"
          src="/warehouse-login.png"
          alt="Warehouse operations"
        />
      </div>
      <main className="auth-content">
        <div className="auth-card">
          {logoImg("auth-logo")}
          <h1
            style={{
              fontSize: 22,
              fontWeight: 600,
              margin: "10px 0 0",
              color: "#231f20",
              textAlign: "center",
            }}
          >
            GSF NDC Warehouse Operations
          </h1>
          <div className="auth-tabs">
            <span className="auth-tab active" aria-current="page">
              Sign in
            </span>
          </div>

          <Flash />
          <form onSubmit={submit(() => UI.login())}>
            {field("l_user", "Employee number or email", "text", {
              autoComplete: "username",
            })}
            {field("l_pass", "Password", "password", {
              autoComplete: "current-password",
            })}
            <div className="mb-3">
              <label
                style={{
                  textTransform: "none",
                  letterSpacing: 0,
                  fontWeight: 400,
                  marginRight: 18,
                }}
              >
                <input
                  type="checkbox"
                  id="l_show"
                  onClick={(event) => UI.showPassword(event.target.checked)}
                />{" "}
                Show password
              </label>
              <label
                style={{
                  textTransform: "none",
                  letterSpacing: 0,
                  fontWeight: 400,
                }}
              >
                <input type="checkbox" id="l_remember" /> Keep me signed in
              </label>
            </div>
            <button className="btn btn-primary btn-block" type="submit">
              Sign in
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
