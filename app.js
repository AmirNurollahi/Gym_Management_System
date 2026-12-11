/**
 * IronPulse — Gym Management System
 * --------------------------------------------------------------
 * Single Page Application written in vanilla JavaScript (ES6+).
 *
 * Architecture (all wrapped in one IIFE so nothing leaks to window):
 *   1. Config & constants
 *   2. Utils            – pure helpers (dates, formatting, escaping)
 *   3. StorageService   – localStorage persistence layer
 *   4. Store            – state management layer (CRUD + subscriptions)
 *   5. Domain services  – business rules (plans, members, attendance, payments)
 *   6. Validator        – reusable validation rules
 *   7. UI components    – icons, modal, confirm dialog, toast, form helpers
 *   8. Views            – UI rendering layer, one object per page
 *   9. Router           – hash based navigation
 *  10. Actions / Forms  – event handling layer (delegated events)
 *  11. App bootstrap
 */
(function () {
  "use strict";

  /* ================================================================
   * 1. CONFIG & CONSTANTS
   * ================================================================ */
  const CONFIG = Object.freeze({
    storagePrefix: "gms_",
    locale: "en-US",
    currency: "USD",
    expiringSoonDays: 7,
    maxActivities: 60,
    searchDebounceMs: 120,
  });

  const PAYMENT_METHODS = Object.freeze(["Cash", "Card", "Transfer"]);
  const GENDERS = Object.freeze(["Male", "Female", "Other"]);

  const DEFAULT_PLANS = Object.freeze([
    { name: "Monthly", durationMonths: 1, price: 40 },
    { name: "Quarterly", durationMonths: 3, price: 110 },
    { name: "Semi Annual", durationMonths: 6, price: 200 },
    { name: "Annual", durationMonths: 12, price: 360 },
  ]);

  const STATUS_META = Object.freeze({
    active: { label: "Active", tone: "success" },
    expiring: { label: "Expiring Soon", tone: "warning" },
    expired: { label: "Expired", tone: "danger" },
    upcoming: { label: "Upcoming", tone: "info" },
    none: { label: "No Plan", tone: "neutral" },
  });

  const ACTIVITY_META = Object.freeze({
    member: { icon: "users", tone: "primary" },
    plan: { icon: "card", tone: "info" },
    attendance: { icon: "login", tone: "success" },
    payment: { icon: "dollar", tone: "warning" },
    system: { icon: "database", tone: "neutral" },
  });

  /* ================================================================
   * 2. UTILS
   * ================================================================ */
  const Utils = (() => {
    const pad = (n) => String(n).padStart(2, "0");
    const dateFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const shortDateFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      month: "short",
      day: "numeric",
    });
    const longDateFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const timeFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      hour: "numeric",
      minute: "2-digit",
    });
    const monthFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      month: "long",
      year: "numeric",
    });
    const monthShortFmt = new Intl.DateTimeFormat(CONFIG.locale, {
      month: "short",
    });
    const currencyFmt = new Intl.NumberFormat(CONFIG.locale, {
      style: "currency",
      currency: CONFIG.currency,
    });
    const compactFmt = new Intl.NumberFormat(CONFIG.locale, {
      style: "currency",
      currency: CONFIG.currency,
      notation: "compact",
      maximumFractionDigits: 1,
    });
    const HTML_ESCAPES = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    /** Generates a unique identifier. */
    function uid() {
      if (window.crypto && typeof window.crypto.randomUUID === "function")
        return window.crypto.randomUUID();
      return `id-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
    }

    /** Escapes a value for safe insertion into HTML. */
    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
    }

    /** Converts a Date into a local YYYY-MM-DD string. */
    function toISODate(date) {
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
        date.getDate()
      )}`;
    }

    /** Parses a YYYY-MM-DD string as a local date. */
    function parseISODate(iso) {
      if (!iso) return null;
      const [y, m, d] = iso.split("-").map(Number);
      return new Date(y, m - 1, d);
    }

    function isValidISODate(iso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
      return toISODate(parseISODate(iso)) === iso;
    }

    const todayISO = () => toISODate(new Date());

    function nowTime() {
      const d = new Date();
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function addDays(iso, days) {
      const d = parseISODate(iso);
      d.setDate(d.getDate() + days);
      return toISODate(d);
    }

    /** Adds months, clamping to the last day of the target month (Jan 31 + 1 month = Feb 28/29). */
    function addMonths(iso, months) {
      const d = parseISODate(iso);
      const day = d.getDate();
      const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
      const lastDay = new Date(
        target.getFullYear(),
        target.getMonth() + 1,
        0
      ).getDate();
      target.setDate(Math.min(day, lastDay));
      return toISODate(target);
    }

    /** Whole days from `fromIso` to `toIso` (positive when toIso is later). */
    function diffDays(fromIso, toIso) {
      return Math.round(
        (parseISODate(toIso) - parseISODate(fromIso)) / 86400000
      );
    }

    const monthKey = (iso) => String(iso).slice(0, 7);

    function shiftMonthKey(key, delta) {
      const [y, m] = key.split("-").map(Number);
      const d = new Date(y, m - 1 + delta, 1);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    }

    const formatDate = (iso) => (iso ? dateFmt.format(parseISODate(iso)) : "—");
    const formatShortDate = (iso) =>
      iso ? shortDateFmt.format(parseISODate(iso)) : "—";
    const formatLongDate = (date) => longDateFmt.format(date);

    function formatMonth(key) {
      const [y, m] = key.split("-").map(Number);
      return monthFmt.format(new Date(y, m - 1, 1));
    }

    function formatMonthShort(key) {
      const [y, m] = key.split("-").map(Number);
      return monthShortFmt.format(new Date(y, m - 1, 1));
    }

    function timeToMinutes(time) {
      const [h, m] = String(time).split(":").map(Number);
      return h * 60 + m;
    }

    const minutesToTime = (min) =>
      `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

    function formatTime(time) {
      if (!time) return "—";
      const [h, m] = time.split(":").map(Number);
      return timeFmt.format(new Date(2000, 0, 1, h, m));
    }

    function formatDuration(minutes) {
      if (
        minutes === null ||
        minutes === undefined ||
        Number.isNaN(minutes) ||
        minutes < 0
      )
        return "—";
      const h = Math.floor(minutes / 60);
      const m = Math.round(minutes % 60);
      return h ? `${h}h ${pad(m)}m` : `${m}m`;
    }

    const formatCurrency = (n) => currencyFmt.format(Number(n) || 0);
    const formatCompactCurrency = (n) => compactFmt.format(Number(n) || 0);

    function initials(name) {
      const parts = String(name || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      return (
        parts
          .slice(0, 2)
          .map((p) => p[0])
          .join("") || "?"
      ).toUpperCase();
    }

    function hueFromString(str) {
      let hash = 0;
      for (const ch of String(str)) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
      return hash;
    }

    function relativeTime(timestamp) {
      const seconds = Math.floor((Date.now() - timestamp) / 1000);
      if (seconds < 45) return "just now";
      const minutes = Math.floor(seconds / 60);
      if (minutes < 60) return `${minutes} min ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours} h ago`;
      const days = Math.floor(hours / 24);
      if (days < 7) return `${days} d ago`;
      return formatDate(toISODate(new Date(timestamp)));
    }

    function debounce(fn, wait) {
      let timer;
      return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
      };
    }

    const digitsOnly = (value) => String(value || "").replace(/\D/g, "");
    const randomInt = (min, max) =>
      Math.floor(Math.random() * (max - min + 1)) + min;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const percentChange = (current, previous) =>
      previous ? ((current - previous) / previous) * 100 : null;
    const sumBy = (list, fn) =>
      list.reduce((total, item) => total + (Number(fn(item)) || 0), 0);

    /** Downloads tabular data as a UTF-8 CSV file. */
    function downloadCSV(filename, headers, rows) {
      const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = [headers, ...rows]
        .map((row) => row.map(cell).join(","))
        .join("\r\n");
      const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return {
      uid,
      escapeHtml,
      toISODate,
      parseISODate,
      isValidISODate,
      todayISO,
      nowTime,
      addDays,
      addMonths,
      diffDays,
      monthKey,
      shiftMonthKey,
      formatDate,
      formatShortDate,
      formatLongDate,
      formatMonth,
      formatMonthShort,
      timeToMinutes,
      minutesToTime,
      formatTime,
      formatDuration,
      formatCurrency,
      formatCompactCurrency,
      initials,
      hueFromString,
      relativeTime,
      debounce,
      digitsOnly,
      randomInt,
      pick,
      percentChange,
      sumBy,
      downloadCSV,
    };
  })();

  const esc = Utils.escapeHtml;

  /* ================================================================
   * 3. STORAGE SERVICE (persistence layer)
   * ================================================================ */
  const StorageService = (() => {
    const available = (() => {
      try {
        const key = "__gms_test__";
        localStorage.setItem(key, key);
        localStorage.removeItem(key);
        return true;
      } catch (error) {
        return false;
      }
    })();

    const fullKey = (name) => CONFIG.storagePrefix + name;

    function load(name, fallback) {
      if (!available) return fallback;
      try {
        const raw = localStorage.getItem(fullKey(name));
        return raw === null ? fallback : JSON.parse(raw);
      } catch (error) {
        console.error(`[Storage] Failed to read "${name}"`, error);
        return fallback;
      }
    }

    function save(name, value) {
      if (!available) return false;
      try {
        localStorage.setItem(fullKey(name), JSON.stringify(value));
        return true;
      } catch (error) {
        console.error(`[Storage] Failed to write "${name}"`, error);
        return false;
      }
    }

    function remove(name) {
      if (available) localStorage.removeItem(fullKey(name));
    }

    const ownsKey = (key) =>
      typeof key === "string" && key.startsWith(CONFIG.storagePrefix);

    return { available, load, save, remove, ownsKey };
  })();

  /* ================================================================
   * 4. STORE (state management layer)
   * ================================================================ */
  const Store = (() => {
    const COLLECTIONS = [
      "plans",
      "members",
      "attendance",
      "payments",
      "activities",
    ];
    const state = {
      plans: [],
      members: [],
      attendance: [],
      payments: [],
      activities: [],
      settings: {},
    };
    const listeners = new Set();
    let saveErrorShown = false;

    function persist(collection) {
      const ok = StorageService.save(collection, state[collection]);
      if (!ok && !saveErrorShown) {
        saveErrorShown = true;
        Toast.show(
          "Could not save data. Browser storage may be full or disabled.",
          "error",
          6000
        );
      }
    }

    function notify(collection) {
      listeners.forEach((listener) => listener(collection));
    }

    const createDefaultPlans = () =>
      DEFAULT_PLANS.map((plan) => ({
        id: Utils.uid(),
        ...plan,
        createdAt: Date.now(),
      }));

    /** Loads all collections from storage, seeding default plans on first run. */
    function load() {
      COLLECTIONS.forEach((name) => {
        const value = StorageService.load(name, []);
        state[name] = Array.isArray(value) ? value : [];
      });
      state.settings = StorageService.load("settings", {}) || {};
      if (!StorageService.load("initialized", false)) {
        state.plans = createDefaultPlans();
        persist("plans");
        StorageService.save("initialized", true);
      }
    }

    const getAll = (collection) => state[collection].slice();
    const getById = (collection, id) =>
      state[collection].find((item) => item.id === id) || null;

    function insert(collection, data) {
      const item = { id: Utils.uid(), ...data, createdAt: Date.now() };
      state[collection].push(item);
      persist(collection);
      notify(collection);
      return item;
    }

    function update(collection, id, changes) {
      const index = state[collection].findIndex((item) => item.id === id);
      if (index === -1) return null;
      state[collection][index] = {
        ...state[collection][index],
        ...changes,
        id,
        updatedAt: Date.now(),
      };
      persist(collection);
      notify(collection);
      return state[collection][index];
    }

    function remove(collection, id) {
      const before = state[collection].length;
      state[collection] = state[collection].filter((item) => item.id !== id);
      if (state[collection].length === before) return false;
      persist(collection);
      notify(collection);
      return true;
    }

    function removeWhere(collection, predicate) {
      const before = state[collection].length;
      state[collection] = state[collection].filter((item) => !predicate(item));
      const removed = before - state[collection].length;
      if (removed) {
        persist(collection);
        notify(collection);
      }
      return removed;
    }

    function logActivity(type, message) {
      state.activities.unshift({
        id: Utils.uid(),
        type,
        message,
        timestamp: Date.now(),
      });
      state.activities.length = Math.min(
        state.activities.length,
        CONFIG.maxActivities
      );
      persist("activities");
      notify("activities");
    }

    /** Replaces every collection at once (demo data / reset). */
    function replaceAll(data) {
      COLLECTIONS.forEach((name) => {
        state[name] = Array.isArray(data[name]) ? data[name] : [];
        persist(name);
      });
      notify("all");
    }

    const getSetting = (key, fallback) =>
      key in state.settings ? state.settings[key] : fallback;

    function setSetting(key, value) {
      state.settings[key] = value;
      StorageService.save("settings", state.settings);
    }

    function subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    return {
      load,
      getAll,
      getById,
      insert,
      update,
      remove,
      removeWhere,
      logActivity,
      replaceAll,
      getSetting,
      setSetting,
      subscribe,
      createDefaultPlans,
    };
  })();

  /* ================================================================
   * 5. DOMAIN SERVICES (business rules)
   * ================================================================ */
  const PlanService = {
    all() {
      return Store.getAll("plans").sort(
        (a, b) => a.durationMonths - b.durationMonths || a.price - b.price
      );
    },
    get(id) {
      return id ? Store.getById("plans", id) : null;
    },
    name(id) {
      const plan = this.get(id);
      return plan ? plan.name : "—";
    },
    durationLabel(months) {
      const n = Number(months);
      return `${n} month${n === 1 ? "" : "s"}`;
    },
    /** A membership is valid through the day before the same date N months later. */
    computeEndDate(startIso, plan) {
      if (!startIso || !plan || !Utils.isValidISODate(startIso)) return "";
      return Utils.addDays(
        Utils.addMonths(startIso, Number(plan.durationMonths)),
        -1
      );
    },
    assignedMembers(id) {
      return Store.getAll("members").filter((m) => m.membershipPlanId === id);
    },
    isNameTaken(name, excludeId) {
      const target = name.trim().toLowerCase();
      return Store.getAll("plans").some(
        (p) => p.id !== excludeId && p.name.trim().toLowerCase() === target
      );
    },
    save(data, id) {
      if (id) {
        const plan = Store.update("plans", id, data);
        Store.logActivity("plan", `Plan "${plan.name}" was updated`);
        return plan;
      }
      const plan = Store.insert("plans", data);
      Store.logActivity("plan", `New plan "${plan.name}" created`);
      return plan;
    },
    remove(id) {
      const plan = this.get(id);
      if (!plan) return false;
      Store.remove("plans", id);
      Store.logActivity("plan", `Plan "${plan.name}" was deleted`);
      return true;
    },
  };

  const MemberService = {
    all() {
      return Store.getAll("members");
    },
    get(id) {
      return id ? Store.getById("members", id) : null;
    },
    name(id) {
      const member = this.get(id);
      return member ? member.fullName : "Deleted member";
    },
    /** Returns one of: active | expiring | expired | upcoming | none */
    status(member) {
      if (!member || !member.membershipPlanId || !member.membershipEndDate)
        return "none";
      const today = Utils.todayISO();
      if (member.membershipEndDate < today) return "expired";
      if (member.membershipStartDate && member.membershipStartDate > today)
        return "upcoming";
      return Utils.diffDays(today, member.membershipEndDate) <=
        CONFIG.expiringSoonDays
        ? "expiring"
        : "active";
    },
    isActive(member) {
      const status = this.status(member);
      return status === "active" || status === "expiring";
    },
    daysLeft(member) {
      if (!member.membershipEndDate) return null;
      return Utils.diffDays(Utils.todayISO(), member.membershipEndDate);
    },
    statusCounts() {
      const counts = {
        active: 0,
        expiring: 0,
        expired: 0,
        upcoming: 0,
        none: 0,
      };
      this.all().forEach((m) => {
        counts[this.status(m)] += 1;
      });
      return counts;
    },
    matches(member, query) {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const qDigits = Utils.digitsOnly(q);
      return (
        member.fullName.toLowerCase().includes(q) ||
        (member.email || "").toLowerCase().includes(q) ||
        member.phone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 &&
          Utils.digitsOnly(member.phone).includes(qDigits))
      );
    },
    isPhoneTaken(phone, excludeId) {
      const digits = Utils.digitsOnly(phone);
      return this.all().some(
        (m) => m.id !== excludeId && Utils.digitsOnly(m.phone) === digits
      );
    },
    isEmailTaken(email, excludeId) {
      const target = email.trim().toLowerCase();
      return (
        !!target &&
        this.all().some(
          (m) => m.id !== excludeId && (m.email || "").toLowerCase() === target
        )
      );
    },
    save(data, id) {
      if (id) {
        const member = Store.update("members", id, data);
        Store.logActivity("member", `${member.fullName}'s profile was updated`);
        return member;
      }
      const member = Store.insert("members", data);
      Store.logActivity("member", `New member ${member.fullName} joined`);
      return member;
    },
    /** Assigns or renews a plan. Contiguous renewals of an active membership keep the original start date. */
    assignPlan(memberId, plan, startDate) {
      const member = this.get(memberId);
      const endDate = PlanService.computeEndDate(startDate, plan);
      const isExtension =
        this.isActive(member) &&
        startDate > Utils.todayISO() &&
        startDate <= Utils.addDays(member.membershipEndDate, 1);
      const updated = Store.update("members", memberId, {
        membershipPlanId: plan.id,
        membershipStartDate: isExtension
          ? member.membershipStartDate
          : startDate,
        membershipEndDate: endDate,
      });
      Store.logActivity(
        "plan",
        `${member.fullName} ${isExtension ? "renewed" : "was assigned"} the ${
          plan.name
        } plan (until ${Utils.formatDate(endDate)})`
      );
      return updated;
    },
    /** Deletes a member together with their attendance and payment records. */
    remove(id) {
      const member = this.get(id);
      if (!member) return false;
      Store.removeWhere("attendance", (r) => r.memberId === id);
      Store.removeWhere("payments", (p) => p.memberId === id);
      Store.remove("members", id);
      Store.logActivity("member", `Member ${member.fullName} was removed`);
      return true;
    },
  };

  const AttendanceService = {
    all() {
      return Store.getAll("attendance").sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.checkInTime.localeCompare(a.checkInTime)
      );
    },
    forDate(iso) {
      return this.all().filter((r) => r.date === iso);
    },
    forMember(memberId) {
      return this.all().filter((r) => r.memberId === memberId);
    },
    findForMemberOnDate(memberId, iso) {
      return (
        Store.getAll("attendance").find(
          (r) => r.memberId === memberId && r.date === iso
        ) || null
      );
    },
    durationMinutes(record) {
      if (!record.checkInTime || !record.checkOutTime) return null;
      return (
        Utils.timeToMinutes(record.checkOutTime) -
        Utils.timeToMinutes(record.checkInTime)
      );
    },
    /** Checks a member in. Enforces membership validity and one check-in per day. */
    checkIn(memberId) {
      const member = MemberService.get(memberId);
      if (!member) return { ok: false, error: "Please select a valid member." };
      const status = MemberService.status(member);
      if (status === "none")
        return {
          ok: false,
          error: `${member.fullName} has no membership plan. Assign a plan first.`,
        };
      if (status === "expired") {
        return {
          ok: false,
          error: `${member.fullName}'s membership expired on ${Utils.formatDate(
            member.membershipEndDate
          )}. Renew it before checking in.`,
        };
      }
      if (status === "upcoming") {
        return {
          ok: false,
          error: `${member.fullName}'s membership starts on ${Utils.formatDate(
            member.membershipStartDate
          )}.`,
        };
      }
      const today = Utils.todayISO();
      if (this.findForMemberOnDate(memberId, today)) {
        return {
          ok: false,
          error: `${member.fullName} has already checked in today.`,
        };
      }
      const record = Store.insert("attendance", {
        memberId,
        date: today,
        checkInTime: Utils.nowTime(),
        checkOutTime: "",
      });
      Store.logActivity(
        "attendance",
        `${member.fullName} checked in at ${Utils.formatTime(
          record.checkInTime
        )}`
      );
      return { ok: true, record };
    },
    checkOut(recordId) {
      const record = Store.getById("attendance", recordId);
      if (!record) return { ok: false, error: "Attendance record not found." };
      if (record.checkOutTime)
        return { ok: false, error: "This member has already checked out." };
      const now = Utils.nowTime();
      const checkOutTime =
        record.date === Utils.todayISO() && now >= record.checkInTime
          ? now
          : "23:59";
      Store.update("attendance", recordId, { checkOutTime });
      Store.logActivity(
        "attendance",
        `${MemberService.name(
          record.memberId
        )} checked out at ${Utils.formatTime(checkOutTime)}`
      );
      return { ok: true };
    },
    remove(recordId) {
      return Store.remove("attendance", recordId);
    },
  };

  const PaymentService = {
    all() {
      return Store.getAll("payments").sort(
        (a, b) =>
          b.paymentDate.localeCompare(a.paymentDate) ||
          (b.createdAt || 0) - (a.createdAt || 0)
      );
    },
    forMember(memberId) {
      return this.all().filter((p) => p.memberId === memberId);
    },
    forMonth(key) {
      return this.all().filter((p) => Utils.monthKey(p.paymentDate) === key);
    },
    sum(list) {
      return Utils.sumBy(list, (p) => p.amount);
    },
    byMethod(list) {
      const totals = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0]));
      list.forEach((p) => {
        totals[p.paymentMethod] =
          (totals[p.paymentMethod] || 0) + Number(p.amount);
      });
      return totals;
    },
    /** Revenue for the last `count` months, oldest first. */
    lastMonths(count) {
      const current = Utils.monthKey(Utils.todayISO());
      return Array.from({ length: count }, (_, i) => {
        const key = Utils.shiftMonthKey(current, i - (count - 1));
        return { key, total: this.sum(this.forMonth(key)) };
      });
    },
    monthKeys() {
      return [...new Set(this.all().map((p) => Utils.monthKey(p.paymentDate)))]
        .sort()
        .reverse();
    },
    record(data) {
      const payment = Store.insert("payments", data);
      Store.logActivity(
        "payment",
        `${Utils.formatCurrency(
          payment.amount
        )} received from ${MemberService.name(payment.memberId)} (${
          payment.paymentMethod
        })`
      );
      return payment;
    },
    remove(id) {
      const payment = Store.getById("payments", id);
      if (!payment) return false;
      Store.remove("payments", id);
      Store.logActivity(
        "payment",
        `Payment of ${Utils.formatCurrency(
          payment.amount
        )} from ${MemberService.name(payment.memberId)} was deleted`
      );
      return true;
    },
  };

  /* ================================================================
   * 6. VALIDATOR (reusable rules)
   * Each rule returns an error message, or '' when valid.
   * Optional rules skip empty values; use `required` to enforce presence.
   * ================================================================ */
  const Rules = {
    required: (label) => (value) =>
      String(value ?? "").trim() ? "" : `${label} is required.`,
    minLength: (min, label) => (value) =>
      !value || value.trim().length >= min
        ? ""
        : `${label} must be at least ${min} characters.`,
    maxLength: (max, label) => (value) =>
      !value || value.trim().length <= max
        ? ""
        : `${label} must be at most ${max} characters.`,
    email: () => (value) =>
      !value || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
        ? ""
        : "Enter a valid email address (e.g. name@example.com).",
    phone: () => (value) => {
      if (!value) return "";
      const digits = Utils.digitsOnly(value).length;
      return /^\+?[\d\s\-().]+$/.test(value) && digits >= 7 && digits <= 15
        ? ""
        : "Enter a valid phone number (7–15 digits; may include +, spaces, dashes).";
    },
    integerRange: (min, max, label) => (value) => {
      if (value === "" || value === undefined) return "";
      const n = Number(value);
      return Number.isInteger(n) && n >= min && n <= max
        ? ""
        : `${label} must be a whole number between ${min} and ${max}.`;
    },
    positiveAmount:
      (label, max = 1000000) =>
      (value) => {
        if (value === "" || value === undefined) return "";
        const n = Number(value);
        if (!Number.isFinite(n) || n <= 0)
          return `${label} must be a positive number.`;
        if (n > max)
          return `${label} cannot exceed ${Utils.formatCurrency(max)}.`;
        return /^\d+(\.\d{1,2})?$/.test(String(value))
          ? ""
          : `${label} can have at most 2 decimal places.`;
      },
    date: (label) => (value) =>
      !value || Utils.isValidISODate(value)
        ? ""
        : `${label} is not a valid date.`,
    notFuture: (label) => (value) =>
      !value || value <= Utils.todayISO()
        ? ""
        : `${label} cannot be in the future.`,
    after: (field, label, otherLabel) => (value, values) =>
      !value || !values[field] || value > values[field]
        ? ""
        : `${label} must be after ${otherLabel}.`,
    notBefore: (field, label, otherLabel) => (value, values) =>
      !value || !values[field] || value >= values[field]
        ? ""
        : `${label} cannot be before ${otherLabel}.`,
  };

  const Validator = {
    /** Runs rules per field and returns { field: firstErrorMessage }. */
    run(values, schema) {
      const errors = {};
      Object.entries(schema).forEach(([field, rules]) => {
        for (const rule of rules) {
          const message = rule(values[field], values);
          if (message) {
            errors[field] = message;
            break;
          }
        }
      });
      return errors;
    },
    hasErrors: (errors) => Object.keys(errors).length > 0,
  };

  /* ================================================================
   * 7. UI COMPONENTS
   * ================================================================ */
  const ICON_PATHS = {
    dashboard:
      '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    users:
      '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    userCheck:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="m17 11 2 2 4-4"/>',
    userX:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="m18 8 5 5M23 8l-5 5"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    calendarCheck:
      '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    dollar:
      '<path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    barChart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash:
      '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>',
    menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    login:
      '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    logout:
      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    alert:
      '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    trend: '<path d="m23 6-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
    dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
    download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    printer:
      '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    refresh:
      '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    database:
      '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    inbox:
      '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3Z"/>',
  };

  /** Returns inline SVG markup for an icon. */
  const icon = (name, className = "") =>
    `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${
      ICON_PATHS[name] || ""
    }</svg>`;

  /** Small reusable HTML building blocks. */
  const UI = {
    statCard({ label, value, iconName, tone = "primary", meta = "" }) {
      return `
        <article class="stat-card tone-${tone}">
          <div class="stat-icon">${icon(iconName)}</div>
          <div class="stat-body">
            <span class="stat-label">${esc(label)}</span>
            <strong class="stat-value">${value}</strong>
            ${meta ? `<span class="stat-meta">${meta}</span>` : ""}
          </div>
        </article>`;
    },

    emptyState({ iconName = "inbox", title, message = "", action = "" }) {
      return `
        <div class="empty-state">
          <div class="empty-icon">${icon(iconName)}</div>
          <h3>${esc(title)}</h3>
          ${message ? `<p>${esc(message)}</p>` : ""}
          ${action}
        </div>`;
    },

    badge: (text, tone = "neutral") =>
      `<span class="badge badge-${tone}">${esc(text)}</span>`,

    statusBadge(status) {
      const meta = STATUS_META[status] || STATUS_META.none;
      return UI.badge(meta.label, meta.tone);
    },

    methodBadge(method) {
      const tones = { Cash: "success", Card: "info", Transfer: "primary" };
      return UI.badge(method, tones[method] || "neutral");
    },

    avatar(name, size = "") {
      return `<span class="avatar ${size}" style="--avatar-hue:${Utils.hueFromString(
        name
      )}" aria-hidden="true">${esc(Utils.initials(name))}</span>`;
    },

    memberCell(member, subtitle) {
      if (!member) {
        return `<div class="member-cell">${UI.avatar(
          "?"
        )}<div><span class="text-muted">Deleted member</span></div></div>`;
      }
      const sub =
        subtitle !== undefined ? subtitle : member.email || member.phone;
      return `
        <div class="member-cell">
          ${UI.avatar(member.fullName)}
          <div class="member-cell-text">
            <button type="button" class="link-btn" data-action="view-member" data-id="${esc(
              member.id
            )}">${esc(member.fullName)}</button>
            ${sub ? `<small>${esc(sub)}</small>` : ""}
          </div>
        </div>`;
    },

    button({
      label,
      iconName = "",
      variant = "primary",
      action = "",
      data = {},
      size = "",
      type = "button",
      attrs = "",
    }) {
      const dataAttrs = Object.entries(data)
        .map(([k, v]) => ` data-${k}="${esc(v)}"`)
        .join("");
      return `<button type="${type}" class="btn btn-${variant} ${
        size ? `btn-${size}` : ""
      }"${action ? ` data-action="${action}"` : ""}${dataAttrs} ${attrs}>${
        iconName ? icon(iconName) : ""
      }<span>${esc(label)}</span></button>`;
    },

    iconButton({ action, id, iconName, title, variant = "" }) {
      return `<button type="button" class="icon-btn ${variant}" data-action="${action}" data-id="${esc(
        id
      )}" title="${esc(title)}" aria-label="${esc(title)}">${icon(
        iconName
      )}</button>`;
    },

    card({
      title = "",
      subtitle = "",
      actions = "",
      body = "",
      className = "",
      flush = false,
    }) {
      return `
        <section class="card ${className}">
          ${
            title
              ? `
          <header class="card-header">
            <div><h2 class="card-title">${esc(title)}</h2>${
                  subtitle
                    ? `<p class="card-subtitle">${esc(subtitle)}</p>`
                    : ""
                }</div>
            ${actions ? `<div class="card-actions">${actions}</div>` : ""}
          </header>`
              : ""
          }
          <div class="card-body ${flush ? "flush" : ""}">${body}</div>
        </section>`;
    },

    options(list, selected) {
      return list
        .map(
          (o) =>
            `<option value="${esc(o.value)}"${
              String(o.value) === String(selected) ? " selected" : ""
            }${o.disabled ? " disabled" : ""}>${esc(o.label)}</option>`
        )
        .join("");
    },

    /** Vertical bar chart rendered with CSS. items: [{ label, value, title }] */
    barChart(items, { format = (v) => v, height = 220 } = {}) {
      const max = Math.max(...items.map((i) => i.value), 0);
      const dense = items.length > 14;
      return `
        <div class="bar-chart ${
          dense ? "dense" : ""
        }" style="--chart-height:${height}px" role="img" aria-label="Bar chart">
          ${items
            .map((item) => {
              const pct = max
                ? Math.max((item.value / max) * 100, item.value ? 2 : 0)
                : 0;
              return `
              <div class="bar-col" title="${esc(
                item.title || item.label
              )}: ${esc(format(item.value))}">
                <span class="bar-value">${
                  item.value ? esc(format(item.value)) : ""
                }</span>
                <div class="bar-track"><div class="bar${
                  item.highlight ? " highlight" : ""
                }" style="height:${pct}%"></div></div>
                <span class="bar-label">${esc(item.label)}</span>
              </div>`;
            })
            .join("")}
        </div>`;
    },

    progress(label, value, total, tone = "primary", display = "") {
      const pct = total ? Math.round((value / total) * 100) : 0;
      return `
        <div class="progress-row">
          <div class="progress-head"><span>${esc(label)}</span><strong>${
        display || esc(value)
      } <small class="text-muted">(${pct}%)</small></strong></div>
          <div class="progress"><div class="progress-bar tone-${tone}" style="width:${pct}%"></div></div>
        </div>`;
    },

    memberOptions(
      selectedId,
      { placeholder = "Select a member…", describe = null } = {}
    ) {
      const members = MemberService.all().sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      return UI.options(
        [{ value: "", label: placeholder }].concat(
          members.map((m) => ({
            value: m.id,
            label: `${m.fullName} — ${m.phone}${describe ? describe(m) : ""}`,
          }))
        ),
        selectedId
      );
    },

    planOptions(selectedId, placeholder = "Select a plan…") {
      return UI.options(
        [{ value: "", label: placeholder }].concat(
          PlanService.all().map((p) => ({
            value: p.id,
            label: `${p.name} — ${PlanService.durationLabel(
              p.durationMonths
            )} · ${Utils.formatCurrency(p.price)}`,
          }))
        ),
        selectedId
      );
    },
  };

  /** Form helpers: field markup, reading values, displaying errors. */
  const Form = {
    field({
      name,
      label,
      type = "text",
      value = "",
      required = false,
      placeholder = "",
      options = "",
      full = false,
      hint = "",
      attrs = "",
      hidden = false,
      extraAttrs = "",
    }) {
      const id = `field-${name}`;
      let control;
      if (type === "select") {
        control = `<select id="${id}" name="${name}" class="input" ${attrs}>${options}</select>`;
      } else if (type === "textarea") {
        control = `<textarea id="${id}" name="${name}" class="input" rows="3" placeholder="${esc(
          placeholder
        )}" ${attrs}>${esc(value)}</textarea>`;
      } else {
        control = `<input id="${id}" name="${name}" type="${type}" class="input" value="${esc(
          value
        )}" placeholder="${esc(placeholder)}" ${attrs}>`;
      }
      return `
        <div class="form-group${full ? " full" : ""}" data-field="${name}"${
        hidden ? " hidden" : ""
      } ${extraAttrs}>
          <label for="${id}">${esc(label)}${
        required ? ' <span class="req" aria-hidden="true">*</span>' : ""
      }</label>
          ${control}
          ${hint ? `<small class="hint">${esc(hint)}</small>` : ""}
          <small class="field-error" role="alert"></small>
        </div>`;
    },

    read(form) {
      const values = {};
      new FormData(form).forEach((value, key) => {
        values[key] = typeof value === "string" ? value.trim() : value;
      });
      return values;
    },

    showErrors(form, errors) {
      let firstInvalid = null;
      form.querySelectorAll(".form-group[data-field]").forEach((group) => {
        const message = errors[group.dataset.field] || "";
        group.classList.toggle("invalid", !!message);
        const errorEl = group.querySelector(".field-error");
        if (errorEl) errorEl.textContent = message;
        if (message && !firstInvalid)
          firstInvalid = group.querySelector("input, select, textarea");
      });
      if (firstInvalid) firstInvalid.focus();
      return !firstInvalid;
    },

    clearFieldError(control) {
      const group = control.closest(".form-group.invalid");
      if (!group) return;
      group.classList.remove("invalid");
      const errorEl = group.querySelector(".field-error");
      if (errorEl) errorEl.textContent = "";
    },
  };

  /** Toast notifications. */
  const Toast = (() => {
    const root = document.getElementById("toastRoot");
    const icons = {
      success: "check",
      error: "alert",
      info: "info",
      warning: "alert",
    };

    function show(message, type = "success", duration = 3200) {
      const toast = document.createElement("div");
      toast.className = `toast toast-${type}`;
      toast.setAttribute("role", type === "error" ? "alert" : "status");
      toast.innerHTML = `${icon(icons[type] || "info")}<span>${esc(
        message
      )}</span><button type="button" class="toast-close" aria-label="Dismiss">${icon(
        "x"
      )}</button>`;
      const dismiss = () => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 250);
      };
      toast.querySelector(".toast-close").addEventListener("click", dismiss);
      root.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add("show"));
      setTimeout(dismiss, duration);
    }

    return { show };
  })();

  /** Generic modal dialog. */
  const Modal = (() => {
    const root = document.getElementById("modalRoot");
    let closeTimer = null;
    let lastFocused = null;

    function open({ title, body, footer = "", size = "md", onOpen = null }) {
      clearTimeout(closeTimer);
      if (!root.firstElementChild) lastFocused = document.activeElement;
      root.innerHTML = `
        <div class="overlay" data-modal-overlay>
          <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
            <header class="modal-header">
              <h2 id="modalTitle">${esc(title)}</h2>
              <button type="button" class="icon-btn" data-modal-close aria-label="Close dialog">${icon(
                "x"
              )}</button>
            </header>
            <div class="modal-body">${body}</div>
            ${footer ? `<footer class="modal-footer">${footer}</footer>` : ""}
          </div>
        </div>`;
      document.body.classList.add("no-scroll");
      const overlay = root.firstElementChild;
      requestAnimationFrame(() => overlay.classList.add("show"));
      const modal = overlay.querySelector(".modal");
      const firstControl = modal.querySelector(
        '.modal-body input:not([type="hidden"]):not([disabled]), .modal-body select, .modal-body textarea'
      );
      (firstControl || modal.querySelector("[data-modal-close]")).focus();
      if (onOpen) onOpen(modal);
    }

    function close() {
      const overlay = root.firstElementChild;
      if (!overlay) return;
      overlay.classList.remove("show");
      document.body.classList.remove("no-scroll");
      closeTimer = setTimeout(() => {
        root.innerHTML = "";
      }, 200);
      if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
    }

    const isOpen = () => !!root.querySelector(".overlay.show");

    root.addEventListener("mousedown", (event) => {
      if (event.target.matches("[data-modal-overlay]")) close();
    });
    root.addEventListener("click", (event) => {
      if (event.target.closest("[data-modal-close]")) close();
    });

    return { open, close, isOpen };
  })();

  /** Promise-based confirmation dialog (used before every delete). */
  const Confirm = (() => {
    const root = document.getElementById("dialogRoot");
    let resolver = null;

    function finish(result) {
      if (!resolver) return;
      const resolve = resolver;
      resolver = null;
      const overlay = root.firstElementChild;
      if (overlay) overlay.classList.remove("show");
      setTimeout(() => {
        if (!resolver) root.innerHTML = "";
      }, 200);
      resolve(result);
    }

    /** message may contain trusted HTML; callers must escape user data. */
    function ask({
      title = "Are you sure?",
      message = "",
      confirmText = "Delete",
      variant = "danger",
    }) {
      if (resolver) finish(false);
      return new Promise((resolve) => {
        resolver = resolve;
        root.innerHTML = `
          <div class="overlay overlay-top" data-confirm-overlay>
            <div class="modal modal-sm confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMessage">
              <div class="confirm-icon tone-${variant}">${icon(
          variant === "danger" ? "trash" : "alert"
        )}</div>
              <h2 id="confirmTitle">${esc(title)}</h2>
              <p id="confirmMessage">${message}</p>
              <div class="confirm-actions">
                <button type="button" class="btn btn-outline" data-confirm="no">Cancel</button>
                <button type="button" class="btn btn-${variant}" data-confirm="yes">${esc(
          confirmText
        )}</button>
              </div>
            </div>
          </div>`;
        const overlay = root.firstElementChild;
        requestAnimationFrame(() => overlay.classList.add("show"));
        overlay.querySelector('[data-confirm="no"]').focus();
      });
    }

    root.addEventListener("click", (event) => {
      const button = event.target.closest("[data-confirm]");
      if (button) finish(button.dataset.confirm === "yes");
      else if (event.target.matches("[data-confirm-overlay]")) finish(false);
    });

    return { ask, isOpen: () => !!resolver, cancel: () => finish(false) };
  })();

  /** Light / dark theme handling. */
  const Theme = {
    current() {
      return document.documentElement.getAttribute("data-theme") === "dark"
        ? "dark"
        : "light";
    },
    apply(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      const button = document.getElementById("themeToggle");
      button.innerHTML = icon(theme === "dark" ? "sun" : "moon");
      button.title =
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    },
    toggle() {
      const next = this.current() === "dark" ? "light" : "dark";
      this.apply(next);
      Store.setSetting("theme", next);
    },
    init() {
      this.apply(Store.getSetting("theme", this.current()));
    },
  };

  /* ================================================================
   * 8. VIEWS (UI rendering layer)
   * ================================================================ */

  /** Per-view UI state (filters, sorting, tabs) kept in memory. */
  const createDefaultUIState = () => {
    const today = Utils.todayISO();
    return {
      members: {
        query: "",
        status: "all",
        planId: "all",
        gender: "all",
        sort: "name-asc",
      },
      memberships: { query: "", status: "all" },
      attendance: { query: "", from: "", to: "" },
      payments: { query: "", method: "all", month: "all" },
      reports: {
        tab: "active",
        year: today.slice(0, 4),
        from: Utils.addDays(today, -29),
        to: today,
      },
    };
  };
  const UIState = createDefaultUIState();

  const resetViewState = (view) => {
    UIState[view] = createDefaultUIState()[view];
  };

  const resultsEl = () => document.getElementById("viewResults");

  /* ---------- Shared modals (member profile & forms) ---------- */
  const MemberModals = {
    formHtml(member) {
      const m = member || {};
      const isEdit = !!member;
      const today = Utils.todayISO();
      const plan = PlanService.get(m.membershipPlanId);
      return `
        <form id="modalForm" data-form="member" data-id="${esc(
          m.id || ""
        )}" novalidate>
          <div class="form-grid">
            ${Form.field({
              name: "fullName",
              label: "Full name",
              value: m.fullName || "",
              required: true,
              placeholder: "e.g. Alex Morgan",
              full: true,
              attrs: 'maxlength="80" autocomplete="off"',
            })}
            ${Form.field({
              name: "phone",
              label: "Phone",
              type: "tel",
              value: m.phone || "",
              required: true,
              placeholder: "+1 555 123 4567",
              attrs: 'maxlength="20"',
            })}
            ${Form.field({
              name: "email",
              label: "Email",
              type: "email",
              value: m.email || "",
              placeholder: "name@example.com",
              attrs: 'maxlength="100"',
            })}
            ${Form.field({
              name: "gender",
              label: "Gender",
              type: "select",
              required: true,
              options: UI.options(
                [{ value: "", label: "Select gender…" }].concat(
                  GENDERS.map((g) => ({ value: g, label: g }))
                ),
                m.gender || ""
              ),
            })}
            ${Form.field({
              name: "age",
              label: "Age",
              type: "number",
              value: m.age ?? "",
              required: true,
              placeholder: "18",
              attrs: 'min="12" max="100" step="1"',
            })}
            ${Form.field({
              name: "joinDate",
              label: "Join date",
              type: "date",
              value: m.joinDate || today,
              required: true,
              attrs: `max="${today}"`,
            })}
            ${Form.field({
              name: "membershipPlanId",
              label: "Membership plan",
              type: "select",
              options: UI.planOptions(m.membershipPlanId || "", "No plan"),
            })}
            ${Form.field({
              name: "membershipStartDate",
              label: "Membership start",
              type: "date",
              value: m.membershipStartDate || "",
              required: true,
            })}
            ${Form.field({
              name: "membershipEndDate",
              label: "Membership end",
              type: "date",
              value: m.membershipEndDate || "",
              required: true,
              hint: "Calculated from the plan; you can adjust it.",
            })}
            ${
              isEdit
                ? ""
                : `
            <div class="form-group full" data-field="recordPayment" data-plan-dependent ${
              plan ? "" : "hidden"
            }>
              <label class="checkbox"><input type="checkbox" name="recordPayment" value="yes" checked><span>Record a payment of <strong data-plan-price>${
                plan ? Utils.formatCurrency(plan.price) : ""
              }</strong> for this plan today</span></label>
            </div>
            ${Form.field({
              name: "paymentMethod",
              label: "Payment method",
              type: "select",
              options: UI.options(
                PAYMENT_METHODS.map((p) => ({ value: p, label: p })),
                "Cash"
              ),
              hidden: !plan,
              extraAttrs: "data-plan-dependent",
            })}`
            }
            ${Form.field({
              name: "notes",
              label: "Notes",
              type: "textarea",
              value: m.notes || "",
              placeholder: "Goals, health notes, preferences…",
              full: true,
              attrs: 'maxlength="500"',
            })}
          </div>
        </form>`;
    },

    /** Keeps the plan, start and end date fields in sync inside the member form. */
    wire(modal) {
      const form = modal.querySelector("form");
      const {
        membershipPlanId: planSelect,
        membershipStartDate: start,
        membershipEndDate: end,
        joinDate,
      } = form.elements;
      const priceEl = form.querySelector("[data-plan-price]");

      const sync = (recalculate) => {
        const plan = PlanService.get(planSelect.value);
        start.disabled = !plan;
        end.disabled = !plan;
        if (!plan) {
          start.value = "";
          end.value = "";
        } else {
          if (!start.value)
            start.value =
              joinDate.value && joinDate.value > Utils.todayISO()
                ? joinDate.value
                : Utils.todayISO();
          if (recalculate || !end.value)
            end.value = PlanService.computeEndDate(start.value, plan);
        }
        form.querySelectorAll("[data-plan-dependent]").forEach((el) => {
          el.hidden = !plan;
        });
        if (priceEl && plan)
          priceEl.textContent = Utils.formatCurrency(plan.price);
      };

      planSelect.addEventListener("change", () => sync(true));
      start.addEventListener("change", () => sync(true));
      sync(false);
    },

    openForm(memberId) {
      const member = memberId ? MemberService.get(memberId) : null;
      if (memberId && !member) {
        Toast.show("Member not found.", "error");
        return;
      }
      Modal.open({
        title: member ? "Edit Member" : "Add New Member",
        size: "lg",
        body: MemberModals.formHtml(member),
        footer: `${UI.button({
          label: "Cancel",
          variant: "outline",
          attrs: "data-modal-close",
        })}
                 ${UI.button({
                   label: member ? "Save Changes" : "Add Member",
                   iconName: "check",
                   type: "submit",
                   attrs: 'form="modalForm"',
                 })}`,
        onOpen: (modal) => MemberModals.wire(modal),
      });
    },

    openProfile(memberId) {
      const m = MemberService.get(memberId);
      if (!m) {
        Toast.show("Member not found.", "error");
        return;
      }
      const status = MemberService.status(m);
      const plan = PlanService.get(m.membershipPlanId);
      const visits = AttendanceService.forMember(m.id);
      const payments = PaymentService.forMember(m.id);
      const daysLeft = MemberService.daysLeft(m);
      const durations = visits
        .map((v) => AttendanceService.durationMinutes(v))
        .filter((d) => d !== null);
      const avgDuration = durations.length
        ? Math.round(Utils.sumBy(durations, (d) => d) / durations.length)
        : null;

      let remaining = "—";
      if (status === "active" || status === "expiring")
        remaining = `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
      else if (status === "expired")
        remaining = `Expired ${Math.abs(daysLeft)} day${
          Math.abs(daysLeft) === 1 ? "" : "s"
        } ago`;
      else if (status === "upcoming")
        remaining = `Starts ${Utils.formatDate(m.membershipStartDate)}`;

      const info = [
        ["Phone", esc(m.phone)],
        ["Email", m.email ? esc(m.email) : "—"],
        ["Gender", esc(m.gender)],
        ["Age", esc(m.age)],
        ["Join date", Utils.formatDate(m.joinDate)],
        [
          "Plan",
          plan
            ? `${esc(plan.name)} · ${Utils.formatCurrency(plan.price)}`
            : "No plan",
        ],
        [
          "Membership period",
          m.membershipStartDate
            ? `${Utils.formatDate(m.membershipStartDate)} → ${Utils.formatDate(
                m.membershipEndDate
              )}`
            : "—",
        ],
        ["Remaining", remaining],
      ];

      const recentPayments = payments.slice(0, 5);
      const recentVisits = visits.slice(0, 5);

      Modal.open({
        title: "Member Profile",
        size: "lg",
        body: `
          <div class="profile-head">
            ${UI.avatar(m.fullName, "avatar-lg")}
            <div class="profile-title">
              <h3>${esc(m.fullName)}</h3>
              <div class="profile-sub">${UI.statusBadge(
                status
              )}<span class="text-muted">Member since ${Utils.formatDate(
          m.joinDate
        )}</span></div>
            </div>
          </div>
          <div class="mini-stats">
            <div class="mini-stat"><span>Total visits</span><strong>${
              visits.length
            }</strong></div>
            <div class="mini-stat"><span>Last visit</span><strong>${
              visits[0] ? Utils.formatShortDate(visits[0].date) : "—"
            }</strong></div>
            <div class="mini-stat"><span>Avg. session</span><strong>${Utils.formatDuration(
              avgDuration
            )}</strong></div>
            <div class="mini-stat"><span>Total paid</span><strong>${Utils.formatCurrency(
              PaymentService.sum(payments)
            )}</strong></div>
          </div>
          <dl class="info-grid">
            ${info
              .map(
                ([k, v]) =>
                  `<div class="info-item"><dt>${k}</dt><dd>${v}</dd></div>`
              )
              .join("")}
          </dl>
          ${
            m.notes
              ? `<div class="profile-notes"><h4>Notes</h4><p>${esc(
                  m.notes
                )}</p></div>`
              : ""
          }
          <div class="profile-tables">
            <div>
              <h4>Recent payments</h4>
              ${
                recentPayments.length
                  ? `
                <ul class="compact-list">
                  ${recentPayments
                    .map(
                      (p) =>
                        `<li><span>${Utils.formatDate(p.paymentDate)} · ${esc(
                          p.paymentMethod
                        )}</span><strong>${Utils.formatCurrency(
                          p.amount
                        )}</strong></li>`
                    )
                    .join("")}
                </ul>`
                  : '<p class="text-muted small">No payments recorded.</p>'
              }
            </div>
            <div>
              <h4>Recent attendance</h4>
              ${
                recentVisits.length
                  ? `
                <ul class="compact-list">
                  ${recentVisits
                    .map(
                      (v) =>
                        `<li><span>${Utils.formatDate(
                          v.date
                        )}</span><span class="text-muted">${Utils.formatTime(
                          v.checkInTime
                        )} – ${
                          v.checkOutTime
                            ? Utils.formatTime(v.checkOutTime)
                            : "In gym"
                        }</span></li>`
                    )
                    .join("")}
                </ul>`
                  : '<p class="text-muted small">No visits yet.</p>'
              }
            </div>
          </div>`,
        footer: `
          ${UI.button({
            label: "Record Payment",
            iconName: "dollar",
            variant: "outline",
            action: "add-payment",
            data: { "member-id": m.id },
          })}
          ${UI.button({
            label: status === "none" ? "Assign Plan" : "Renew / Change Plan",
            iconName: "refresh",
            variant: "outline",
            action: "assign-plan",
            data: { "member-id": m.id },
          })}
          ${UI.button({
            label: "Edit Member",
            iconName: "edit",
            action: "edit-member",
            data: { id: m.id },
          })}`,
      });
    },
  };

  const PlanModals = {
    openForm(planId) {
      const plan = planId ? PlanService.get(planId) : null;
      if (planId && !plan) {
        Toast.show("Plan not found.", "error");
        return;
      }
      const p = plan || {};
      Modal.open({
        title: plan ? "Edit Membership Plan" : "Create Membership Plan",
        size: "sm",
        body: `
          <form id="modalForm" data-form="plan" data-id="${esc(
            p.id || ""
          )}" novalidate>
            <div class="form-grid single">
              ${Form.field({
                name: "name",
                label: "Plan name",
                value: p.name || "",
                required: true,
                placeholder: "e.g. Student Monthly",
                attrs: 'maxlength="40"',
              })}
              ${Form.field({
                name: "durationMonths",
                label: "Duration (months)",
                type: "number",
                value: p.durationMonths ?? "",
                required: true,
                placeholder: "1",
                attrs: 'min="1" max="60" step="1"',
              })}
              ${Form.field({
                name: "price",
                label: `Price (${CONFIG.currency})`,
                type: "number",
                value: p.price ?? "",
                required: true,
                placeholder: "0.00",
                attrs: 'min="0.01" step="0.01"',
              })}
            </div>
            ${
              plan && PlanService.assignedMembers(plan.id).length
                ? '<p class="hint">Changes apply to future assignments. Existing membership dates are not modified.</p>'
                : ""
            }
          </form>`,
        footer: `${UI.button({
          label: "Cancel",
          variant: "outline",
          attrs: "data-modal-close",
        })}
                 ${UI.button({
                   label: plan ? "Save Plan" : "Create Plan",
                   iconName: "check",
                   type: "submit",
                   attrs: 'form="modalForm"',
                 })}`,
      });
    },

    /** Default start date: the day after an active membership ends (renewal) or today. */
    defaultStart(member) {
      if (member && MemberService.isActive(member))
        return Utils.addDays(member.membershipEndDate, 1);
      if (member && MemberService.status(member) === "upcoming")
        return member.membershipStartDate;
      return Utils.todayISO();
    },

    openAssign({ memberId = "", planId = "" } = {}) {
      if (!PlanService.all().length) {
        Toast.show("Create a membership plan first.", "warning");
        return;
      }
      if (!MemberService.all().length) {
        Toast.show("Add a member first.", "warning");
        return;
      }
      const member = MemberService.get(memberId);
      const selectedPlan = planId || (member && member.membershipPlanId) || "";
      const start = PlanModals.defaultStart(member);
      Modal.open({
        title: "Assign Membership Plan",
        size: "md",
        body: `
          <form id="modalForm" data-form="assign" novalidate>
            <div class="form-grid">
              ${Form.field({
                name: "memberId",
                label: "Member",
                type: "select",
                required: true,
                full: true,
                options: UI.memberOptions(memberId, {
                  describe: (m) =>
                    ` (${STATUS_META[MemberService.status(m)].label})`,
                }),
              })}
              ${Form.field({
                name: "planId",
                label: "Plan",
                type: "select",
                required: true,
                full: true,
                options: UI.planOptions(selectedPlan),
              })}
              ${Form.field({
                name: "startDate",
                label: "Start date",
                type: "date",
                value: start,
                required: true,
              })}
              ${Form.field({
                name: "endDate",
                label: "End date",
                type: "date",
                value: PlanService.computeEndDate(
                  start,
                  PlanService.get(selectedPlan)
                ),
                attrs: 'readonly tabindex="-1"',
                hint: "Calculated automatically.",
              })}
              <div class="form-group full" data-field="currentInfo"><div class="info-callout" data-current-info></div></div>
              <div class="form-group full" data-field="recordPayment">
                <label class="checkbox"><input type="checkbox" name="recordPayment" value="yes" checked><span>Record payment of <strong data-plan-price>—</strong> now</span></label>
              </div>
              ${Form.field({
                name: "paymentMethod",
                label: "Payment method",
                type: "select",
                options: UI.options(
                  PAYMENT_METHODS.map((p) => ({ value: p, label: p })),
                  "Cash"
                ),
              })}
            </div>
          </form>`,
        footer: `${UI.button({
          label: "Cancel",
          variant: "outline",
          attrs: "data-modal-close",
        })}
                 ${UI.button({
                   label: "Assign Plan",
                   iconName: "check",
                   type: "submit",
                   attrs: 'form="modalForm"',
                 })}`,
        onOpen: (modal) => PlanModals.wireAssign(modal),
      });
    },

    wireAssign(modal) {
      const form = modal.querySelector("form");
      const { memberId, planId, startDate, endDate } = form.elements;
      const priceEl = form.querySelector("[data-plan-price]");
      const infoEl = form.querySelector("[data-current-info]");

      const updateInfo = () => {
        const member = MemberService.get(memberId.value);
        if (!member) {
          infoEl.innerHTML = "Select a member to see their current membership.";
          return;
        }
        const status = MemberService.status(member);
        infoEl.innerHTML =
          status === "none"
            ? `${esc(member.fullName)} currently has <strong>no plan</strong>.`
            : `Current: <strong>${esc(
                PlanService.name(member.membershipPlanId)
              )}</strong>, ${Utils.formatDate(
                member.membershipStartDate
              )} → ${Utils.formatDate(
                member.membershipEndDate
              )} ${UI.statusBadge(status)}`;
      };
      const updateEnd = () => {
        const plan = PlanService.get(planId.value);
        endDate.value = PlanService.computeEndDate(startDate.value, plan);
        priceEl.textContent = plan ? Utils.formatCurrency(plan.price) : "—";
      };

      memberId.addEventListener("change", () => {
        const member = MemberService.get(memberId.value);
        startDate.value = PlanModals.defaultStart(member);
        if (member && member.membershipPlanId && !planId.value)
          planId.value = member.membershipPlanId;
        updateInfo();
        updateEnd();
      });
      planId.addEventListener("change", updateEnd);
      startDate.addEventListener("change", updateEnd);
      updateInfo();
      updateEnd();
    },
  };

  const PaymentModals = {
    openForm(memberId = "") {
      if (!MemberService.all().length) {
        Toast.show("Add a member before recording payments.", "warning");
        return;
      }
      const member = MemberService.get(memberId);
      const plan = member ? PlanService.get(member.membershipPlanId) : null;
      const today = Utils.todayISO();
      Modal.open({
        title: "Record Payment",
        size: "md",
        body: `
          <form id="modalForm" data-form="payment" novalidate>
            <div class="form-grid">
              ${Form.field({
                name: "memberId",
                label: "Member",
                type: "select",
                required: true,
                full: true,
                options: UI.memberOptions(memberId),
              })}
              ${Form.field({
                name: "amount",
                label: `Amount (${CONFIG.currency})`,
                type: "number",
                value: plan ? plan.price : "",
                required: true,
                placeholder: "0.00",
                attrs: 'min="0.01" step="0.01"',
              })}
              ${Form.field({
                name: "paymentDate",
                label: "Payment date",
                type: "date",
                value: today,
                required: true,
                attrs: `max="${today}"`,
              })}
              ${Form.field({
                name: "paymentMethod",
                label: "Payment method",
                type: "select",
                required: true,
                full: true,
                options: UI.options(
                  PAYMENT_METHODS.map((p) => ({ value: p, label: p })),
                  "Cash"
                ),
              })}
              ${Form.field({
                name: "notes",
                label: "Notes",
                type: "textarea",
                value: plan ? `${plan.name} membership` : "",
                placeholder: "e.g. Quarterly renewal, personal training…",
                full: true,
                attrs: 'maxlength="300"',
              })}
            </div>
          </form>`,
        footer: `${UI.button({
          label: "Cancel",
          variant: "outline",
          attrs: "data-modal-close",
        })}
                 ${UI.button({
                   label: "Save Payment",
                   iconName: "check",
                   type: "submit",
                   attrs: 'form="modalForm"',
                 })}`,
        onOpen: (modal) => {
          const form = modal.querySelector("form");
          form.elements.memberId.addEventListener("change", () => {
            const selected = MemberService.get(form.elements.memberId.value);
            const selectedPlan = selected
              ? PlanService.get(selected.membershipPlanId)
              : null;
            if (selectedPlan && !form.elements.amount.value)
              form.elements.amount.value = selectedPlan.price;
            if (selectedPlan && !form.elements.notes.value)
              form.elements.notes.value = `${selectedPlan.name} membership`;
          });
        },
      });
    },
  };

  /* ---------- Dashboard ---------- */
  const DashboardView = {
    title: "Dashboard",
    subtitle: "Your gym at a glance",

    render() {
      const today = Utils.todayISO();
      const members = MemberService.all();
      const counts = MemberService.statusCounts();
      const todayRecords = AttendanceService.forDate(today);
      const inGym = todayRecords.filter((r) => !r.checkOutTime).length;
      const currentMonth = Utils.monthKey(today);
      const revenue = PaymentService.sum(PaymentService.forMonth(currentMonth));
      const previousRevenue = PaymentService.sum(
        PaymentService.forMonth(Utils.shiftMonthKey(currentMonth, -1))
      );
      const change = Utils.percentChange(revenue, previousRevenue);
      const changeHtml =
        change === null
          ? "No revenue last month"
          : `<span class="${change >= 0 ? "trend-up" : "trend-down"}">${
              change >= 0 ? "▲" : "▼"
            } ${Math.abs(change).toFixed(1)}%</span> vs last month`;

      const welcome = members.length
        ? ""
        : `
        <section class="welcome-banner">
          <div>
            <h2>Welcome to IronPulse</h2>
            <p>Add your first member to get started, or load demo data to explore every feature.</p>
          </div>
          <div class="banner-actions">
            ${UI.button({
              label: "Add Member",
              iconName: "plus",
              action: "add-member",
            })}
            ${UI.button({
              label: "Load Demo Data",
              iconName: "database",
              variant: "outline",
              action: "load-demo",
            })}
          </div>
        </section>`;

      return `
        ${welcome}
        <section class="stats-grid">
          ${UI.statCard({
            label: "Total Members",
            value: members.length,
            iconName: "users",
            tone: "primary",
            meta: `${counts.none} without a plan`,
          })}
          ${UI.statCard({
            label: "Active Memberships",
            value: counts.active + counts.expiring,
            iconName: "userCheck",
            tone: "success",
            meta: `${counts.expiring} expiring in ${CONFIG.expiringSoonDays} days`,
          })}
          ${UI.statCard({
            label: "Expired Memberships",
            value: counts.expired,
            iconName: "userX",
            tone: "danger",
            meta: counts.expired ? "Need renewal" : "All up to date",
          })}
          ${UI.statCard({
            label: "Today's Attendance",
            value: todayRecords.length,
            iconName: "calendarCheck",
            tone: "info",
            meta: `${inGym} currently in the gym`,
          })}
          ${UI.statCard({
            label: "Monthly Revenue",
            value: Utils.formatCurrency(revenue),
            iconName: "dollar",
            tone: "warning",
            meta: changeHtml,
          })}
        </section>

        <section class="dashboard-grid">
          ${UI.card({
            title: "Revenue",
            subtitle: "Last 6 months",
            className: "span-2",
            actions: `<a class="btn btn-ghost btn-sm" href="#/reports" data-report-link="revenue">View report</a>`,
            body: UI.barChart(
              PaymentService.lastMonths(6).map((m) => ({
                label: Utils.formatMonthShort(m.key),
                title: Utils.formatMonth(m.key),
                value: m.total,
                highlight: m.key === currentMonth,
              })),
              { format: Utils.formatCompactCurrency, height: 220 }
            ),
          })}
          ${UI.card({
            title: "Recent Activity",
            subtitle: "Latest actions in the system",
            className: "row-span-2",
            body: this.activityList(),
            flush: true,
          })}
          ${UI.card({
            title: "Today's Check-ins",
            subtitle: Utils.formatDate(today),
            actions:
              '<a class="btn btn-ghost btn-sm" href="#/attendance">Open attendance</a>',
            body: this.checkinList(todayRecords),
            flush: true,
          })}
          ${UI.card({
            title: "Expiring Soon",
            subtitle: `Memberships ending within ${CONFIG.expiringSoonDays} days`,
            body: this.expiringList(),
            flush: true,
          })}
        </section>`;
    },

    activityList() {
      const items = Store.getAll("activities").slice(0, 8);
      if (!items.length)
        return UI.emptyState({
          iconName: "activity",
          title: "No activity yet",
          message:
            "Actions like new members, check-ins and payments will appear here.",
        });
      return `<ul class="activity-list">${items
        .map((a) => {
          const meta = ACTIVITY_META[a.type] || ACTIVITY_META.system;
          return `
          <li class="activity-item">
            <span class="activity-icon tone-${meta.tone}">${icon(
            meta.icon
          )}</span>
            <div class="activity-text"><p>${esc(
              a.message
            )}</p><small>${Utils.relativeTime(a.timestamp)}</small></div>
          </li>`;
        })
        .join("")}</ul>`;
    },

    checkinList(records) {
      if (!records.length)
        return UI.emptyState({
          iconName: "calendarCheck",
          title: "No check-ins today",
          message: "Members who check in today will show up here.",
        });
      return `<ul class="list">${records
        .slice(0, 6)
        .map((r) => {
          const member = MemberService.get(r.memberId);
          return `
          <li class="list-item">
            ${UI.memberCell(
              member,
              `In ${Utils.formatTime(r.checkInTime)}${
                r.checkOutTime
                  ? ` · Out ${Utils.formatTime(r.checkOutTime)}`
                  : ""
              }`
            )}
            ${
              r.checkOutTime
                ? UI.badge("Done", "neutral")
                : UI.badge("In gym", "success")
            }
          </li>`;
        })
        .join("")}</ul>${
        records.length > 6
          ? `<p class="list-more">+${records.length - 6} more today</p>`
          : ""
      }`;
    },

    expiringList() {
      const list = MemberService.all()
        .filter((m) => MemberService.status(m) === "expiring")
        .sort((a, b) => a.membershipEndDate.localeCompare(b.membershipEndDate));
      if (!list.length)
        return UI.emptyState({
          iconName: "check",
          title: "Nothing expiring soon",
          message: "No memberships end in the next few days.",
        });
      return `<ul class="list">${list
        .slice(0, 6)
        .map((m) => {
          const days = MemberService.daysLeft(m);
          return `
          <li class="list-item">
            ${UI.memberCell(
              m,
              `Ends ${Utils.formatShortDate(m.membershipEndDate)} · ${
                days === 0
                  ? "today"
                  : `${days} day${days === 1 ? "" : "s"} left`
              }`
            )}
            ${UI.button({
              label: "Renew",
              variant: "outline",
              size: "sm",
              action: "assign-plan",
              data: { "member-id": m.id },
            })}
          </li>`;
        })
        .join("")}</ul>`;
    },
  };

  /* ---------- Members ---------- */
  const MEMBER_SORTS = {
    "name-asc": {
      label: "Name (A–Z)",
      fn: (a, b) => a.fullName.localeCompare(b.fullName),
    },
    "name-desc": {
      label: "Name (Z–A)",
      fn: (a, b) => b.fullName.localeCompare(a.fullName),
    },
    "join-desc": {
      label: "Newest members",
      fn: (a, b) => b.joinDate.localeCompare(a.joinDate),
    },
    "join-asc": {
      label: "Oldest members",
      fn: (a, b) => a.joinDate.localeCompare(b.joinDate),
    },
    "end-asc": {
      label: "Membership ends (soonest)",
      fn: (a, b) =>
        (a.membershipEndDate || "9999").localeCompare(
          b.membershipEndDate || "9999"
        ),
    },
    "end-desc": {
      label: "Membership ends (latest)",
      fn: (a, b) =>
        (b.membershipEndDate || "").localeCompare(a.membershipEndDate || ""),
    },
    "age-asc": { label: "Age (youngest)", fn: (a, b) => a.age - b.age },
    "age-desc": { label: "Age (oldest)", fn: (a, b) => b.age - a.age },
  };

  const MembersView = {
    title: "Members",
    subtitle: "Manage your gym members",

    render() {
      const s = UIState.members;
      return `
        <section class="toolbar">
          <div class="search-box">${icon(
            "search"
          )}<input type="search" class="input" placeholder="Search by name, phone or email…" data-bind="members.query" value="${esc(
        s.query
      )}" aria-label="Search members"></div>
          <select class="input" data-bind="members.status" aria-label="Filter by status">
            ${UI.options(
              [{ value: "all", label: "All statuses" }].concat(
                Object.entries(STATUS_META).map(([k, v]) => ({
                  value: k,
                  label: v.label,
                }))
              ),
              s.status
            )}
          </select>
          <select class="input" data-bind="members.planId" aria-label="Filter by plan">
            ${UI.options(
              [
                { value: "all", label: "All plans" },
                { value: "none", label: "No plan" },
              ].concat(
                PlanService.all().map((p) => ({ value: p.id, label: p.name }))
              ),
              s.planId
            )}
          </select>
          <select class="input" data-bind="members.gender" aria-label="Filter by gender">
            ${UI.options(
              [{ value: "all", label: "All genders" }].concat(
                GENDERS.map((g) => ({ value: g, label: g }))
              ),
              s.gender
            )}
          </select>
          <select class="input" data-bind="members.sort" aria-label="Sort members">
            ${UI.options(
              Object.entries(MEMBER_SORTS).map(([k, v]) => ({
                value: k,
                label: `Sort: ${v.label}`,
              })),
              s.sort
            )}
          </select>
          ${UI.button({
            label: "Add Member",
            iconName: "plus",
            action: "add-member",
          })}
        </section>
        <div id="viewResults"></div>`;
    },

    afterRender() {
      this.update();
    },

    filtered() {
      const s = UIState.members;
      return MemberService.all()
        .filter((m) => MemberService.matches(m, s.query))
        .filter(
          (m) => s.status === "all" || MemberService.status(m) === s.status
        )
        .filter(
          (m) =>
            s.planId === "all" ||
            (s.planId === "none"
              ? !m.membershipPlanId
              : m.membershipPlanId === s.planId)
        )
        .filter((m) => s.gender === "all" || m.gender === s.gender)
        .sort((MEMBER_SORTS[s.sort] || MEMBER_SORTS["name-asc"]).fn);
    },

    update() {
      const total = MemberService.all().length;
      const list = this.filtered();
      let html;
      if (!total) {
        html = UI.card({
          body: UI.emptyState({
            iconName: "users",
            title: "No members yet",
            message:
              "Add your first member to start tracking memberships, attendance and payments.",
            action: UI.button({
              label: "Add Member",
              iconName: "plus",
              action: "add-member",
            }),
          }),
        });
      } else if (!list.length) {
        html = UI.card({
          body: UI.emptyState({
            iconName: "search",
            title: "No members match your filters",
            message: "Try a different search term or clear the filters.",
            action: UI.button({
              label: "Clear filters",
              variant: "outline",
              action: "clear-filters",
              data: { view: "members" },
            }),
          }),
        });
      } else {
        html = `
          <section class="card">
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>Member</th><th>Phone</th><th>Plan</th><th>Membership period</th><th>Status</th><th>Joined</th><th class="actions-col">Actions</th></tr></thead>
                <tbody>
                  ${list
                    .map(
                      (m) => `
                    <tr>
                      <td>${UI.memberCell(m)}</td>
                      <td class="nowrap">${esc(m.phone)}</td>
                      <td>${esc(PlanService.name(m.membershipPlanId))}</td>
                      <td class="nowrap">${
                        m.membershipStartDate
                          ? `${Utils.formatDate(
                              m.membershipStartDate
                            )} → ${Utils.formatDate(m.membershipEndDate)}`
                          : '<span class="text-muted">—</span>'
                      }</td>
                      <td>${UI.statusBadge(MemberService.status(m))}</td>
                      <td class="nowrap">${Utils.formatDate(m.joinDate)}</td>
                      <td class="actions-col"><div class="row-actions">
                        ${UI.iconButton({
                          action: "view-member",
                          id: m.id,
                          iconName: "eye",
                          title: "View profile",
                        })}
                        ${UI.iconButton({
                          action: "edit-member",
                          id: m.id,
                          iconName: "edit",
                          title: "Edit member",
                        })}
                        ${UI.iconButton({
                          action: "delete-member",
                          id: m.id,
                          iconName: "trash",
                          title: "Delete member",
                          variant: "danger",
                        })}
                      </div></td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
            <footer class="table-footer">Showing <strong>${
              list.length
            }</strong> of ${total} member${total === 1 ? "" : "s"}</footer>
          </section>`;
      }
      resultsEl().innerHTML = html;
    },
  };

  /* ---------- Memberships ---------- */
  const MembershipsView = {
    title: "Memberships",
    subtitle: "Plans, pricing and assignments",

    render() {
      const plans = PlanService.all();
      const s = UIState.memberships;
      const planCards = plans.length
        ? `<section class="plan-grid">${plans
            .map((p) => this.planCard(p))
            .join("")}</section>`
        : UI.card({
            body: UI.emptyState({
              iconName: "card",
              title: "No membership plans",
              message: "Create a plan to start assigning memberships.",
              action: UI.button({
                label: "Create Plan",
                iconName: "plus",
                action: "add-plan",
              }),
            }),
          });

      return `
        <section class="toolbar">
          <div class="toolbar-text"><h2>Membership Plans</h2><p>${
            plans.length
          } plan${plans.length === 1 ? "" : "s"} available</p></div>
          ${UI.button({
            label: "Assign Plan",
            iconName: "userCheck",
            variant: "outline",
            action: "assign-plan",
          })}
          ${UI.button({
            label: "Create Plan",
            iconName: "plus",
            action: "add-plan",
          })}
        </section>
        ${planCards}
        <section class="toolbar section-gap">
          <div class="toolbar-text"><h2>Plan Assignments</h2><p>Assign, renew or change member plans</p></div>
          <div class="search-box">${icon(
            "search"
          )}<input type="search" class="input" placeholder="Search members…" data-bind="memberships.query" value="${esc(
        s.query
      )}" aria-label="Search assignments"></div>
          <select class="input" data-bind="memberships.status" aria-label="Filter by status">
            ${UI.options(
              [{ value: "all", label: "All statuses" }].concat(
                Object.entries(STATUS_META).map(([k, v]) => ({
                  value: k,
                  label: v.label,
                }))
              ),
              s.status
            )}
          </select>
        </section>
        <div id="viewResults"></div>`;
    },

    planCard(plan) {
      const assigned = PlanService.assignedMembers(plan.id);
      const active = assigned.filter((m) => MemberService.isActive(m)).length;
      return `
        <article class="plan-card">
          <div class="plan-card-head">
            <div><h3>${esc(
              plan.name
            )}</h3><span class="text-muted">${PlanService.durationLabel(
        plan.durationMonths
      )}</span></div>
            <div class="row-actions">
              ${UI.iconButton({
                action: "edit-plan",
                id: plan.id,
                iconName: "edit",
                title: `Edit ${plan.name}`,
              })}
              ${UI.iconButton({
                action: "delete-plan",
                id: plan.id,
                iconName: "trash",
                title: `Delete ${plan.name}`,
                variant: "danger",
              })}
            </div>
          </div>
          <div class="plan-price">${Utils.formatCurrency(
            plan.price
          )}<span>/ ${PlanService.durationLabel(
        plan.durationMonths
      )}</span></div>
          <ul class="plan-meta">
            <li>${icon("dollar")}${Utils.formatCurrency(
        plan.price / plan.durationMonths
      )} per month</li>
            <li>${icon("userCheck")}${active} active member${
        active === 1 ? "" : "s"
      }</li>
            <li>${icon("users")}${assigned.length} total assigned</li>
          </ul>
          ${UI.button({
            label: "Assign to member",
            variant: "outline",
            size: "block",
            action: "assign-plan",
            data: { "plan-id": plan.id },
          })}
        </article>`;
    },

    afterRender() {
      this.update();
    },

    update() {
      const s = UIState.memberships;
      const all = MemberService.all();
      const list = all
        .filter((m) => MemberService.matches(m, s.query))
        .filter(
          (m) => s.status === "all" || MemberService.status(m) === s.status
        )
        .sort((a, b) => a.fullName.localeCompare(b.fullName));

      if (!all.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "users",
            title: "No members to assign",
            message: "Add members first, then assign them a plan here.",
            action: UI.button({
              label: "Add Member",
              iconName: "plus",
              action: "add-member",
            }),
          }),
        });
        return;
      }
      if (!list.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "search",
            title: "No matching members",
            action: UI.button({
              label: "Clear filters",
              variant: "outline",
              action: "clear-filters",
              data: { view: "memberships" },
            }),
          }),
        });
        return;
      }
      resultsEl().innerHTML = `
        <section class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Member</th><th>Current plan</th><th>Start</th><th>End</th><th>Remaining</th><th>Status</th><th class="actions-col">Action</th></tr></thead>
              <tbody>
                ${list
                  .map((m) => {
                    const status = MemberService.status(m);
                    const days = MemberService.daysLeft(m);
                    let remaining = "—";
                    if (
                      status === "active" ||
                      status === "expiring" ||
                      status === "upcoming"
                    )
                      remaining = `${days} day${days === 1 ? "" : "s"}`;
                    else if (status === "expired")
                      remaining = `<span class="text-danger">${Math.abs(
                        days
                      )} day${Math.abs(days) === 1 ? "" : "s"} ago</span>`;
                    return `
                    <tr>
                      <td>${UI.memberCell(m)}</td>
                      <td>${esc(PlanService.name(m.membershipPlanId))}</td>
                      <td class="nowrap">${Utils.formatDate(
                        m.membershipStartDate
                      )}</td>
                      <td class="nowrap">${Utils.formatDate(
                        m.membershipEndDate
                      )}</td>
                      <td class="nowrap">${remaining}</td>
                      <td>${UI.statusBadge(status)}</td>
                      <td class="actions-col">${UI.button({
                        label: status === "none" ? "Assign" : "Renew",
                        iconName: status === "none" ? "plus" : "refresh",
                        variant:
                          status === "expired" || status === "expiring"
                            ? "primary"
                            : "outline",
                        size: "sm",
                        action: "assign-plan",
                        data: { "member-id": m.id },
                      })}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
          <footer class="table-footer">Showing <strong>${
            list.length
          }</strong> of ${all.length} members</footer>
        </section>`;
    },
  };

  /* ---------- Attendance ---------- */
  const AttendanceView = {
    title: "Attendance",
    subtitle: "Check members in and out",

    render() {
      const today = Utils.todayISO();
      const records = AttendanceService.forDate(today);
      const inGym = records.filter((r) => !r.checkOutTime).length;
      const durations = records
        .map((r) => AttendanceService.durationMinutes(r))
        .filter((d) => d !== null);
      const avg = durations.length
        ? Math.round(Utils.sumBy(durations, (d) => d) / durations.length)
        : null;
      const s = UIState.attendance;

      const describe = (m) => {
        if (AttendanceService.findForMemberOnDate(m.id, today))
          return " · checked in today";
        const status = MemberService.status(m);
        return status === "active" || status === "expiring"
          ? ""
          : ` · ${STATUS_META[status].label.toLowerCase()}`;
      };

      return `
        <section class="attendance-top">
          ${UI.card({
            title: "Check In Member",
            subtitle: "One check-in per member per day",
            body: MemberService.all().length
              ? `
              <form data-form="checkin" class="checkin-form" novalidate>
                <div class="form-group" data-field="memberId">
                  <label for="checkinMember">Member</label>
                  <select id="checkinMember" name="memberId" class="input">${UI.memberOptions(
                    "",
                    { describe }
                  )}</select>
                  <small class="field-error" role="alert"></small>
                </div>
                ${UI.button({
                  label: "Check In",
                  iconName: "login",
                  type: "submit",
                })}
              </form>
              <p class="hint">Only members with an active membership can check in. Attendance is saved automatically.</p>`
              : UI.emptyState({
                  iconName: "users",
                  title: "No members yet",
                  message: "Add members before tracking attendance.",
                  action: UI.button({
                    label: "Add Member",
                    iconName: "plus",
                    action: "add-member",
                  }),
                }),
          })}
          <div class="stats-grid compact">
            ${UI.statCard({
              label: "Check-ins today",
              value: records.length,
              iconName: "calendarCheck",
              tone: "primary",
            })}
            ${UI.statCard({
              label: "In the gym now",
              value: inGym,
              iconName: "activity",
              tone: "success",
            })}
            ${UI.statCard({
              label: "Checked out",
              value: records.length - inGym,
              iconName: "logout",
              tone: "info",
            })}
            ${UI.statCard({
              label: "Avg. session",
              value: Utils.formatDuration(avg),
              iconName: "clock",
              tone: "warning",
            })}
          </div>
        </section>

        ${UI.card({
          title: "Today's Attendance",
          subtitle: Utils.formatLongDate(new Date()),
          body: this.todayTable(records),
          flush: true,
          className: "section-gap",
        })}

        <section class="toolbar section-gap">
          <div class="toolbar-text"><h2>Attendance History</h2><p>All recorded visits</p></div>
          <div class="search-box">${icon(
            "search"
          )}<input type="search" class="input" placeholder="Search member…" data-bind="attendance.query" value="${esc(
        s.query
      )}" aria-label="Search attendance"></div>
          <label class="inline-field"><span>From</span><input type="date" class="input" data-bind="attendance.from" value="${esc(
            s.from
          )}" max="${today}"></label>
          <label class="inline-field"><span>To</span><input type="date" class="input" data-bind="attendance.to" value="${esc(
            s.to
          )}" max="${today}"></label>
        </section>
        <div id="viewResults"></div>`;
    },

    todayTable(records) {
      if (!records.length)
        return UI.emptyState({
          iconName: "calendarCheck",
          title: "No check-ins yet today",
          message: "Use the check-in form above when members arrive.",
        });
      return `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Member</th><th>Check in</th><th>Check out</th><th>Duration</th><th>Status</th><th class="actions-col">Action</th></tr></thead>
            <tbody>
              ${records
                .map(
                  (r) => `
                <tr>
                  <td>${UI.memberCell(MemberService.get(r.memberId))}</td>
                  <td class="nowrap">${Utils.formatTime(r.checkInTime)}</td>
                  <td class="nowrap">${Utils.formatTime(r.checkOutTime)}</td>
                  <td class="nowrap">${Utils.formatDuration(
                    AttendanceService.durationMinutes(r)
                  )}</td>
                  <td>${
                    r.checkOutTime
                      ? UI.badge("Checked out", "neutral")
                      : UI.badge("In gym", "success")
                  }</td>
                  <td class="actions-col">${
                    r.checkOutTime
                      ? '<span class="text-muted">—</span>'
                      : UI.button({
                          label: "Check Out",
                          iconName: "logout",
                          variant: "outline",
                          size: "sm",
                          action: "check-out",
                          data: { id: r.id },
                        })
                  }</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`;
    },

    afterRender() {
      this.update();
    },

    update() {
      const s = UIState.attendance;
      const all = AttendanceService.all();
      const list = all.filter((r) => {
        if (s.from && r.date < s.from) return false;
        if (s.to && r.date > s.to) return false;
        if (!s.query) return true;
        const member = MemberService.get(r.memberId);
        return member ? MemberService.matches(member, s.query) : false;
      });

      if (!all.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "clock",
            title: "No attendance history",
            message: "Every check-in is stored here automatically.",
          }),
        });
        return;
      }
      if (s.from && s.to && s.from > s.to) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "alert",
            title: "Invalid date range",
            message: '"From" date must be on or before the "To" date.',
          }),
        });
        return;
      }
      if (!list.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "search",
            title: "No records match your filters",
            action: UI.button({
              label: "Clear filters",
              variant: "outline",
              action: "clear-filters",
              data: { view: "attendance" },
            }),
          }),
        });
        return;
      }
      resultsEl().innerHTML = `
        <section class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Date</th><th>Member</th><th>Check in</th><th>Check out</th><th>Duration</th><th class="actions-col">Actions</th></tr></thead>
              <tbody>
                ${list
                  .map(
                    (r) => `
                  <tr>
                    <td class="nowrap">${Utils.formatDate(r.date)}</td>
                    <td>${UI.memberCell(MemberService.get(r.memberId))}</td>
                    <td class="nowrap">${Utils.formatTime(r.checkInTime)}</td>
                    <td class="nowrap">${
                      r.checkOutTime
                        ? Utils.formatTime(r.checkOutTime)
                        : r.date === Utils.todayISO()
                        ? UI.badge("In gym", "success")
                        : '<span class="text-muted">Not recorded</span>'
                    }</td>
                    <td class="nowrap">${Utils.formatDuration(
                      AttendanceService.durationMinutes(r)
                    )}</td>
                    <td class="actions-col"><div class="row-actions">${UI.iconButton(
                      {
                        action: "delete-attendance",
                        id: r.id,
                        iconName: "trash",
                        title: "Delete record",
                        variant: "danger",
                      }
                    )}</div></td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
          <footer class="table-footer">Showing <strong>${
            list.length
          }</strong> of ${all.length} records</footer>
        </section>`;
    },
  };

  /* ---------- Payments ---------- */
  const PaymentsView = {
    title: "Payments",
    subtitle: "Record payments and track revenue",

    render() {
      const all = PaymentService.all();
      const s = UIState.payments;
      const currentMonth = Utils.monthKey(Utils.todayISO());
      const thisMonth = PaymentService.sum(
        PaymentService.forMonth(currentMonth)
      );
      const lastMonth = PaymentService.sum(
        PaymentService.forMonth(Utils.shiftMonthKey(currentMonth, -1))
      );
      const total = PaymentService.sum(all);
      const byMethod = PaymentService.byMethod(all);
      const change = Utils.percentChange(thisMonth, lastMonth);
      const methodTones = {
        Cash: "success",
        Card: "info",
        Transfer: "primary",
      };

      return `
        <section class="stats-grid">
          ${UI.statCard({
            label: "Total Revenue",
            value: Utils.formatCurrency(total),
            iconName: "dollar",
            tone: "primary",
            meta: `${all.length} transaction${all.length === 1 ? "" : "s"}`,
          })}
          ${UI.statCard({
            label: "This Month",
            value: Utils.formatCurrency(thisMonth),
            iconName: "trend",
            tone: "success",
            meta:
              change === null
                ? Utils.formatMonth(currentMonth)
                : `<span class="${change >= 0 ? "trend-up" : "trend-down"}">${
                    change >= 0 ? "▲" : "▼"
                  } ${Math.abs(change).toFixed(1)}%</span> vs last month`,
          })}
          ${UI.statCard({
            label: "Last Month",
            value: Utils.formatCurrency(lastMonth),
            iconName: "calendarCheck",
            tone: "info",
            meta: Utils.formatMonth(Utils.shiftMonthKey(currentMonth, -1)),
          })}
          ${UI.statCard({
            label: "Average Payment",
            value: Utils.formatCurrency(all.length ? total / all.length : 0),
            iconName: "barChart",
            tone: "warning",
          })}
        </section>

        <section class="dashboard-grid section-gap">
          ${UI.card({
            title: "Revenue Trend",
            subtitle: "Last 12 months",
            className: "span-2",
            body: UI.barChart(
              PaymentService.lastMonths(12).map((m) => ({
                label: Utils.formatMonthShort(m.key),
                title: Utils.formatMonth(m.key),
                value: m.total,
                highlight: m.key === currentMonth,
              })),
              { format: Utils.formatCompactCurrency, height: 200 }
            ),
          })}
          ${UI.card({
            title: "By Payment Method",
            subtitle: "All time",
            body: total
              ? PAYMENT_METHODS.map((m) =>
                  UI.progress(
                    m,
                    byMethod[m],
                    total,
                    methodTones[m],
                    Utils.formatCurrency(byMethod[m])
                  )
                ).join("")
              : UI.emptyState({ iconName: "dollar", title: "No revenue yet" }),
          })}
        </section>

        <section class="toolbar section-gap">
          <div class="toolbar-text"><h2>Payment History</h2><p>Search and filter transactions</p></div>
          <div class="search-box">${icon(
            "search"
          )}<input type="search" class="input" placeholder="Search member, phone or notes…" data-bind="payments.query" value="${esc(
        s.query
      )}" aria-label="Search payments"></div>
          <select class="input" data-bind="payments.method" aria-label="Filter by method">
            ${UI.options(
              [{ value: "all", label: "All methods" }].concat(
                PAYMENT_METHODS.map((m) => ({ value: m, label: m }))
              ),
              s.method
            )}
          </select>
          <select class="input" data-bind="payments.month" aria-label="Filter by month">
            ${UI.options(
              [{ value: "all", label: "All months" }].concat(
                PaymentService.monthKeys().map((k) => ({
                  value: k,
                  label: Utils.formatMonth(k),
                }))
              ),
              s.month
            )}
          </select>
          ${UI.button({
            label: "Record Payment",
            iconName: "plus",
            action: "add-payment",
          })}
        </section>
        <div id="viewResults"></div>`;
    },

    afterRender() {
      this.update();
    },

    update() {
      const s = UIState.payments;
      const all = PaymentService.all();
      const q = s.query.trim().toLowerCase();
      const list = all.filter((p) => {
        if (s.method !== "all" && p.paymentMethod !== s.method) return false;
        if (s.month !== "all" && Utils.monthKey(p.paymentDate) !== s.month)
          return false;
        if (!q) return true;
        const member = MemberService.get(p.memberId);
        return (
          (member && MemberService.matches(member, q)) ||
          (p.notes || "").toLowerCase().includes(q)
        );
      });

      if (!all.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "dollar",
            title: "No payments recorded",
            message: "Record a payment to start tracking revenue.",
            action: UI.button({
              label: "Record Payment",
              iconName: "plus",
              action: "add-payment",
            }),
          }),
        });
        return;
      }
      if (!list.length) {
        resultsEl().innerHTML = UI.card({
          body: UI.emptyState({
            iconName: "search",
            title: "No payments match your filters",
            action: UI.button({
              label: "Clear filters",
              variant: "outline",
              action: "clear-filters",
              data: { view: "payments" },
            }),
          }),
        });
        return;
      }
      resultsEl().innerHTML = `
        <section class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Date</th><th>Member</th><th class="text-right">Amount</th><th>Method</th><th>Notes</th><th class="actions-col">Actions</th></tr></thead>
              <tbody>
                ${list
                  .map(
                    (p) => `
                  <tr>
                    <td class="nowrap">${Utils.formatDate(p.paymentDate)}</td>
                    <td>${UI.memberCell(MemberService.get(p.memberId))}</td>
                    <td class="text-right amount">${Utils.formatCurrency(
                      p.amount
                    )}</td>
                    <td>${UI.methodBadge(p.paymentMethod)}</td>
                    <td class="notes-cell">${
                      p.notes
                        ? esc(p.notes)
                        : '<span class="text-muted">—</span>'
                    }</td>
                    <td class="actions-col"><div class="row-actions">${UI.iconButton(
                      {
                        action: "delete-payment",
                        id: p.id,
                        iconName: "trash",
                        title: "Delete payment",
                        variant: "danger",
                      }
                    )}</div></td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
          <footer class="table-footer"><span>Showing <strong>${
            list.length
          }</strong> of ${
        all.length
      } payments</span><span>Filtered total: <strong>${Utils.formatCurrency(
        PaymentService.sum(list)
      )}</strong></span></footer>
        </section>`;
    },
  };

  /* ---------- Reports ---------- */
  const ReportsView = {
    title: "Reports",
    subtitle: "Insights on members, revenue and attendance",

    tabs: {
      active: { label: "Active Members", iconName: "userCheck" },
      expired: { label: "Expired Memberships", iconName: "userX" },
      revenue: { label: "Monthly Revenue", iconName: "dollar" },
      attendance: { label: "Attendance", iconName: "calendarCheck" },
    },

    render() {
      const current = UIState.reports.tab;
      return `
        <section class="toolbar">
          <div class="tabs" role="tablist">
            ${Object.entries(this.tabs)
              .map(
                ([key, tab]) => `
              <button type="button" role="tab" class="tab ${
                key === current ? "active" : ""
              }" aria-selected="${
                  key === current
                }" data-action="report-tab" data-tab="${key}">${icon(
                  tab.iconName
                )}<span>${tab.label}</span></button>`
              )
              .join("")}
          </div>
          <div class="toolbar-spacer"></div>
          ${UI.button({
            label: "Export CSV",
            iconName: "download",
            variant: "outline",
            action: "export-report",
          })}
          ${UI.button({
            label: "Print",
            iconName: "printer",
            variant: "outline",
            action: "print-report",
          })}
        </section>
        <div id="viewResults"></div>`;
    },

    afterRender() {
      this.update();
    },

    update() {
      resultsEl().innerHTML = this.build().html;
    },

    build() {
      const builders = {
        active: this.buildActive,
        expired: this.buildExpired,
        revenue: this.buildRevenue,
        attendance: this.buildAttendance,
      };
      return (builders[UIState.reports.tab] || this.buildActive).call(this);
    },

    table(headers, rows, emptyTitle, footer = "") {
      if (!rows.length)
        return UI.emptyState({ iconName: "inbox", title: emptyTitle });
      return `
        <div class="table-wrap">
          <table class="table">
            <thead><tr>${headers
              .map(
                (h) => `<th class="${h.className || ""}">${esc(h.label)}</th>`
              )
              .join("")}</tr></thead>
            <tbody>${rows.join("")}</tbody>
            ${footer}
          </table>
        </div>`;
    },

    buildActive() {
      const list = MemberService.all()
        .filter((m) => MemberService.isActive(m))
        .sort((a, b) => a.membershipEndDate.localeCompare(b.membershipEndDate));
      const expiring = list.filter(
        (m) => MemberService.status(m) === "expiring"
      ).length;
      const avgDays = list.length
        ? Math.round(
            Utils.sumBy(list, (m) => MemberService.daysLeft(m)) / list.length
          )
        : 0;
      const planCounts = PlanService.all().map((p) => ({
        plan: p,
        count: list.filter((m) => m.membershipPlanId === p.id).length,
      }));

      const rows = list.map(
        (m) => `
        <tr>
          <td>${UI.memberCell(m)}</td><td class="nowrap">${esc(
          m.phone
        )}</td><td>${esc(PlanService.name(m.membershipPlanId))}</td>
          <td class="nowrap">${Utils.formatDate(
            m.membershipStartDate
          )}</td><td class="nowrap">${Utils.formatDate(
          m.membershipEndDate
        )}</td>
          <td class="nowrap">${MemberService.daysLeft(
            m
          )} days</td><td>${UI.statusBadge(MemberService.status(m))}</td>
        </tr>`
      );

      return {
        html: `
          <section class="stats-grid compact">
            ${UI.statCard({
              label: "Active members",
              value: list.length,
              iconName: "userCheck",
              tone: "success",
            })}
            ${UI.statCard({
              label: `Expiring ≤ ${CONFIG.expiringSoonDays} days`,
              value: expiring,
              iconName: "alert",
              tone: "warning",
            })}
            ${UI.statCard({
              label: "Avg. days remaining",
              value: avgDays,
              iconName: "clock",
              tone: "info",
            })}
          </section>
          <section class="dashboard-grid section-gap">
            ${UI.card({
              title: "Active Members",
              subtitle: "Sorted by end date",
              className: "span-2",
              flush: true,
              body: this.table(
                [
                  { label: "Member" },
                  { label: "Phone" },
                  { label: "Plan" },
                  { label: "Start" },
                  { label: "End" },
                  { label: "Days left" },
                  { label: "Status" },
                ],
                rows,
                "No active members"
              ),
            })}
            ${UI.card({
              title: "Active by Plan",
              body: list.length
                ? planCounts
                    .map((pc) =>
                      UI.progress(pc.plan.name, pc.count, list.length)
                    )
                    .join("")
                : UI.emptyState({ iconName: "card", title: "No data" }),
            })}
          </section>`,
        csv: {
          filename: `active-members-${Utils.todayISO()}.csv`,
          headers: [
            "Name",
            "Phone",
            "Email",
            "Plan",
            "Start Date",
            "End Date",
            "Days Left",
            "Status",
          ],
          rows: list.map((m) => [
            m.fullName,
            m.phone,
            m.email,
            PlanService.name(m.membershipPlanId),
            m.membershipStartDate,
            m.membershipEndDate,
            MemberService.daysLeft(m),
            STATUS_META[MemberService.status(m)].label,
          ]),
        },
      };
    },

    buildExpired() {
      const all = MemberService.all();
      const list = all
        .filter((m) => MemberService.status(m) === "expired")
        .sort((a, b) => b.membershipEndDate.localeCompare(a.membershipEndDate));
      const recent = list.filter(
        (m) => Math.abs(MemberService.daysLeft(m)) <= 30
      ).length;
      const noPlan = all.filter(
        (m) => MemberService.status(m) === "none"
      ).length;

      const rows = list.map((m) => {
        const since = Math.abs(MemberService.daysLeft(m));
        return `
          <tr>
            <td>${UI.memberCell(m)}</td><td class="nowrap">${esc(
          m.phone
        )}</td><td>${esc(PlanService.name(m.membershipPlanId))}</td>
            <td class="nowrap">${Utils.formatDate(
              m.membershipEndDate
            )}</td><td class="nowrap">${since} day${since === 1 ? "" : "s"}</td>
            <td class="actions-col">${UI.button({
              label: "Renew",
              iconName: "refresh",
              size: "sm",
              action: "assign-plan",
              data: { "member-id": m.id },
            })}</td>
          </tr>`;
      });

      return {
        html: `
          <section class="stats-grid compact">
            ${UI.statCard({
              label: "Expired memberships",
              value: list.length,
              iconName: "userX",
              tone: "danger",
            })}
            ${UI.statCard({
              label: "Expired in last 30 days",
              value: recent,
              iconName: "clock",
              tone: "warning",
            })}
            ${UI.statCard({
              label: "Members without plan",
              value: noPlan,
              iconName: "users",
              tone: "info",
            })}
          </section>
          ${UI.card({
            title: "Expired Memberships",
            subtitle: "Most recently expired first",
            className: "section-gap",
            flush: true,
            body: this.table(
              [
                { label: "Member" },
                { label: "Phone" },
                { label: "Last plan" },
                { label: "Expired on" },
                { label: "Expired since" },
                { label: "Action", className: "actions-col" },
              ],
              rows,
              "No expired memberships"
            ),
          })}`,
        csv: {
          filename: `expired-memberships-${Utils.todayISO()}.csv`,
          headers: [
            "Name",
            "Phone",
            "Email",
            "Last Plan",
            "Expired On",
            "Days Since Expiry",
          ],
          rows: list.map((m) => [
            m.fullName,
            m.phone,
            m.email,
            PlanService.name(m.membershipPlanId),
            m.membershipEndDate,
            Math.abs(MemberService.daysLeft(m)),
          ]),
        },
      };
    },

    buildRevenue() {
      const s = UIState.reports;
      const currentYear = Utils.todayISO().slice(0, 4);
      const years = [
        ...new Set(
          [currentYear].concat(
            PaymentService.all().map((p) => p.paymentDate.slice(0, 4))
          )
        ),
      ]
        .sort()
        .reverse();
      const year = years.includes(s.year) ? s.year : currentYear;
      const months = Array.from({ length: 12 }, (_, i) => {
        const key = `${year}-${String(i + 1).padStart(2, "0")}`;
        const payments = PaymentService.forMonth(key);
        return {
          key,
          payments,
          total: PaymentService.sum(payments),
          byMethod: PaymentService.byMethod(payments),
        };
      });
      const yearTotal = Utils.sumBy(months, (m) => m.total);
      const best = months.reduce(
        (a, b) => (b.total > a.total ? b : a),
        months[0]
      );
      const monthsElapsed =
        year === currentYear ? new Date().getMonth() + 1 : 12;
      const txCount = Utils.sumBy(months, (m) => m.payments.length);

      const rows = months.map(
        (m) => `
        <tr>
          <td>${Utils.formatMonth(m.key)}</td><td class="text-right">${
          m.payments.length
        }</td>
          ${PAYMENT_METHODS.map(
            (method) =>
              `<td class="text-right">${Utils.formatCurrency(
                m.byMethod[method]
              )}</td>`
          ).join("")}
          <td class="text-right amount">${Utils.formatCurrency(m.total)}</td>
        </tr>`
      );
      const methodTotals = PAYMENT_METHODS.map((method) =>
        Utils.sumBy(months, (m) => m.byMethod[method])
      );
      const footer = `<tfoot><tr><td>Total ${esc(
        year
      )}</td><td class="text-right">${txCount}</td>${methodTotals
        .map((t) => `<td class="text-right">${Utils.formatCurrency(t)}</td>`)
        .join("")}<td class="text-right amount">${Utils.formatCurrency(
        yearTotal
      )}</td></tr></tfoot>`;

      return {
        html: `
          <section class="toolbar">
            <label class="inline-field"><span>Year</span>
              <select class="input" data-bind="reports.year">${UI.options(
                years.map((y) => ({ value: y, label: y })),
                year
              )}</select>
            </label>
          </section>
          <section class="stats-grid compact">
            ${UI.statCard({
              label: `Revenue ${year}`,
              value: Utils.formatCurrency(yearTotal),
              iconName: "dollar",
              tone: "primary",
              meta: `${txCount} transactions`,
            })}
            ${UI.statCard({
              label: "Best month",
              value: best.total ? Utils.formatMonth(best.key) : "—",
              iconName: "trend",
              tone: "success",
              meta: best.total ? Utils.formatCurrency(best.total) : "",
            })}
            ${UI.statCard({
              label: "Average per month",
              value: Utils.formatCurrency(yearTotal / monthsElapsed),
              iconName: "barChart",
              tone: "info",
              meta: `Over ${monthsElapsed} month${
                monthsElapsed === 1 ? "" : "s"
              }`,
            })}
          </section>
          ${UI.card({
            title: `Monthly Revenue ${year}`,
            className: "section-gap",
            body: UI.barChart(
              months.map((m) => ({
                label: Utils.formatMonthShort(m.key),
                title: Utils.formatMonth(m.key),
                value: m.total,
              })),
              { format: Utils.formatCompactCurrency, height: 240 }
            ),
          })}
          ${UI.card({
            title: "Revenue Breakdown",
            className: "section-gap",
            flush: true,
            body: this.table(
              [
                { label: "Month" },
                { label: "Transactions", className: "text-right" },
              ]
                .concat(
                  PAYMENT_METHODS.map((m) => ({
                    label: m,
                    className: "text-right",
                  }))
                )
                .concat([{ label: "Total", className: "text-right" }]),
              rows,
              "No revenue data",
              footer
            ),
          })}`,
        csv: {
          filename: `monthly-revenue-${year}.csv`,
          headers: ["Month", "Transactions"]
            .concat(PAYMENT_METHODS)
            .concat(["Total"]),
          rows: months.map((m) =>
            [Utils.formatMonth(m.key), m.payments.length]
              .concat(
                PAYMENT_METHODS.map((method) => m.byMethod[method].toFixed(2))
              )
              .concat([m.total.toFixed(2)])
          ),
        },
      };
    },

    buildAttendance() {
      const s = UIState.reports;
      const today = Utils.todayISO();
      const filters = `
        <section class="toolbar">
          <label class="inline-field"><span>From</span><input type="date" class="input" data-bind="reports.from" value="${esc(
            s.from
          )}" max="${today}"></label>
          <label class="inline-field"><span>To</span><input type="date" class="input" data-bind="reports.to" value="${esc(
            s.to
          )}" max="${today}"></label>
        </section>`;
      const empty = { filename: "attendance.csv", headers: [], rows: [] };

      if (
        !Utils.isValidISODate(s.from) ||
        !Utils.isValidISODate(s.to) ||
        s.from > s.to
      ) {
        return {
          html:
            filters +
            UI.card({
              body: UI.emptyState({
                iconName: "alert",
                title: "Invalid date range",
                message:
                  'Choose a valid range where "From" is on or before "To".',
              }),
            }),
          csv: empty,
        };
      }

      const records = AttendanceService.all().filter(
        (r) => r.date >= s.from && r.date <= s.to
      );
      const totalDays = Utils.diffDays(s.from, s.to) + 1;
      const daily = Array.from({ length: totalDays }, (_, i) => {
        const date = Utils.addDays(s.from, i);
        return { date, count: records.filter((r) => r.date === date).length };
      });
      const peak = daily.reduce(
        (a, b) => (b.count > a.count ? b : a),
        daily[0]
      );
      const byMember = new Map();
      records.forEach((r) => {
        const entry = byMember.get(r.memberId) || {
          visits: 0,
          last: "",
          minutes: 0,
          timed: 0,
        };
        entry.visits += 1;
        if (r.date > entry.last) entry.last = r.date;
        const d = AttendanceService.durationMinutes(r);
        if (d !== null) {
          entry.minutes += d;
          entry.timed += 1;
        }
        byMember.set(r.memberId, entry);
      });
      const memberRows = [...byMember.entries()].sort(
        (a, b) => b[1].visits - a[1].visits
      );

      const chart =
        totalDays <= 62
          ? UI.barChart(
              daily.map((d) => ({
                label:
                  totalDays > 14
                    ? d.date.slice(8)
                    : Utils.formatShortDate(d.date),
                title: Utils.formatDate(d.date),
                value: d.count,
              })),
              { height: 220 }
            )
          : `<p class="text-muted">The daily chart is shown for ranges up to 62 days. The table below covers the full range.</p>`;

      const rows = memberRows.map(
        ([memberId, e]) => `
        <tr>
          <td>${UI.memberCell(
            MemberService.get(memberId)
          )}</td><td class="text-right">${e.visits}</td>
          <td class="nowrap">${Utils.formatDate(e.last)}</td>
          <td class="nowrap">${Utils.formatDuration(
            e.timed ? Math.round(e.minutes / e.timed) : null
          )}</td>
          <td class="nowrap">${Utils.formatDuration(e.minutes)}</td>
        </tr>`
      );

      return {
        html: `
          ${filters}
          <section class="stats-grid compact">
            ${UI.statCard({
              label: "Total visits",
              value: records.length,
              iconName: "calendarCheck",
              tone: "primary",
              meta: `${totalDays} day${totalDays === 1 ? "" : "s"}`,
            })}
            ${UI.statCard({
              label: "Unique members",
              value: byMember.size,
              iconName: "users",
              tone: "success",
            })}
            ${UI.statCard({
              label: "Avg. visits per day",
              value: (records.length / totalDays).toFixed(1),
              iconName: "activity",
              tone: "info",
            })}
            ${UI.statCard({
              label: "Busiest day",
              value: peak.count ? Utils.formatShortDate(peak.date) : "—",
              iconName: "trend",
              tone: "warning",
              meta: peak.count ? `${peak.count} visits` : "",
            })}
          </section>
          ${UI.card({
            title: "Daily Visits",
            subtitle: `${Utils.formatDate(s.from)} – ${Utils.formatDate(s.to)}`,
            className: "section-gap",
            body: chart,
          })}
          ${UI.card({
            title: "Attendance by Member",
            className: "section-gap",
            flush: true,
            body: this.table(
              [
                { label: "Member" },
                { label: "Visits", className: "text-right" },
                { label: "Last visit" },
                { label: "Avg. session" },
                { label: "Total time" },
              ],
              rows,
              "No attendance in this period"
            ),
          })}`,
        csv: {
          filename: `attendance-${s.from}-to-${s.to}.csv`,
          headers: [
            "Date",
            "Member",
            "Phone",
            "Check In",
            "Check Out",
            "Duration (min)",
          ],
          rows: records.map((r) => {
            const m = MemberService.get(r.memberId);
            return [
              r.date,
              m ? m.fullName : "Deleted member",
              m ? m.phone : "",
              r.checkInTime,
              r.checkOutTime,
              AttendanceService.durationMinutes(r) ?? "",
            ];
          }),
        },
      };
    },
  };

  /* ================================================================
   * DEMO DATA (optional sample dataset for exploring the app)
   * ================================================================ */
  const DemoData = {
    firstNames: [
      "James",
      "Olivia",
      "Liam",
      "Emma",
      "Noah",
      "Ava",
      "Lucas",
      "Mia",
      "Ethan",
      "Sophia",
      "Mason",
      "Isabella",
      "Logan",
      "Amelia",
      "Elijah",
      "Harper",
      "Daniel",
      "Chloe",
      "Henry",
      "Grace",
    ],
    lastNames: [
      "Carter",
      "Nguyen",
      "Brooks",
      "Patel",
      "Rivera",
      "Kim",
      "Foster",
      "Hughes",
      "Bennett",
      "Reyes",
      "Morgan",
      "Price",
      "Ward",
      "Cole",
      "Hayes",
      "Ellis",
    ],

    generate() {
      const today = Utils.todayISO();
      const plans = Store.createDefaultPlans();
      const members = [];
      const payments = [];
      const attendance = [];
      const usedNames = new Set();
      const nowMinutes = Utils.timeToMinutes(Utils.nowTime());
      const stamp = Date.now();

      for (let i = 0; i < 18; i += 1) {
        let first;
        let last;
        do {
          first = Utils.pick(this.firstNames);
          last = Utils.pick(this.lastNames);
        } while (usedNames.has(first + last));
        usedNames.add(first + last);

        const plan = Utils.pick(plans);
        const roll = i % 10; // deterministic mix: 7 active, 2 expired, 1 without plan
        let joinDate = Utils.addDays(today, -Utils.randomInt(30, 420));
        let start = "";
        let end = "";

        if (roll < 7) {
          const totalDays = Utils.diffDays(
            today,
            Utils.addMonths(today, plan.durationMonths)
          );
          start = Utils.addDays(
            today,
            -Utils.randomInt(0, Math.max(totalDays - 2, 0))
          );
          if (i % 4 === 0)
            start = Utils.addDays(
              Utils.addMonths(today, -plan.durationMonths),
              Utils.randomInt(1, 6)
            ); // expiring soon
          if (start < joinDate) joinDate = start;
          end = PlanService.computeEndDate(start, plan);
        } else if (roll < 9) {
          end = Utils.addDays(today, -Utils.randomInt(2, 60));
          start = Utils.addMonths(Utils.addDays(end, 1), -plan.durationMonths);
          if (start < joinDate) joinDate = start;
        }

        const gender = i % 2 === 0 ? "Male" : "Female";
        const member = {
          id: Utils.uid(),
          fullName: `${first} ${last}`,
          phone: `+1 555 ${String(Utils.randomInt(200, 989))} ${String(
            Utils.randomInt(1000, 9999)
          )}`,
          email: `${first}.${last}${i}@example.com`.toLowerCase(),
          gender,
          age: Utils.randomInt(18, 58),
          membershipPlanId: start ? plan.id : "",
          joinDate,
          membershipStartDate: start,
          membershipEndDate: end,
          notes: i % 5 === 0 ? "Interested in personal training sessions." : "",
          createdAt: stamp - (20 - i) * 1000,
        };
        members.push(member);

        // Payment history: one payment per plan period back to the join date.
        if (start) {
          let periodStart = start;
          while (periodStart >= joinDate) {
            if (periodStart <= today) {
              payments.push({
                id: Utils.uid(),
                memberId: member.id,
                amount: plan.price,
                paymentDate: periodStart,
                paymentMethod: Utils.pick(PAYMENT_METHODS),
                notes: `${plan.name} membership`,
                createdAt: stamp,
              });
            }
            periodStart = Utils.addMonths(periodStart, -plan.durationMonths);
          }
        }

        // Attendance for the last 30 days while the membership was valid.
        if (start) {
          for (let d = 30; d >= 0; d -= 1) {
            const date = Utils.addDays(today, -d);
            if (date < start || date > end || Math.random() > 0.42) continue;
            let inMin = Utils.randomInt(6 * 60, 20 * 60);
            let outMin = inMin + Utils.randomInt(40, 120);
            if (d === 0) {
              if (nowMinutes < 6 * 60 + 15) continue;
              inMin = Utils.randomInt(6 * 60, nowMinutes - 10);
              outMin = inMin + Utils.randomInt(40, 120);
              if (outMin > nowMinutes || Math.random() < 0.4) outMin = null;
            }
            attendance.push({
              id: Utils.uid(),
              memberId: member.id,
              date,
              checkInTime: Utils.minutesToTime(inMin),
              checkOutTime:
                outMin === null
                  ? ""
                  : Utils.minutesToTime(Math.min(outMin, 23 * 60 + 59)),
              createdAt: stamp,
            });
          }
        }
      }

      return {
        plans,
        members,
        payments,
        attendance,
        activities: [
          {
            id: Utils.uid(),
            type: "system",
            message: `Demo data loaded: ${members.length} members, ${payments.length} payments, ${attendance.length} visits`,
            timestamp: Date.now(),
          },
        ],
      };
    },
  };

  /* ================================================================
   * 9. ROUTER
   * ================================================================ */
  const Router = (() => {
    const routes = {
      dashboard: DashboardView,
      members: MembersView,
      memberships: MembershipsView,
      attendance: AttendanceView,
      payments: PaymentsView,
      reports: ReportsView,
    };
    const viewEl = document.getElementById("view");
    let current = "dashboard";

    const routeFromHash = () => {
      const name = location.hash.replace(/^#\/?/, "").split("?")[0];
      return routes[name] ? name : "dashboard";
    };

    function render() {
      const view = routes[current];
      viewEl.innerHTML = view.render();
      if (view.afterRender) view.afterRender();
    }

    function resolve() {
      current = routeFromHash();
      const view = routes[current];
      document.getElementById("pageTitle").textContent = view.title;
      document.getElementById("pageSubtitle").textContent = view.subtitle;
      document.title = `${view.title} · IronPulse`;
      document.querySelectorAll(".nav-link[data-route]").forEach((link) => {
        const active = link.dataset.route === current;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });
      Sidebar.close();
      render();
      window.scrollTo(0, 0);
    }

    /** Full re-render of the current view, keeping the scroll position. */
    function refresh() {
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
    }

    /** Partial update after a filter change (keeps input focus). */
    function update() {
      const view = routes[current];
      if (view.update) view.update();
      else refresh();
    }

    function init() {
      window.addEventListener("hashchange", resolve);
      if (!location.hash) history.replaceState(null, "", "#/dashboard");
      resolve();
    }

    return { init, refresh, update, current: () => current };
  })();

  /** Mobile sidebar toggle. */
  const Sidebar = {
    el: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    toggleBtn: document.getElementById("menuToggle"),
    open() {
      this.el.classList.add("open");
      this.backdrop.classList.add("show");
      this.toggleBtn.setAttribute("aria-expanded", "true");
    },
    close() {
      this.el.classList.remove("open");
      this.backdrop.classList.remove("show");
      this.toggleBtn.setAttribute("aria-expanded", "false");
    },
    toggle() {
      if (this.el.classList.contains("open")) this.close();
      else this.open();
    },
    isOpen() {
      return this.el.classList.contains("open");
    },
  };

  /* ================================================================
   * 10. EVENT HANDLING LAYER
   * ================================================================ */

  /** Click actions, dispatched from elements with [data-action]. */
  const Actions = {
    "add-member": () => MemberModals.openForm(),
    "edit-member": ({ id }) => MemberModals.openForm(id),
    "view-member": ({ id }) => MemberModals.openProfile(id),

    async "delete-member"({ id }) {
      const member = MemberService.get(id);
      if (!member) return;
      const visits = AttendanceService.forMember(id).length;
      const payments = PaymentService.forMember(id).length;
      const confirmed = await Confirm.ask({
        title: "Delete member?",
        message: `<strong>${esc(
          member.fullName
        )}</strong> will be permanently removed together with ${visits} attendance record${
          visits === 1 ? "" : "s"
        } and ${payments} payment${
          payments === 1 ? "" : "s"
        }. This cannot be undone.`,
        confirmText: "Delete Member",
      });
      if (!confirmed) return;
      MemberService.remove(id);
      Modal.close();
      Toast.show(`${member.fullName} was deleted.`);
    },

    "add-plan": () => PlanModals.openForm(),
    "edit-plan": ({ id }) => PlanModals.openForm(id),
    "assign-plan": ({ memberId, planId }) =>
      PlanModals.openAssign({ memberId, planId }),

    async "delete-plan"({ id }) {
      const plan = PlanService.get(id);
      if (!plan) return;
      const assigned = PlanService.assignedMembers(id).length;
      if (assigned) {
        Toast.show(
          `"${plan.name}" is assigned to ${assigned} member${
            assigned === 1 ? "" : "s"
          }. Reassign them before deleting this plan.`,
          "error",
          5000
        );
        return;
      }
      const confirmed = await Confirm.ask({
        title: "Delete plan?",
        message: `The <strong>${esc(
          plan.name
        )}</strong> plan (${Utils.formatCurrency(
          plan.price
        )} / ${PlanService.durationLabel(
          plan.durationMonths
        )}) will be permanently deleted.`,
        confirmText: "Delete Plan",
      });
      if (!confirmed) return;
      PlanService.remove(id);
      Toast.show(`Plan "${plan.name}" was deleted.`);
    },

    "check-out"({ id }) {
      const result = AttendanceService.checkOut(id);
      if (result.ok) Toast.show("Member checked out.");
      else Toast.show(result.error, "error");
    },

    async "delete-attendance"({ id }) {
      const record = Store.getById("attendance", id);
      if (!record) return;
      const confirmed = await Confirm.ask({
        title: "Delete attendance record?",
        message: `The visit of <strong>${esc(
          MemberService.name(record.memberId)
        )}</strong> on ${Utils.formatDate(record.date)} will be removed.`,
        confirmText: "Delete Record",
      });
      if (!confirmed) return;
      AttendanceService.remove(id);
      Toast.show("Attendance record deleted.");
    },

    "add-payment": ({ memberId }) => PaymentModals.openForm(memberId || ""),

    async "delete-payment"({ id }) {
      const payment = Store.getById("payments", id);
      if (!payment) return;
      const confirmed = await Confirm.ask({
        title: "Delete payment?",
        message: `The payment of <strong>${Utils.formatCurrency(
          payment.amount
        )}</strong> from <strong>${esc(
          MemberService.name(payment.memberId)
        )}</strong> on ${Utils.formatDate(
          payment.paymentDate
        )} will be removed from revenue.`,
        confirmText: "Delete Payment",
      });
      if (!confirmed) return;
      PaymentService.remove(id);
      Toast.show("Payment deleted.");
    },

    "clear-filters"({ view }) {
      resetViewState(view);
      Router.refresh();
    },

    "report-tab"({ tab }) {
      UIState.reports.tab = tab;
      Router.refresh();
    },

    "export-report"() {
      const { csv } = ReportsView.build();
      if (!csv.rows.length) {
        Toast.show("There is no data to export for this report.", "warning");
        return;
      }
      Utils.downloadCSV(csv.filename, csv.headers, csv.rows);
      Toast.show(`Exported ${csv.filename}`);
    },

    "print-report": () => window.print(),

    async "load-demo"() {
      const hasData =
        MemberService.all().length ||
        PaymentService.all().length ||
        AttendanceService.all().length;
      if (hasData) {
        const confirmed = await Confirm.ask({
          title: "Replace data with demo data?",
          message:
            "All current members, plans, attendance and payments will be <strong>replaced</strong> with a sample dataset.",
          confirmText: "Load Demo Data",
          variant: "primary",
        });
        if (!confirmed) return;
      }
      Store.replaceAll(DemoData.generate());
      Object.keys(UIState).forEach(resetViewState);
      Modal.close();
      Toast.show("Demo data loaded.");
    },

    async "reset-data"() {
      const confirmed = await Confirm.ask({
        title: "Reset all data?",
        message:
          "Every member, attendance record, payment and custom plan will be permanently deleted. Default plans will be restored.",
        confirmText: "Reset Everything",
      });
      if (!confirmed) return;
      Store.replaceAll({
        plans: Store.createDefaultPlans(),
        members: [],
        attendance: [],
        payments: [],
        activities: [
          {
            id: Utils.uid(),
            type: "system",
            message: "All data was reset",
            timestamp: Date.now(),
          },
        ],
      });
      Object.keys(UIState).forEach(resetViewState);
      Modal.close();
      Toast.show("All data has been reset.", "info");
    },
  };

  /** Form submissions, dispatched from <form data-form="...">. */
  const FormHandlers = {
    member(form) {
      const id = form.dataset.id || "";
      const values = Form.read(form);
      const hasPlan = !!values.membershipPlanId;
      const schema = {
        fullName: [
          Rules.required("Full name"),
          Rules.minLength(2, "Full name"),
          Rules.maxLength(80, "Full name"),
        ],
        phone: [Rules.required("Phone number"), Rules.phone()],
        email: [Rules.email()],
        gender: [Rules.required("Gender")],
        age: [Rules.required("Age"), Rules.integerRange(12, 100, "Age")],
        joinDate: [
          Rules.required("Join date"),
          Rules.date("Join date"),
          Rules.notFuture("Join date"),
        ],
      };
      if (hasPlan) {
        schema.membershipStartDate = [
          Rules.required("Start date"),
          Rules.date("Start date"),
          Rules.notBefore("joinDate", "Start date", "the join date"),
        ];
        schema.membershipEndDate = [
          Rules.required("End date"),
          Rules.date("End date"),
          Rules.after("membershipStartDate", "End date", "the start date"),
        ];
      }
      const errors = Validator.run(values, schema);
      if (hasPlan && !PlanService.get(values.membershipPlanId))
        errors.membershipPlanId = "Selected plan no longer exists.";
      if (!errors.phone && MemberService.isPhoneTaken(values.phone, id))
        errors.phone = "Another member already uses this phone number.";
      if (!errors.email && MemberService.isEmailTaken(values.email || "", id))
        errors.email = "Another member already uses this email.";
      if (!Form.showErrors(form, errors)) return;

      const data = {
        fullName: values.fullName,
        phone: values.phone,
        email: values.email || "",
        gender: values.gender,
        age: Number(values.age),
        membershipPlanId: hasPlan ? values.membershipPlanId : "",
        joinDate: values.joinDate,
        membershipStartDate: hasPlan ? values.membershipStartDate : "",
        membershipEndDate: hasPlan ? values.membershipEndDate : "",
        notes: values.notes || "",
      };
      const member = MemberService.save(data, id || null);

      if (!id && hasPlan && values.recordPayment === "yes") {
        const plan = PlanService.get(values.membershipPlanId);
        PaymentService.record({
          memberId: member.id,
          amount: plan.price,
          paymentDate: Utils.todayISO(),
          paymentMethod: PAYMENT_METHODS.includes(values.paymentMethod)
            ? values.paymentMethod
            : "Cash",
          notes: `${plan.name} membership`,
        });
      }
      Modal.close();
      Toast.show(
        id ? "Member updated successfully." : `${member.fullName} was added.`
      );
    },

    plan(form) {
      const id = form.dataset.id || "";
      const values = Form.read(form);
      const errors = Validator.run(values, {
        name: [
          Rules.required("Plan name"),
          Rules.minLength(2, "Plan name"),
          Rules.maxLength(40, "Plan name"),
        ],
        durationMonths: [
          Rules.required("Duration"),
          Rules.integerRange(1, 60, "Duration"),
        ],
        price: [Rules.required("Price"), Rules.positiveAmount("Price", 100000)],
      });
      if (!errors.name && PlanService.isNameTaken(values.name, id))
        errors.name = "A plan with this name already exists.";
      if (!Form.showErrors(form, errors)) return;

      PlanService.save(
        {
          name: values.name,
          durationMonths: Number(values.durationMonths),
          price: Number(values.price),
        },
        id || null
      );
      Modal.close();
      Toast.show(id ? "Plan updated." : `Plan "${values.name}" created.`);
    },

    assign(form) {
      const values = Form.read(form);
      const errors = Validator.run(values, {
        memberId: [Rules.required("Member")],
        planId: [Rules.required("Plan")],
        startDate: [Rules.required("Start date"), Rules.date("Start date")],
      });
      const member = MemberService.get(values.memberId);
      const plan = PlanService.get(values.planId);
      if (!errors.memberId && !member)
        errors.memberId = "Selected member no longer exists.";
      if (!errors.planId && !plan)
        errors.planId = "Selected plan no longer exists.";
      if (!errors.startDate && member && values.startDate < member.joinDate)
        errors.startDate = `Start date cannot be before the join date (${Utils.formatDate(
          member.joinDate
        )}).`;
      if (!Form.showErrors(form, errors)) return;

      const updated = MemberService.assignPlan(
        member.id,
        plan,
        values.startDate
      );
      if (values.recordPayment === "yes") {
        PaymentService.record({
          memberId: member.id,
          amount: plan.price,
          paymentDate: Utils.todayISO(),
          paymentMethod: PAYMENT_METHODS.includes(values.paymentMethod)
            ? values.paymentMethod
            : "Cash",
          notes: `${plan.name} membership`,
        });
      }
      Modal.close();
      Toast.show(
        `${member.fullName}: ${plan.name} until ${Utils.formatDate(
          updated.membershipEndDate
        )}.`
      );
    },

    payment(form) {
      const values = Form.read(form);
      const errors = Validator.run(values, {
        memberId: [Rules.required("Member")],
        amount: [Rules.required("Amount"), Rules.positiveAmount("Amount")],
        paymentDate: [
          Rules.required("Payment date"),
          Rules.date("Payment date"),
          Rules.notFuture("Payment date"),
        ],
        paymentMethod: [Rules.required("Payment method")],
        notes: [Rules.maxLength(300, "Notes")],
      });
      if (!errors.memberId && !MemberService.get(values.memberId))
        errors.memberId = "Selected member no longer exists.";
      if (
        !errors.paymentMethod &&
        !PAYMENT_METHODS.includes(values.paymentMethod)
      )
        errors.paymentMethod = "Choose a valid payment method.";
      if (!Form.showErrors(form, errors)) return;

      PaymentService.record({
        memberId: values.memberId,
        amount: Math.round(Number(values.amount) * 100) / 100,
        paymentDate: values.paymentDate,
        paymentMethod: values.paymentMethod,
        notes: values.notes || "",
      });
      Modal.close();
      Toast.show("Payment recorded.");
    },

    checkin(form) {
      const values = Form.read(form);
      const errors = Validator.run(values, {
        memberId: [Rules.required("Member")],
      });
      if (!Form.showErrors(form, errors)) return;
      const result = AttendanceService.checkIn(values.memberId);
      if (!result.ok) {
        Form.showErrors(form, { memberId: result.error });
        Toast.show(result.error, "error", 4500);
        return;
      }
      Toast.show(
        `${MemberService.name(
          values.memberId
        )} checked in at ${Utils.formatTime(result.record.checkInTime)}.`
      );
    },
  };

  const Events = {
    debouncedUpdate: Utils.debounce(
      () => Router.update(),
      CONFIG.searchDebounceMs
    ),

    applyBinding(el, immediate) {
      const [view, key] = el.dataset.bind.split(".");
      if (!UIState[view]) return;
      UIState[view][key] = el.value;
      if (immediate) Router.update();
      else this.debouncedUpdate();
    },

    isTextInput: (el) => el.type === "search" || el.type === "text",

    init() {
      document.addEventListener("click", (event) => {
        const reportLink = event.target.closest("[data-report-link]");
        if (reportLink) UIState.reports.tab = reportLink.dataset.reportLink;

        const el = event.target.closest("[data-action]");
        if (!el || el.disabled) return;
        const handler = Actions[el.dataset.action];
        if (!handler) return;
        event.preventDefault();
        Promise.resolve(handler({ ...el.dataset }, el)).catch((error) => {
          console.error(error);
          Toast.show("Something went wrong. Please try again.", "error");
        });
      });

      document.addEventListener("submit", (event) => {
        const form = event.target.closest("form[data-form]");
        if (!form) return;
        event.preventDefault();
        const handler = FormHandlers[form.dataset.form];
        if (!handler) return;
        try {
          handler(form);
        } catch (error) {
          console.error(error);
          Toast.show(
            "Could not save. Please check the form and try again.",
            "error"
          );
        }
      });

      document.addEventListener("input", (event) => {
        const el = event.target;
        if (el.matches("input, select, textarea")) Form.clearFieldError(el);
        if (el.matches("[data-bind]") && this.isTextInput(el))
          this.applyBinding(el, false);
      });

      document.addEventListener("change", (event) => {
        const el = event.target;
        if (el.matches('select, input[type="date"], input[type="checkbox"]'))
          Form.clearFieldError(el);
        if (el.matches("[data-bind]") && !this.isTextInput(el))
          this.applyBinding(el, true);
      });

      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (Confirm.isOpen()) Confirm.cancel();
        else if (Modal.isOpen()) Modal.close();
        else if (Sidebar.isOpen()) Sidebar.close();
      });

      Sidebar.toggleBtn.addEventListener("click", () => Sidebar.toggle());
      Sidebar.backdrop.addEventListener("click", () => Sidebar.close());
      document
        .getElementById("themeToggle")
        .addEventListener("click", () => Theme.toggle());

      // Keep multiple open tabs in sync.
      window.addEventListener("storage", (event) => {
        if (!StorageService.ownsKey(event.key)) return;
        Store.load();
        Router.refresh();
      });
    },
  };

  /* ================================================================
   * 11. APP BOOTSTRAP
   * ================================================================ */
  const App = {
    hydrateIcons() {
      document.querySelectorAll("[data-icon]").forEach((el) => {
        el.innerHTML = icon(el.dataset.icon);
      });
    },

    updateTodayChip() {
      document.getElementById("todayChip").textContent = Utils.formatLongDate(
        new Date()
      );
    },

    /** Re-render once per tick no matter how many collections changed. */
    subscribeToStore() {
      let queued = false;
      Store.subscribe(() => {
        if (queued) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          Router.refresh();
        });
      });
    },

    /** Refresh day-dependent data (statuses, today's attendance) when the date changes. */
    watchDayChange() {
      let day = Utils.todayISO();
      setInterval(() => {
        const now = Utils.todayISO();
        if (now === day) return;
        day = now;
        this.updateTodayChip();
        if (!Modal.isOpen()) Router.refresh();
      }, 60000);
    },

    init() {
      Store.load();
      this.hydrateIcons();
      Theme.init();
      this.updateTodayChip();
      Events.init();
      this.subscribeToStore();
      Router.init();
      this.watchDayChange();
      if (!StorageService.available) {
        Toast.show(
          "Browser storage is unavailable. Changes will not persist after refresh.",
          "warning",
          8000
        );
      }
    },
  };

  document.addEventListener("DOMContentLoaded", () => App.init());
})();
