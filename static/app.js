"use strict";

const TITLES = {
  dashboard: "Fleet overview",
  vehicles: "Vehicles",
  drivers: "Drivers",
  assignments: "Assignments",
  maintenance: "Maintenance",
  fuel: "Fuel logs",
  tires: "Tire Monitoring Sheet",
  trips: "Movement workflow",
  "trip-reports": "Trip Reports",
  "trip-records": "Trip Records",
  "completed-trips": "Completed Trips",
  payroll: "Payroll",
  "cash-advance-records": "Cash Advance Records",
  "generated-payroll": "Generated Payroll",
  revenue: "Revenue & hauling performance",
  settings: "Settings",
};

const RESOURCE_CONFIG = {
  vehicles: {
    api: "vehicles",
    title: "Truck registry",
    singular: "truck",
    fields: [
      { name: "plate_number", label: "Registration number", required: true },
      { name: "make", label: "Make", required: true },
      { name: "model", label: "Model", required: true },
      { name: "year", label: "Year", type: "number", required: true, min: 1900 },
      { name: "color", label: "Color" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [["active", "Active"], ["available", "Available"], ["assigned", "Assigned"], ["inactive", "Inactive"], ["maintenance", "Under maintenance"]],
      },
      { name: "odometer", label: "Odometer (km)", type: "number", min: 0, value: 0 },
      { name: "registration_expiry", label: "Registration expiry", type: "date" },
      { name: "insurance_expiry", label: "Insurance expiry", type: "date" },
    ],
    columns: [
      ["id", "Truck ID"],
      ["plate_number", "Registration"],
      ["make", "Make"],
      ["model", "Model"],
      ["year", "Year"],
      ["odometer", "Odometer", (value) => `${formatNumber(value)} km`],
      ["status", "Status", statusBadge],
      ["_actions", "Actions", fleetAssetEditButton],
    ],
  },
  trailers: {
    api: "trailers",
    title: "Trailer registry",
    singular: "trailer",
    fields: [
      { name: "plate_number", label: "Trailer plate number", required: true },
      { name: "year_model", label: "Year model", type: "number", min: 1900 },
      { name: "make_model", label: "Make/model" },
      { name: "mv_file_no", label: "MV file number" },
      { name: "engine_no", label: "Engine number" },
      { name: "chassis_no", label: "Chassis number" },
      { name: "pallet_capacity", label: "Pallet capacity (confirm from trailer records)", type: "number", min: 1, step: 1 },
      { name: "trailer_type", label: "Trailer type" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [["active", "Active"], ["inactive", "Inactive"], ["maintenance", "Under maintenance"]],
      },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    columns: [
      ["id", "Trailer ID"],
      ["plate_number", "Trailer Plate"],
      ["pallet_capacity", "Pallet Capacity", displayPalletCapacity],
    ],
  },
  drivers: {
    api: "drivers",
    title: "Driver directory",
    singular: "driver",
    fields: [
      { name: "name", label: "Full name", required: true },
      { name: "license_number", label: "License number", required: true },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "email", label: "Email", type: "email" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [["active", "Active"], ["inactive", "Inactive"]],
      },
    ],
    columns: [
      ["name", "Driver"],
      ["license_number", "License"],
      ["phone", "Phone"],
      ["email", "Email"],
      ["status", "Status", statusBadge],
    ],
  },
  assignments: {
    api: "assignments",
    title: "Vehicle assignments",
    singular: "assignment",
    fields: [
      { name: "driver_id", label: "Driver", type: "driver", required: true },
      { name: "vehicle_id", label: "Vehicle", type: "vehicle", required: true },
      { name: "assigned_date", label: "Assigned date", type: "date" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    columns: [
      ["driver_name", "Driver"],
      ["plate_number", "Vehicle"],
      ["make", "Make"],
      ["assigned_date", "Assigned"],
      ["returned_date", "Returned"],
    ],
  },
  maintenance: {
    api: "maintenance",
    title: "Maintenance records",
    singular: "maintenance record",
    fields: [
      { name: "vehicle_id", label: "Vehicle", type: "vehicle", required: true },
      { name: "service_type", label: "Service type", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "cost", label: "Cost", type: "number", min: 0, step: "0.01", value: 0 },
      { name: "performed_on", label: "Service date", type: "date" },
    ],
    columns: [
      ["plate_number", "Vehicle"],
      ["service_type", "Service"],
      ["description", "Description"],
      ["performed_on", "Date"],
      ["cost", "Cost", formatCurrency],
    ],
  },
  fuel: {
    api: "fuel",
    title: "Fuel logs",
    singular: "fuel log",
    fields: [
      { name: "vehicle_id", label: "Vehicle", type: "vehicle", required: true },
      { name: "fuel_type", label: "Fuel type", required: true },
      { name: "fuel_allocation", label: "Fuel allocation (₱)", type: "number", min: 0, step: "0.01" },
      { name: "actual_expense", label: "Actual expense (₱)", type: "currency", min: 0, step: "0.01", placeholder: "0.00" },
      { name: "quantity", label: "Quantity (L)", type: "number", min: 0.01, step: "0.01" },
      { name: "price_per_liter", label: "Price per liter", type: "number", min: 0.01, step: "0.01" },
      { name: "total_cost", label: "Total cost (optional)", type: "currency", min: 0, step: "0.01", placeholder: "0.00" },
      { name: "logged_on", label: "Date", type: "date" },
      { name: "remarks", label: "Remarks", type: "textarea", placeholder: "Optional fuel notes, shortages, etc." },
      { name: "invoice_image", label: "Fuel invoice / receipt image", type: "file", accept: "image/jpeg,image/png,image/webp", capture: "environment" },
    ],
    columns: [
      ["plate_number", "Vehicle"],
      ["trip_ism_no", "Linked Trip", (value, row) => value ? escapeHtml(value) : (row.trip_id ? `Trip #${row.trip_id}` : "—")],
      ["trip_route", "Route", (value, row) => row.trip_origin && row.trip_destination ? `${escapeHtml(row.trip_origin)} → ${escapeHtml(row.trip_destination)}` : (value ? escapeHtml(value) : "—")],
      ["fuel_allocation", "Allocation", (value) => value != null ? formatCurrency(value) : "—"],
      ["actual_expense", "Actual Expense", (value) => value != null ? formatCurrency(value) : "—"],
      ["fuel_type", "Fuel"],
      ["quantity", "Quantity", (value) => value != null ? `${formatNumber(value)} L` : "—"],
      ["total_cost", "Total Cost", (value) => value != null ? formatCurrency(value) : "—"],
      ["logged_on", "Date"],
      ["invoice_image_url", "Receipt", (value) => formatImageLink(value, "Fuel invoice")],
    ],
  },
  trips: {
    api: "trips",
    title: "Trip history",
    singular: "trip",
    fields: [
      { name: "ism_no", label: "ISM No" },
      { name: "shipment_date", label: "Shipment date", type: "date", required: true },
      { name: "time_in", label: "Time in", type: "time" },
      { name: "time_out", label: "Time out", type: "time" },
      { name: "truck_id", label: "Truck", type: "truck", required: true },
      { name: "trailer_id", label: "Trailer", type: "trailer", required: true },
      { name: "driver_id", label: "Driver", type: "driver", required: true },
      { name: "origin", label: "Origin", type: "origin", required: true },
      { name: "destination", label: "Destination", type: "destination", required: true },
      {
        name: "trip_classification",
        label: "Trip type",
        type: "select",
        options: [["short", "Short trip"], ["long", "Long trip"]],
      },
      { name: "fuel_allocation", label: "Fuel Allocation (₱)", type: "fuel_allocation", min: 0, step: "0.01" },
      { name: "actual_fuel_expense", label: "Actual Fuel Expense", type: "currency", min: 0, step: "0.01", placeholder: "0.00" },
      { name: "invoice_image", label: "Fuel Invoice / Receipt", type: "file", accept: "image/jpeg,image/png,image/webp", capture: "environment" },
      { name: "fuel_remarks", label: "Fuel Remarks", type: "textarea", placeholder: "Optional notes about fuel purchases, shortages, etc." },
      { name: "load_details", label: "Load" },
      { name: "trip_fuel", label: "Trip/Fuel" },
      { name: "manifest_image", label: "Load manifest image", type: "file", accept: "image/jpeg,image/png,image/webp", capture: "environment" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    columns: [
      ["trip_count", "TRIP COUNT", (value) => value != null ? formatNumber(value) : "—"],
      ["ism_no", "ISM NO"],
      ["shipment_date", "SHIPMENT DATE"],
      ["origin", "ORIGIN"],
      ["destination", "DESTINATION"],
      ["route_number", "ROUTE NO."],
      ["truck_plate_number", "TRUCK PLATE"],
      ["trailer_plate_number", "TRAILER PLATE"],
      ["pallet_capacity", "PALLET CAPACITY", displayPalletCapacity],
      ["trip_classification", "TRIP TYPE", (value) => value ? capitalize(value) : "Review required"],
      ["driver_allowance", "DRIVER ALLOWANCE", (value) => value != null ? formatCurrency(value) : "Review required"],
      ["truck_route_rate", "TRIP RATE", displayTruckRate],
      ["fuel_allocation", "FUEL ALLOCATION", (value) => value != null ? formatCurrency(value) : "—"],
      ["actual_fuel_expense", "ACTUAL FUEL", (value, row) => value != null ? formatCurrency(value) : (row.actual_expense != null ? formatCurrency(row.actual_expense) : "—")],
      ["time_in", "TIME IN"],
      ["time_out", "TIME OUT"],
      ["load_details", "LOAD"],
      ["driver_name", "DRIVER"],
      ["trip_fuel", "TRIP/FUEL"],
      ["manifest_image_url", "MANIFEST", (value) => formatImageLink(value, "Load manifest")],
      ["fuel_invoice_image_url", "FUEL RECEIPT", (value) => formatImageLink(value, "Fuel invoice")],
    ],
  },
};

function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatImageLink(url, label = "Image") {
  return url
    ? `<button class="text-button image-preview-link" type="button" data-action="preview-image" data-image-url="${escapeHtml(url)}" data-image-title="${escapeHtml(label)}" data-image-alt="${escapeHtml(label)}">View image</button>`
    : "—";
}

const today = new Date();
function dateInBusinessTimezone(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const businessToday = dateInBusinessTimezone();
const SESSION_IDLE_TIMEOUT_MS = 3 * 60 * 1000;
const SESSION_ACTIVITY_PING_INTERVAL_MS = 30 * 1000;
const state = {
  data: null,
  page: "dashboard",
  search: "",
  dashboard: {
    range: "month",
    customStart: "",
    customEnd: "",
  },
  csrfToken: "",
  notifications: [],
  unreadNotifications: 0,
  notificationTarget: null,
  payroll: null,
  payrollKey: "",
  payrollRequestedKey: "",
  cashAdvances: {
    records: [],
    loading: false,
    loaded: false,
    error: "",
    filters: { driver_id: "", date_from: "", date_to: "", search: "" },
  },
  generatedPayroll: {
    reports: [],
    page: 1,
    pageSize: 25,
    total: 0,
    loading: false,
    loaded: false,
    error: "",
    requestId: 0,
    controller: null,
  },
  tires: {
    items: [],
    summary: null,
    total: 0,
    page: 1,
    page_size: 25,
    search: "",
    asset_type: "",
    asset_id: "",
    status: "",
    date_from: "",
    date_to: "",
    lifespan_min: "",
    lifespan_max: "",
    condition: "",
    sort_by: "date_installed",
    sort_dir: "desc",
    warning_percent: 20,
    requestedKey: "",
    loading: false,
    error: "",
  },
  revenue: {
    start_date: `${businessToday.slice(0, 7)}-01`,
    end_date: businessToday,
    preset: "this_month",
    bucket: "day",
    filters_open: false,
    origin: "",
    destination: "",
    route_number: "",
    driver_id: "",
    truck_id: "",
    trailer_id: "",
    pallet_capacity: "",
    search: "",
    route_search: "",
    route_sort_by: "revenue",
    route_sort_dir: "desc",
    page: 1,
    sort_by: "shipment_date",
    sort_dir: "desc",
    report: null,
    reportKey: "",
    loading: false,
    error: "",
    selectedTripId: "",
  },
  settings: {
    section: "truck-rates",
    data: null,
    loading: false,
    error: "",
  },
  tripsGroupBy: "",
  selectedTripIds: new Set(),
  bulkDeletingTrips: false,
  vehicleSection: "trucks",
  editingTrip: null,
  dispatch: {
    tab: "departures",
    movements: [],
    total: 0,
    locations: [],
    users: [],
    assignments: [],
    loaded: false,
    loading: false,
    requestId: 0,
    error: "",
    search: "",
    page: 1,
    departureOrigin: "",
    loadCatalog: [],
    loadCatalogLoaded: false,
    loadCatalogLoading: false,
    loadCatalogError: "",
    loadCatalogSearch: "",
    loadCatalogSection: "",
    departureLoadItems: [],
    departureWizardStep: 0,
    departureDriver: "",
    departureTruck: "",
    departureTrailer: "",
    departureDestination: "",
    departureLoadType: "",
    departurePalletQuantity: "",
    departureIsm: "",
    departureDate: "",
    departureAt: "",
    departureFuelAllocation: "",
    departureFuelExpense: "",
    departureFuelRemarks: "",
    previewUrls: {},
    dashboard: {
      arrivals: [],
      arrivalsTotal: 0,
      departures: [],
      departuresTotal: 0,
      locations: [],
      loaded: false,
      loading: false,
      requestId: 0,
      error: "",
    },
  },
  tripRecords: {
    records: [],
    total: 0,
    summary: null,
    driverRouteSummary: [],
    filters: { origins: [], destinations: [], drivers: [], statuses: [] },
    search: "",
    date_from: "",
    date_to: "",
    origin: "",
    destination: "",
    driver: "",
    load_type: "",
    status: "",
    page: 1,
    page_size: 25,
    filters_open: false,
    sort: "recorded_at",
    sort_dir: "desc",
    requestedKey: "",
    loading: false,
    error: "",
    duplicateScan: {
      groups: [],
      keepers: {},
      loading: false,
      scanned: false,
      error: "",
    },
  },
  tripReport: {
    report_type: "all",
    date_from: "",
    date_to: "",
    driver_ids: [],
    truck_ids: [],
    trailer_ids: [],
    origins: [],
    destinations: [],
    routes: [],
    statuses: [],
    search: "",
    page: 1,
    page_size: 50,
    filters_open: false,
    options: null,
    optionsLoading: false,
    optionsAttempted: false,
    optionsError: "",
    records: [],
    total: 0,
    summary: null,
    loading: false,
    exporting: "",
    error: "",
    filtersDirty: true,
    requestKey: "",
    generatedPdfUrl: "",
  },
  completedTrips: {
    records: [],
    loading: false,
    loaded: false,
    error: "",
    requestedKey: "",
    reloadAfterCurrent: false,
    sort_by: "shipment_date",
    sort_dir: "desc",
    destination: "",
    origin: "",
    date_from: "",
    date_to: "",
    formOpen: true,
    editingId: null,
    formError: "",
    loadType: "",
    loadItems: [],
    loadCatalogSearch: "",
    loadCatalogSection: "",
    movingAll: false,
    transferResults: [],
  },
  tripWizard: {
    step: 0,
    dirty: false,
    createdTripId: null,
    manifestUploaded: false,
    invoiceUploaded: false,
    objectUrls: {},
    submitting: false,
  },
  payrollPeriod: {
    start_date: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)),
    end_date: isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
  },
  payrollFilters: { driver_id: "", ism_no: "", origin: "", destination: "" },
};
const view = document.querySelector("#app-view");
const loadingScreen = document.querySelector("#app-loading-screen");
const appShell = document.querySelector(".app-shell");
const sidebarToggle = document.querySelector("#sidebar-collapse");
const mobileNavToggle = document.querySelector("#mobile-nav-toggle");
const navigation = document.querySelector("#main-navigation");

view.addEventListener("toggle", (event) => {
  if (event.target.matches?.("details[data-revenue-filters]")) {
    state.revenue.filters_open = event.target.open;
  }
  if (event.target.matches?.(".trip-record-filter-disclosure")) {
    state.tripRecords.filters_open = event.target.open;
  }
  if (event.target.matches?.(".trip-report-filter-disclosure")) {
    state.tripReport.filters_open = event.target.open;
  }
}, true);
let idleLogoutTimer;
let lastActivityPing = 0;
const authSessionChannel = "BroadcastChannel" in window
  ? new BroadcastChannel("glfs-auth-session")
  : null;
if (authSessionChannel) {
  authSessionChannel.addEventListener("message", () => window.location.reload());
}
let searchRenderTimer;
let notificationPollTimer;
let notificationFetchInProgress = false;

function setSidebarCollapsed(collapsed) {
  appShell.classList.toggle("sidebar-collapsed", collapsed);
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
  sidebarToggle.title = collapsed ? "Expand navigation" : "Collapse navigation";
}

function closeMegaMenu(restoreFocus = false) {
  const openGroup = navigation.querySelector(".nav-group.is-open");
  navigation.querySelectorAll("[data-nav-category]").forEach((group) => {
    group.classList.remove("is-open");
    const toggle = group.querySelector(".nav-category-toggle");
    const panel = group.querySelector(".nav-mega-panel");
    toggle.setAttribute("aria-expanded", "false");
    panel.hidden = true;
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("width");
  });
  if (restoreFocus && openGroup) openGroup.querySelector(".nav-category-toggle").focus();
}

function positionMegaMenu(group) {
  const panel = group.querySelector(".nav-mega-panel");
  const toggle = group.querySelector(".nav-category-toggle");
  const toggleRect = toggle.getBoundingClientRect();
  let left = toggleRect.right + 12;
  let width = Math.min(540, window.innerWidth - left - 16);
  if (width < 360) {
    left = 8;
    width = Math.min(540, window.innerWidth - 16);
  }
  panel.style.left = `${left}px`;
  panel.style.width = `${width}px`;
  panel.style.top = "12px";
  const panelHeight = panel.getBoundingClientRect().height;
  const top = Math.min(Math.max(12, toggleRect.top - 12), window.innerHeight - panelHeight - 12);
  panel.style.top = `${Math.max(12, top)}px`;
}

function openMegaMenu(group) {
  closeMegaMenu();
  group.classList.add("is-open");
  const toggle = group.querySelector(".nav-category-toggle");
  const panel = group.querySelector(".nav-mega-panel");
  toggle.setAttribute("aria-expanded", "true");
  panel.hidden = false;
  if (!window.matchMedia("(max-width: 760px)").matches) positionMegaMenu(group);
}

function setMobileNavigationOpen(open) {
  document.querySelector(".sidebar").classList.toggle("is-mobile-open", open);
  mobileNavToggle.setAttribute("aria-expanded", String(open));
}

let sidebarInitiallyCollapsed = false;
try {
  sidebarInitiallyCollapsed = localStorage.getItem("glfs-sidebar-collapsed") === "true";
} catch {
  sidebarInitiallyCollapsed = false;
}
setSidebarCollapsed(sidebarInitiallyCollapsed);
sidebarToggle.addEventListener("click", () => {
  const collapsed = !appShell.classList.contains("sidebar-collapsed");
  setSidebarCollapsed(collapsed);
  try {
    localStorage.setItem("glfs-sidebar-collapsed", String(collapsed));
  } catch {
    // The navigation remains usable for this page if preference storage is unavailable.
  }
  closeMegaMenu();
});

mobileNavToggle.addEventListener("click", () => {
  const open = mobileNavToggle.getAttribute("aria-expanded") !== "true";
  setMobileNavigationOpen(open);
  if (!open) closeMegaMenu();
});

navigation.addEventListener("click", (event) => {
  const toggle = event.target.closest(".nav-category-toggle");
  if (toggle) {
    const group = toggle.closest("[data-nav-category]");
    if (toggle.getAttribute("aria-expanded") === "true") {
      closeMegaMenu();
    } else {
      openMegaMenu(group);
    }
    return;
  }
  const link = event.target.closest(".nav-link");
  if (link) {
    if (link.dataset.dispatchTab) {
      state.dispatch.tab = link.dataset.dispatchTab;
      state.dispatch.page = 1;
      state.dispatch.loaded = false;
      if (state.page === "trips" && location.hash === "#trips") {
        loadDispatchWorkflow({ force: true });
      }
    }
    closeMegaMenu();
    setMobileNavigationOpen(false);
  }
});

document.addEventListener("click", (event) => {
  if (!navigation.contains(event.target)) closeMegaMenu();
  if (!document.querySelector(".sidebar").contains(event.target)) setMobileNavigationOpen(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const hadOpenMenu = Boolean(navigation.querySelector(".nav-group.is-open"));
  const hadOpenDrawer = mobileNavToggle.getAttribute("aria-expanded") === "true";
  if (!hadOpenMenu && !hadOpenDrawer) return;
  closeMegaMenu(hadOpenMenu && !hadOpenDrawer);
  if (hadOpenDrawer) {
    setMobileNavigationOpen(false);
    mobileNavToggle.focus();
  }
});

window.addEventListener("resize", () => {
  const openGroup = navigation.querySelector(".nav-group.is-open");
  if (!openGroup) return;
  if (window.matchMedia("(max-width: 760px)").matches) {
    const panel = openGroup.querySelector(".nav-mega-panel");
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("width");
  } else {
    positionMegaMenu(openGroup);
  }
});

function returnToSignIn(expired = false) {
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel("glfs-auth-session");
    channel.postMessage("session-changed");
    channel.close();
  }
  window.location.replace(expired ? "/login?expired=1" : "/login");
}

function registerSessionActivity() {
  window.clearTimeout(idleLogoutTimer);
  idleLogoutTimer = window.setTimeout(() => returnToSignIn(true), SESSION_IDLE_TIMEOUT_MS);

  const now = Date.now();
  if (now - lastActivityPing < SESSION_ACTIVITY_PING_INTERVAL_MS) return;
  lastActivityPing = now;
  fetch("/api/auth/me", { cache: "no-store" })
    .then(async (response) => {
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
        return;
      }
      const currentUser = state.data?.user || {};
      if (
        response.ok
        && payload.user
        && (
          String(payload.user.id) !== String(currentUser.id)
          || Boolean(payload.user.can_add_completed_trip)
            !== Boolean(currentUser.can_add_completed_trip)
        )
      ) {
        window.location.reload();
      }
    })
    .catch(() => showToast("Could not verify the session. Check your connection.", "error"));
}

for (const eventName of ["pointerdown", "keydown", "scroll", "touchstart"]) {
  window.addEventListener(eventName, registerSessionActivity, { passive: true });
}

window.addEventListener("focus", () => {
  if (!state.data) return;
  lastActivityPing = 0;
  registerSessionActivity();
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat().format(number) : "—";
}

function tripCountCell(value, row) {
  const trip = state.data?.trips?.find((item) => String(item.id) === String(row.id));
  const tripCount = value ?? trip?.trip_count;
  return tripCount == null ? "—" : formatNumber(tripCount);
}

function formatCurrency(value) {
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(number)
    : "—";
}

function displayTruckRate(value) {
  return value === null || value === undefined || value === ""
    ? '<span class="rate-unconfigured">Rate not configured</span>'
    : escapeHtml(formatCurrency(value));
}

function displayPalletCapacity(value) {
  return value === null || value === undefined || value === ""
    ? "Unknown"
    : `${escapeHtml(value)} pallets`;
}

function fleetAssetEditButton(_value, row) {
  const assetType = row._asset_type || "truck";
  const resource = assetType === "trailer" ? "trailers" : "vehicles";
  return `<span class="fleet-asset-actions"><button class="button button-secondary button-small" type="button" data-action="edit-fleet-asset" data-asset-type="${escapeHtml(assetType)}" data-id="${escapeHtml(row.id)}">Edit</button><button class="icon-button delete-button" type="button" data-action="delete" data-resource="${resource}" data-id="${escapeHtml(row.id)}" aria-label="Delete ${escapeHtml(assetType)}">×</button></span>`;
}

function statusBadge(value) {
  const status = String(value || "unknown").toLowerCase();
  return `<span class="badge badge-${escapeHtml(status)}">${escapeHtml(status.replaceAll("_", " "))}</span>`;
}

function showToast(message, kind = "success") {
  const region = document.querySelector("#toast-region");
  region.innerHTML = `<div class="toast toast-${kind}" role="status">${escapeHtml(message)}</div>`;
  window.setTimeout(() => {
    region.replaceChildren();
  }, 4500);
}

let dataLoadPromise = null;

function collectionKeyForResource(resource) {
  return resource === "fuel" ? "fuel_logs" : resource;
}

function hydrateResourceRecord(resource, record) {
  const hydrated = { ...record };
  const findById = (collection, id) => collection?.find((item) => String(item.id) === String(id));
  if (resource === "fuel" || resource === "maintenance") {
    const vehicle = findById(state.data.vehicles, hydrated.vehicle_id);
    if (vehicle) hydrated.plate_number = vehicle.plate_number;
  } else if (resource === "assignments") {
    const driver = findById(state.data.drivers, hydrated.driver_id);
    const vehicle = findById(state.data.vehicles, hydrated.vehicle_id);
    if (driver) hydrated.driver_name = driver.name;
    if (vehicle) {
      hydrated.plate_number = vehicle.plate_number;
      hydrated.make = vehicle.make;
      hydrated.model = vehicle.model;
    }
    if (vehicle && !["assigned", "inactive", "maintenance"].includes(vehicle.status)) {
      vehicle.status = "assigned";
    }
  } else if (resource === "trips") {
    const truck = findById(state.data.vehicles, hydrated.truck_id ?? hydrated.vehicle_id);
    const trailer = findById(state.data.trailers, hydrated.trailer_id);
    const driver = findById(state.data.drivers, hydrated.driver_id);
    if (truck) {
      hydrated.plate_number = truck.plate_number;
      hydrated.truck_plate_number = truck.plate_number;
      hydrated.make = truck.make;
      hydrated.model = truck.model;
    }
    if (trailer) {
      hydrated.trailer_plate_number = trailer.plate_number;
      hydrated.pallet_capacity = hydrated.pallet_capacity ?? trailer.pallet_capacity;
      hydrated.trailer_type = trailer.trailer_type;
      hydrated.trailer_status = trailer.status;
    }
    if (driver) hydrated.driver_name = driver.name;
  }
  return hydrated;
}

function refreshDashboardSummary() {
  if (!state.data) return;
  const { vehicles = [], drivers = [], fuel_logs: fuelLogs = [], maintenance = [], trips = [] } = state.data;
  if (state.data.user?.role === "dispatcher") {
    const todayLabel = isoDate(new Date());
    state.data.dashboard = {
      total_trips: trips.length,
      today_trips: trips.filter((trip) => String(trip.shipment_date || "").slice(0, 10) === todayLabel).length,
      total_fuel_logs: fuelLogs.length,
      total_maintenance: maintenance.length,
    };
    return;
  }
  state.data.dashboard = {
    total_vehicles: vehicles.length,
    active_drivers: drivers.filter((driver) => driver.status === "active").length,
    assigned_vehicles: vehicles.filter((vehicle) => vehicle.status === "assigned").length,
    total_fuel_spend: fuelLogs.reduce((total, item) => total + Number(item.total_cost || 0), 0),
    total_maintenance: maintenance.reduce((total, item) => total + Number(item.cost || 0), 0),
    recent_trips: trips.length,
  };
}

function upsertResourceRecord(resource, record) {
  if (!state.data || !record) return false;
  const key = collectionKeyForResource(resource);
  const collection = state.data[key];
  if (!Array.isArray(collection)) return false;
  const targetId = record.id == null ? null : String(record.id);
  if (targetId === null) {
    collection.push(record);
    return true;
  }
  const index = collection.findIndex((item) => String(item.id) === targetId);
  if (index >= 0) {
    collection[index] = hydrateResourceRecord(resource, { ...collection[index], ...record });
  } else {
    collection.push(hydrateResourceRecord(resource, record));
  }
  refreshDashboardSummary();
  return true;
}

function removeResourceRecord(resource, recordId) {
  if (!state.data) return false;
  const key = collectionKeyForResource(resource);
  const collection = state.data[key];
  if (!Array.isArray(collection)) return false;
  const targetId = String(recordId);
  const initialLength = collection.length;
  const updated = collection.filter((item) => String(item.id) !== targetId);
  if (updated.length === initialLength) return false;
  state.data[key] = updated;
  refreshDashboardSummary();
  return true;
}

async function api(path, options = {}) {
  const body = options.body && typeof options.body === "object"
    && !(options.body instanceof FormData)
    && !(options.body instanceof URLSearchParams)
    && !(options.body instanceof Blob)
    ? JSON.stringify(options.body)
    : options.body;
  const headers = {
    ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };
  if (["POST", "PUT", "PATCH", "DELETE"].includes(options.method?.toUpperCase())) {
    headers["X-CSRF-Token"] = state.csrfToken;
  }
  const response = await fetch(path, {
    ...options,
    body,
    headers,
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
    }
    const fallback = response.status === 413
      ? "The upload is too large for this server. Choose a smaller image and retry."
      : `Request failed (${response.status})`;
    throw new Error(payload.error || fallback);
  }
  return payload;
}

function renderNotificationItems() {
  const list = document.querySelector("#notification-list");
  if (!list) return;
  const dispatcherFilter = document.querySelector("#notification-dispatcher-filter").value.trim().toLocaleLowerCase();
  const typeFilter = document.querySelector("#notification-type-filter").value;
  const dateFilter = document.querySelector("#notification-date-filter").value;
  const statusFilter = document.querySelector("#notification-status-filter").value;
  const filtered = state.notifications.filter((notification) =>
    (!dispatcherFilter || `${notification.actor_name} ${notification.actor_email}`.toLocaleLowerCase().includes(dispatcherFilter))
    && (!typeFilter || notification.notification_type === typeFilter)
    && (!dateFilter || String(notification.created_at || "").slice(0, 10) === dateFilter)
    && (!statusFilter || (notification.is_read ? "read" : "unread") === statusFilter),
  );
  if (!filtered.length) {
    list.innerHTML = `<p class="notification-empty">${state.notifications.length ? "No notifications match these filters." : "You’re all caught up."}</p>`;
    return;
  }
  list.innerHTML = filtered.map((notification) => {
    const createdAt = new Date(notification.created_at);
    const readableDate = Number.isNaN(createdAt.getTime())
      ? ""
      : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(createdAt);
    return `
      <button class="notification-item ${notification.is_read ? "" : "unread"}" type="button" data-notification-id="${escapeHtml(notification.id)}">
        <span class="notification-item-title">${escapeHtml(notification.title)}</span>
        <span class="notification-item-message">${escapeHtml(notification.message)}</span>
        <span class="notification-item-meta"><span>Record #${escapeHtml(notification.record_id)}</span><time datetime="${escapeHtml(notification.created_at)}">${escapeHtml(readableDate)}</time></span>
      </button>`;
  }).join("");
}

function setUnreadNotificationCount(count) {
  state.unreadNotifications = Number.isFinite(Number(count)) ? Number(count) : 0;
  const badge = document.querySelector("#notification-count");
  const button = document.querySelector("#notification-toggle");
  badge.textContent = state.unreadNotifications > 99 ? "99+" : String(state.unreadNotifications);
  badge.hidden = state.unreadNotifications === 0;
  button.setAttribute(
    "aria-label",
    `Notifications${state.unreadNotifications ? `, ${state.unreadNotifications} unread` : ""}`,
  );
}

async function refreshNotifications(loadList = false) {
  if (notificationFetchInProgress || state.data?.user?.role !== "administrator") return;
  notificationFetchInProgress = true;
  try {
    const result = await api("/api/notifications/unread-count");
    setUnreadNotificationCount(result.unread_count);
    const center = document.querySelector("#notification-center");
    if (loadList || !center.hidden) {
      const listing = await api("/api/notifications");
      state.notifications = listing.notifications || [];
      renderNotificationItems();
    }
    document.querySelector("#notification-error").hidden = true;
  } catch (error) {
    const errorMessage = document.querySelector("#notification-error");
    errorMessage.textContent = error.message || "Could not load notifications.";
    errorMessage.hidden = false;
  } finally {
    notificationFetchInProgress = false;
  }
}

function initializeNotificationPolling() {
  const adminCenter = document.querySelector("#notification-menu-wrap");
  const isAdmin = state.data?.user?.role === "administrator";
  adminCenter.hidden = !isAdmin;
  window.clearInterval(notificationPollTimer);
  if (!isAdmin) return;
  refreshNotifications();
  notificationPollTimer = window.setInterval(() => {
    if (!document.hidden) refreshNotifications();
  }, 12000);
}

async function loadData({ force = false } = {}) {
  if (!force && dataLoadPromise) {
    return dataLoadPromise;
  }
  view.setAttribute("aria-busy", "true");
  dataLoadPromise = (async () => {
    try {
      state.data = await api("/api/bootstrap");
      state.csrfToken = state.data.csrf_token || "";
      const user = state.data.user || {};
      document.querySelector("#signed-in-user").textContent =
        `${user.email || ""}${user.role ? ` · ${user.role}` : ""}`;
      if (user.completed_trip_access_error) {
        showToast(user.completed_trip_access_error, "error");
      }
      registerSessionActivity();
      loadingScreen.hidden = true;
      render();
      if (user.role === "dispatcher") {
        state.dispatch.dashboard.loaded = false;
        loadDispatcherDashboard();
      }
      initializeNotificationPolling();
      return state.data;
    } catch (error) {
      loadingScreen.hidden = true;
      view.innerHTML = `
        <section class="error-card">
          <p class="eyebrow">Connection problem</p>
          <h1>Could not load fleet data</h1>
          <p>${escapeHtml(error.message)}</p>
          <button class="button button-primary" data-action="retry" type="button">Try again</button>
        </section>`;
      return null;
    } finally {
      dataLoadPromise = null;
      view.setAttribute("aria-busy", "false");
    }
  })();
  return dataLoadPromise;
}

function header(eyebrow, title, description = "", action = "") {
  return `
    <div class="page-heading mb-5 flex flex-col items-start justify-between gap-[18px] sm:flex-row sm:items-center">
      <div>
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <h1>${escapeHtml(title)}</h1>
        ${description ? `<p class="page-description">${escapeHtml(description)}</p>` : ""}
      </div>
      <div class="page-heading-actions flex flex-wrap gap-2.5">
        ${action}
        <button class="button button-secondary" data-action="refresh" type="button">↻ Refresh</button>
      </div>
    </div>`;
}

function statCard(label, value, tone, icon, detail = "") {
  return `
    <article class="stat-card flex min-h-[82px] items-center gap-3 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[15px]">
      <div class="stat-icon ${tone} grid size-[41px] shrink-0 place-items-center rounded-[var(--radius-inset)] text-lg" aria-hidden="true">${icon}</div>
      <div class="stat-copy grid min-w-0 gap-[5px]">
        <span class="truncate text-xs text-[var(--muted)]">${escapeHtml(label)}</span>
        <strong class="text-xl font-extrabold tracking-[-0.5px]">${escapeHtml(value)}</strong>
        ${detail ? `<small>${escapeHtml(detail)}</small>` : ""}
      </div>
    </article>`;
}

function tableMarkup(rows, columns, resource, options = {}) {
  if (!rows.length) {
    return `<div class="empty-state"><span aria-hidden="true">⌁</span><strong>${escapeHtml(options.empty || "Nothing here yet")}</strong><small>Records you add will appear here.</small></div>`;
  }
  const selectionHeader = options.selectTrips
    ? '<th class="trip-select-column" scope="col"><span class="sr-only">Select trip</span></th>'
    : "";
  const headings = columns.map(([, label]) => `<th scope="col">${escapeHtml(label)}</th>`).join("");
  const actionHeader = resource ? '<th class="action-column" scope="col">Action</th>' : "";
  const body = rows.map((row) => {
    const selectionCell = options.selectTrips
      ? `<td class="trip-select-column" data-label="Select trip"><input type="checkbox" data-trip-select="${escapeHtml(row.id)}" aria-label="Select trip ${escapeHtml(row.ism_no || row.id)}" ${state.selectedTripIds.has(String(row.id)) ? "checked" : ""} ${state.bulkDeletingTrips ? "disabled" : ""} /></td>`
      : "";
    const cells = columns.map(([key, label, formatter]) => {
      const value = formatter ? formatter(row[key], row) : escapeHtml(row[key] ?? "—");
      return `<td data-label="${escapeHtml(label)}">${value}</td>`;
    }).join("");
    const action = resource
        ? `<td class="action-column" data-label="Action">${options.editTrips ? `<button class="button button-secondary button-small" type="button" data-action="edit-trip-record" data-id="${escapeHtml(row.id)}">Edit</button>` : ""}<button class="icon-button delete-button" type="button" data-action="delete" data-resource="${escapeHtml(resource)}" data-id="${escapeHtml(row.id)}" aria-label="Delete ${escapeHtml(RESOURCE_CONFIG[resource]?.singular || "record")}">×</button></td>`
      : "";
    const rowAttributes = options.rowAction
        ? `tabindex="0" role="button" class="clickable-row" data-action="${escapeHtml(options.rowAction)}" data-id="${escapeHtml(row.id)}" data-record-id="${escapeHtml(row.id)}" aria-label="${escapeHtml(options.rowLabel ? options.rowLabel(row) : `View trip ${row.ism_no || row.id}`)}"`
        : (resource ? `data-record-id="${escapeHtml(row.id)}"` : "");
    return `<tr ${rowAttributes}>${selectionCell}${cells}${action}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table><thead><tr>${selectionHeader}${headings}${actionHeader}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function panel(title, content, link = "") {
  return `
    <section class="panel min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[17px]">
      <div class="panel-heading mb-[14px] flex items-center justify-between gap-[13px]">
        <h2>${escapeHtml(title)}</h2>
        ${link ? `<a class="text-link" href="#${escapeHtml(link)}">View all <span aria-hidden="true">→</span></a>` : ""}
      </div>
      ${content}
    </section>`;
}

function getDashboardDateRange(rangeKey = state.dashboard.range || "month", customStart = state.dashboard.customStart, customEnd = state.dashboard.customEnd) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);

  if (rangeKey === "custom") {
    const hasCustomStart = typeof customStart === "string" && customStart.trim();
    const hasCustomEnd = typeof customEnd === "string" && customEnd.trim();
    if (hasCustomStart || hasCustomEnd) {
      const from = hasCustomStart ? new Date(`${customStart}T00:00:00`) : new Date(end);
      const to = hasCustomEnd ? new Date(`${customEnd}T23:59:59`) : new Date(end);
      if (!Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime())) {
        return { start: from, end: to, label: `${from.toLocaleDateString("en-CA")} – ${to.toLocaleDateString("en-CA")}` };
      }
    }
  }

  if (rangeKey === "today") {
    start.setHours(0, 0, 0, 0);
    return { start, end, label: "Today" };
  }

  if (rangeKey === "week") {
    start.setDate(end.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { start, end, label: "This week" };
  }

  if (rangeKey === "custom") {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    return { start, end, label: "Custom range" };
  }

  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return { start, end, label: "This month" };
}

function dashboardRowMatchesRange(row, dateKeyNames, rangeValue) {
  if (!row || !rangeValue) return true;
  const candidates = dateKeyNames.flatMap((key) => [row?.[key], row?.[key.toLowerCase()]]).filter((value) => value !== null && value !== undefined && value !== "");
  if (!candidates.length) return true;

  const value = candidates.find((candidate) => {
    const parsed = new Date(candidate);
    return !Number.isNaN(parsed.getTime());
  });
  if (!value) return true;

  const date = new Date(value);
  return date >= rangeValue.start && date <= rangeValue.end;
}

function renderDashboard() {
  const data = state.data;
  const summary = data.dashboard || {};
  if (data.user?.role === "dispatcher") {
    return renderDispatcherDashboard(data, summary);
  }

  const vehicles = Array.isArray(data.vehicles) ? data.vehicles : [];
  const trips = Array.isArray(data.trips) ? data.trips : [];
  const maintenance = Array.isArray(data.maintenance) ? data.maintenance : [];
  const assignments = Array.isArray(data.assignments) ? data.assignments : [];
  const fuelLogs = Array.isArray(data.fuel_logs) ? data.fuel_logs : [];
  const dashboardRange = getDashboardDateRange(state.dashboard.range, state.dashboard.customStart, state.dashboard.customEnd);
  const filteredTrips = trips.filter((trip) => dashboardRowMatchesRange(trip, ["shipment_date", "created_at", "updated_at", "date"], dashboardRange));
  const filteredMaintenance = maintenance.filter((record) => dashboardRowMatchesRange(record, ["performed_on", "service_date", "next_service_due", "created_at"], dashboardRange));
  const filteredFuelLogs = fuelLogs.filter((record) => dashboardRowMatchesRange(record, ["date", "created_at", "recorded_at"], dashboardRange));

  const totalVehicles = Number(summary.total_vehicles ?? vehicles.length ?? 0);
  const activeDrivers = Number(summary.active_drivers ?? 0);
  const assignedVehicles = Number(summary.assigned_vehicles ?? 0);
  const fleetUtilization = totalVehicles > 0
    ? Math.round((assignedVehicles / totalVehicles) * 100)
    : 0;
  const totalTrips = Number(summary.total_trips ?? summary.recent_trips ?? filteredTrips.length ?? 0);
  const fuelExpenses = Number(summary.total_fuel_spend ?? summary.fuel_expenses ?? filteredFuelLogs.reduce((total, item) => total + Number(item.total_cost || 0), 0));
  const maintenanceExpenses = Number(summary.total_maintenance ?? filteredMaintenance.reduce((total, item) => total + Number(item.cost || 0), 0));
  const totalRevenue = Number(summary.total_trip_revenue ?? filteredTrips.reduce((total, trip) => total + Number(trip.trip_revenue ?? trip.route_rate ?? trip.truck_route_rate ?? 0), 0));

  const operatingVehicles = vehicles.filter((vehicle) => {
    const status = String(vehicle?.status || "").toLowerCase();
    return status === "active" || status === "assigned";
  }).length;
  const availableVehicles = vehicles.filter((vehicle) => String(vehicle?.status || "").toLowerCase() === "available").length;
  const underMaintenance = vehicles.filter((vehicle) => String(vehicle?.status || "").toLowerCase() === "maintenance").length;
  const pendingDispatches = filteredTrips.filter((trip) => {
    const status = String(trip?.status || "").toLowerCase();
    return ["pending", "scheduled", "queued", "assigned", "in_transit", "dispatch"].includes(status);
  }).length;
  const completedTrips = filteredTrips.filter((trip) => {
    const status = String(trip?.status || "").toLowerCase();
    return ["completed", "delivered", "finished", "closed"].includes(status);
  }).length;

  const overdueMaintenance = filteredMaintenance.filter((item) => {
    const dateValue = item?.performed_on || item?.service_date || item?.next_service_due;
    if (!dateValue) return false;
    const then = new Date(dateValue);
    if (Number.isNaN(then.getTime())) return false;
    const ageMs = Date.now() - then.getTime();
    return ageMs > 90 * 24 * 60 * 60 * 1000;
  }).length || underMaintenance;

  const currentPeriod = dashboardRange.label;
  const rangeButtons = [
    ["today", "Today"],
    ["week", "This week"],
    ["month", "This month"],
    ["custom", "Custom"],
  ];
  const activeRange = state.dashboard.range || "month";
  const quickActions = `
    <div class="fleet-quick-actions">
      <button class="button button-primary button-small" type="button" data-action="dashboard-quick-action" data-target="completed-trips">Add Completed Trip</button>
      <button class="button button-secondary button-small" type="button" data-action="dashboard-quick-action" data-target="trips">Create Dispatch</button>
      <button class="button button-secondary button-small" type="button" data-action="dashboard-quick-action" data-target="vehicles">Add Vehicle</button>
      <button class="button button-secondary button-small" type="button" data-action="dashboard-quick-action" data-target="trip-reports">Generate Trip Report</button>
    </div>`;
  const customRangeMarkup = state.dashboard.range === "custom" ? `
    <div class="dashboard-custom-range" aria-label="Custom date range">
      <label>
        <span>From</span>
        <input type="date" value="${escapeHtml(state.dashboard.customStart || "")}" data-dashboard-date="start" />
      </label>
      <label>
        <span>To</span>
        <input type="date" value="${escapeHtml(state.dashboard.customEnd || "")}" data-dashboard-date="end" />
      </label>
      <button class="button button-secondary button-small" type="button" data-action="dashboard-custom-range-apply">Apply</button>
    </div>` : "";

  const operationalOverview = [
    ["Operating vehicles", formatNumber(operatingVehicles), "Active fleet", "yellow", "▣"],
    ["Available vehicles", formatNumber(availableVehicles), "Ready for dispatch", "green", "△"],
    ["Under maintenance", formatNumber(underMaintenance), "Needs attention", "orange", "⚙"],
    ["Pending dispatches", formatNumber(pendingDispatches), "Queued movement", "blue", "↦"],
    ["Completed trips", formatNumber(completedTrips || totalTrips), "Latest results", "success", "✓"],
    ["Overdue maintenance", formatNumber(overdueMaintenance), "Action required", "danger", "!"],
  ];

  return `
    ${header("OPERATIONS", "Fleet overview", `Current reporting period · ${currentPeriod}`, `
      <div class="dashboard-toolbar">
        <div class="date-range-pills" aria-label="Date range selector">
          ${rangeButtons.map(([value, label]) => `
            <button class="date-range-pill ${activeRange === value ? "active" : ""}" type="button" data-action="dashboard-range" data-range="${escapeHtml(value)}">${escapeHtml(label)}</button>
          `).join("")}
        </div>
        ${quickActions}
      </div>
      ${customRangeMarkup}
    `)}
    <div class="stats-grid stats-grid-wide">
      ${statCard("Total vehicles", formatNumber(totalVehicles), "yellow", "▰")}
      ${statCard("Active drivers", formatNumber(activeDrivers), "green", "♙")}
      ${statCard("Assigned vehicles", formatNumber(assignedVehicles), "blue", "⇄")}
      ${statCard("Fleet utilization", `${fleetUtilization}%`, "orange", "◔")}
      ${statCard("Total trips", formatNumber(totalTrips), "purple", "⌁")}
      ${statCard("Fuel expenses", formatCurrency(fuelExpenses), "warning", "◉")}
      ${statCard("Maintenance expenses", formatCurrency(maintenanceExpenses), "danger", "⚙")}
      ${statCard("Total trip revenue", formatCurrency(totalRevenue), "success", "₱")}
    </div>
    <section class="panel fleet-overview-panel min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[17px]">
      <div class="panel-heading mb-[14px] flex items-center justify-between gap-[13px]">
        <h2>Operational overview</h2>
      </div>
      <div class="status-grid">
        ${operationalOverview.map(([label, value, hint, tone, icon]) => `
          <button class="status-tile ${tone}" type="button" data-action="dashboard-status-card" data-target="${label.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "")}">
            <span class="status-tile-icon" aria-hidden="true">${icon}</span>
            <span class="status-tile-copy">
              <strong>${escapeHtml(value)}</strong>
              <small>${escapeHtml(label)}</small>
            </span>
            <em>${escapeHtml(hint)}</em>
          </button>
        `).join("")}
      </div>
    </section>
    <div class="dashboard-grid">
      ${panel("Trucks", tableMarkup(data.vehicles.slice(0, 5), [
        ["plate_number", "Truck plate"],
        ["make", "Make"],
        ["model", "Model"],
        ["status", "Status", statusBadge],
      ], null, { empty: "No trucks registered" }), "vehicles")}
      ${panel("Recent trips", tableMarkup(data.trips.slice(-5), [
        ["trip_count", "Trip Count", tripCountCell],
        ["origin", "Origin"],
        ["destination", "Destination"],
        ["plate_number", "Plate no"],
        ["driver_name", "Driver"],
        ["shipment_date", "Shipment date"],
      ], null, { empty: "No trips recorded", rowAction: "trip-details" }), "trips")}
      ${panel("Vehicle assignments", tableMarkup(assignments.slice(0, 5), RESOURCE_CONFIG.assignments.columns, null, { empty: "No assignments yet" }), "assignments")}
      ${panel("Maintenance", tableMarkup(maintenance.slice(0, 5), RESOURCE_CONFIG.maintenance.columns, null, { empty: "No maintenance records" }), "maintenance")}
    </div>
    ${tripDetailsDialogMarkup()}`;
}

async function loadDispatcherDashboard({ force = false } = {}) {
  const dashboard = state.dispatch.dashboard;
  if (state.data?.user?.role !== "dispatcher"
      || dashboard.loading
      || (dashboard.loaded && !force)) return;

  const requestId = ++dashboard.requestId;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);
  dashboard.loading = true;
  dashboard.error = "";
  try {
    const requests = [
      api("/api/dispatch/movements?queue=arrivals&page=1&page_size=5", {
        signal: controller.signal,
      }),
      api("/api/dispatch/movements?queue=departures&page=1&page_size=5", {
        signal: controller.signal,
      }),
      api("/api/dispatch/locations", { signal: controller.signal }),
    ];
    const [arrivals, departures, locationResult] = await Promise.all(requests);
    if (requestId !== dashboard.requestId) return;
    dashboard.arrivals = arrivals.movements || [];
    dashboard.arrivalsTotal = Number(arrivals.total || 0);
    dashboard.departures = departures.movements || [];
    dashboard.departuresTotal = Number(departures.total || 0);
    dashboard.locations = (locationResult.locations || []).filter(
      (location) => location.can_depart || location.can_arrive,
    );
    dashboard.loaded = true;
  } catch (error) {
    if (requestId === dashboard.requestId) {
      dashboard.error = controller.signal.aborted
        ? "Dispatch data did not load within 20 seconds. Check your connection and retry."
        : error.message || "Could not load your dispatch dashboard.";
    }
  } finally {
    window.clearTimeout(timeoutId);
    if (requestId === dashboard.requestId) {
      dashboard.loading = false;
      if (state.page === "dashboard") render();
    }
  }
}

function renderDispatcherDashboard(data, summary) {
  const dashboard = state.dispatch.dashboard;
  const locations = dashboard.locations;
  const assignedLocationText = locations.length
    ? locations.map((location) => `${location.name} (${location.id})`).join(", ")
    : dashboard.loaded ? "No active location assignment" : "Loading assigned locations…";
  const operationalDate = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "full",
    timeZone: "Asia/Manila",
  }).format(new Date());
  const queueCard = (label, total, tab, description) => `
    <button class="dispatcher-summary-card" type="button" data-action="dispatcher-open-queue" data-tab="${tab}">
      <span>${escapeHtml(label)}</span>
      <strong>${dashboard.loaded ? formatNumber(total) : "—"}</strong>
      <small>${escapeHtml(dashboard.loaded ? description : "Loading authorized queue…")}</small>
    </button>`;
  const priorityContent = !dashboard.loaded && !dashboard.error
    ? '<div class="dispatcher-dashboard-state" role="status">Loading arrival tasks…</div>'
    : dashboard.error && !dashboard.loaded
      ? `<div class="dispatcher-dashboard-state dispatcher-dashboard-error" role="alert">
          <p>${escapeHtml(dashboard.error)}</p>
          <button class="button button-secondary" type="button" data-action="dispatcher-dashboard-retry">Retry</button>
        </div>`
      : dashboard.arrivals.length
        ? `<div class="dispatch-movement-list dispatcher-arrival-list">
            ${dashboard.arrivals.map((movement) => dispatchMovementCard(movement, "arrivals")).join("")}
          </div>
          ${dashboard.arrivalsTotal > dashboard.arrivals.length
            ? '<button class="button button-secondary dispatcher-view-all" type="button" data-action="dispatcher-open-queue" data-tab="arrivals">View all pending arrivals</button>'
            : ""}`
        : '<div class="dispatcher-dashboard-state"><strong>No pending arrivals</strong><span>New receiving tasks will appear here.</span></div>';

  return `
    <section class="dispatcher-dashboard">
      <header class="dispatcher-welcome">
        <div>
          <p class="eyebrow">DISPATCHER WORKSPACE</p>
          <h1>Good ${new Date().getHours() < 12 ? "morning" : "day"}, ${escapeHtml(data.user?.full_name || data.user?.email || "Dispatcher")}</h1>
          <p class="dispatcher-date">${escapeHtml(operationalDate)}</p>
        </div>
        <div class="dispatcher-location" aria-live="polite">
          <span class="dispatcher-location-label">Assigned location${locations.length === 1 ? "" : "s"}</span>
          <strong>${escapeHtml(assignedLocationText)}</strong>
        </div>
      </header>

      <nav class="dispatcher-quick-actions" aria-label="Dispatch shortcuts">
        <a class="button button-primary dispatcher-primary-action" href="/dispatcher/add-trip">Record Departure</a>
        <button class="button button-secondary dispatcher-secondary-action" type="button"
          data-action="dispatcher-open-queue" data-tab="arrivals">Open Pending Arrivals</button>
      </nav>

      <section aria-labelledby="dispatcher-summary-title">
        <div class="dispatcher-section-heading">
          <div><p class="eyebrow">TODAY AT A GLANCE</p><h2 id="dispatcher-summary-title">Operational queues</h2></div>
        </div>
        <div class="dispatcher-summary-grid">
          ${queueCard("Pending arrivals", dashboard.arrivalsTotal, "arrivals", "Receiving locations you can access")}
          ${queueCard("Open outbound movements", dashboard.departuresTotal, "departures", "Open movements at departure locations")}
          <article class="dispatcher-summary-card dispatcher-summary-static">
            <span>Trip records today</span>
            <strong>${formatNumber(summary.today_trips)}</strong>
            <small>Trip records dated today for your account</small>
          </article>
        </div>
        <p class="dispatcher-queue-note">Queue totals reflect your location permissions. A movement may appear in both queues when your account is authorized at both locations.</p>
      </section>

      <div class="dispatcher-queues-grid">
        <section class="dispatcher-priority-panel" aria-labelledby="dispatcher-priority-title">
          <div class="dispatcher-section-heading">
            <div><p class="eyebrow">PRIORITY ACTIONS</p><h2 id="dispatcher-priority-title">Arrivals to handle</h2></div>
            <button class="button button-secondary button-small" type="button" data-action="dispatcher-dashboard-retry">Refresh</button>
          </div>
          ${priorityContent}
        </section>

        <section class="dispatcher-active-panel" aria-labelledby="dispatcher-active-title">
          <div class="dispatcher-section-heading">
            <div><p class="eyebrow">IN TRANSIT</p><h2 id="dispatcher-active-title">Open outbound movements</h2></div>
            <button class="text-button" type="button" data-action="dispatcher-open-queue" data-tab="departures">View outbound queue →</button>
          </div>
          ${!dashboard.loaded && !dashboard.error
            ? '<div class="dispatcher-dashboard-state" role="status">Loading active movements…</div>'
            : dashboard.departures.length
              ? `<div class="dispatch-movement-list dispatcher-active-list">
                  ${dashboard.departures.slice(0, 3).map((movement) => dispatchMovementCard(movement, "departures")).join("")}
                </div>`
              : dashboard.error && !dashboard.loaded
                ? ""
                : '<div class="dispatcher-dashboard-state"><strong>No open outbound movements</strong><span>Movements created from your assigned locations will appear here.</span></div>'}
        </section>
      </div>

      <details class="dispatcher-records">
        <summary>My other records</summary>
        <div class="dashboard-grid">
          ${panel("My trip records", tableMarkup(data.trips.slice(0, 5), [
            ["ism_no", "ISM no"],
            ["origin", "Origin"],
            ["destination", "Destination"],
            ["shipment_date", "Shipment date"],
          ], null, { empty: "No trip records", rowAction: "trip-details" }), "trips")}
          ${panel("My fuel logs", tableMarkup(data.fuel_logs.slice(0, 5), RESOURCE_CONFIG.fuel.columns, null, { empty: "No fuel logs recorded" }), "fuel")}
          ${panel("My maintenance", tableMarkup(data.maintenance.slice(0, 5), RESOURCE_CONFIG.maintenance.columns, null, { empty: "No maintenance records" }), "maintenance")}
        </div>
      </details>
      ${tripDetailsDialogMarkup()}
    </section>`;
}

function optionMarkup(type, idPrefix = "field") {
  const records = type === "vehicle" || type === "truck"
    ? state.data.vehicles
    : type === "trailer" ? state.data.trailers || [] : state.data.drivers;
  const allowed = records.filter((record) => {
    if (type === "truck") {
      const eligible = ["active", "available", "assigned"].includes(record.status);
      return eligible || (idPrefix === "trip-edit-field"
        && String(record.id) === String(state.editingTrip?.truck_id || state.editingTrip?.vehicle_id));
    }
    if (type === "trailer") {
      const eligible = record.status === "active"
        && Number.isInteger(Number(record.pallet_capacity))
        && Number(record.pallet_capacity) > 0;
      return eligible || (idPrefix === "trip-edit-field"
        && String(record.id) === String(state.editingTrip?.trailer_id || ""));
    }
    return true;
  });
  const label = type === "vehicle" || type === "truck"
    ? (record) => `${record.plate_number} · ${record.make} ${record.model}`
    : type === "trailer"
      ? (record) => `${record.plate_number} · ${record.pallet_capacity} pallets${record.status === "active" ? "" : ` · ${record.status}`}`
      : (record) => record.name;
  const options = allowed.map((record) => `<option value="${escapeHtml(record.id)}">${escapeHtml(label(record))}</option>`).join("");
  const noun = type === "truck" ? "a truck" : type === "trailer" ? "a trailer" : type === "vehicle" ? "a vehicle" : "a driver";
  return `<option value="">Select ${noun}</option>${options}`;
}

function routeOptionsMarkup(originCode, selected = "") {
  const routes = state.data.truck_routes || [];
  const destinations = routes.filter((route) =>
    route.active !== false
      && route.origin_code === originCode
      && route.destination_code !== originCode,
  );
  return `<option value="">${originCode ? "Select a destination" : "Select an origin first"}</option>${destinations.map((route) =>
    `<option value="${escapeHtml(route.destination_code)}" ${route.destination_code === selected ? "selected" : ""}>${escapeHtml(route.destination_name)} (${escapeHtml(route.destination_code)})</option>`,
  ).join("")}`;
}

function tripRouteRate(form) {
  const origin = form.elements.namedItem("origin")?.value || "";
  const destination = form.elements.namedItem("destination")?.value || "";
  const trailerId = form.elements.namedItem("trailer_id")?.value || "";
  const route = (state.data.truck_routes || []).find((item) =>
    item.active !== false
      && item.origin_code === origin
      && item.destination_code === destination,
  );
  const trailer = (state.data.trailers || []).find((item) => String(item.id) === String(trailerId));
  const capacity = Number(trailer?.pallet_capacity);
  const rateRecord = route && [50, 46, 36].includes(capacity)
    ? (state.data.truck_route_rates || []).find((item) =>
    item.active !== false && (item.route_id != null
        ? String(item.route_id) === String(route.id) && Number(item.pallet_capacity) === capacity
        : item.origin_code === origin && item.destination_code === destination
        && Number(item.pallet_capacity) === capacity),
    )
    : null;
  return {
    route,
    capacity: [50, 46, 36].includes(capacity) ? capacity : null,
    rate: rateRecord?.hauling_rate ?? null,
    configured: Boolean(route && rateRecord && rateRecord.hauling_rate !== null
      && rateRecord.hauling_rate !== undefined),
  };
}

function tripRateFieldsChanged(form) {
  if (!form.classList.contains("trip-edit-form")) return true;
  return form.elements.namedItem("origin")?.value !== form.dataset.originalOrigin
    || form.elements.namedItem("destination")?.value !== form.dataset.originalDestination
    || form.elements.namedItem("trailer_id")?.value !== form.dataset.originalTrailerId;
}

function refreshTripRouteSummary(form) {
  const summary = form.querySelector(".trip-route-summary");
  if (!summary) return;
  const useSaved = form.classList.contains("trip-edit-form") && !tripRateFieldsChanged(form);
  let route;
  let capacity;
  let rate;
  let configured;
  let pair;
  let routeNumber;
  if (useSaved) {
    routeNumber = form.dataset.savedRouteNumber || "";
    pair = form.dataset.savedRoutePair || "";
    capacity = form.dataset.savedPalletCapacity || "";
    rate = form.dataset.savedTruckRate || "";
    configured = rate !== "";
  } else {
    const resolved = tripRouteRate(form);
    route = resolved.route;
    capacity = resolved.capacity;
    rate = resolved.rate;
    configured = resolved.configured;
    pair = route?.route_pair || "";
    routeNumber = route?.route_number || "";
  }
  const noLocation = !form.elements.namedItem("origin")?.value
    || !form.elements.namedItem("destination")?.value;
  summary.innerHTML = `
    <div><span>Route No.</span><strong>${escapeHtml(routeNumber || "—")}</strong></div>
    <div><span>Route Pair</span><strong>${escapeHtml(pair || "—")}</strong></div>
    <div><span>Pallet Capacity</span><strong>${capacity ? `${escapeHtml(capacity)} pallets` : "Unknown"}</strong></div>
    <div><span>Trip Rate</span><strong>${configured ? escapeHtml(formatCurrency(rate)) : "Rate not configured"}</strong></div>`;
  summary.setAttribute("aria-label", noLocation
    ? "Route information. Select an origin, destination, and vehicle."
    : "Resolved route information");
  const submit = form.querySelector('button[type="submit"]');
  if (!submit) return;
  const validityNeeded = !useSaved && !configured;
  const missingOptions = form.classList.contains("record-form")
    && (!state.data.vehicles.some((item) => ["active", "available", "assigned"].includes(item.status))
    || !(state.data.trailers || []).some((item) =>
      item.status === "active" && Number(item.pallet_capacity) > 0)
    || !state.data.drivers.length);
  submit.disabled = validityNeeded || missingOptions;
}

function refreshTripDestinationOptions(form) {
  const origin = form.elements.namedItem("origin");
  const destination = form.elements.namedItem("destination");
  if (!origin || !destination) return;
  const selected = destination.value;
  const options = routeOptionsMarkup(origin.value, selected);
  destination.innerHTML = options;
  destination.disabled = !origin.value;
  const preserveLegacySelection = form.classList.contains("trip-edit-form")
    && origin.value === form.dataset.originalOrigin
    && selected === form.dataset.originalDestination
    && selected !== "";
  if (preserveLegacySelection && ![...destination.options].some((option) => option.value === selected)) {
    destination.insertAdjacentHTML(
      "beforeend",
      `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} (saved, route not configured)</option>`,
    );
  }
  if (selected && ![...destination.options].some((option) => option.value === selected)) {
    destination.value = "";
  }
  refreshTripRouteSummary(form);
}

function fieldMarkup(field, idPrefix = "field") {
  const required = field.required ? "required" : "";
  const min = field.min !== undefined ? `min="${escapeHtml(field.min)}"` : "";
  const step = field.step ? `step="${escapeHtml(field.step)}"` : "";
  const value = field.value !== undefined ? `value="${escapeHtml(field.value)}"` : "";
  const id = `${idPrefix}-${field.name}`;
  let control;
  if (field.type === "select") {
    control = `<select id="${id}" name="${field.name}" ${required}>${field.options.map(([key, label]) => `<option value="${escapeHtml(key)}">${escapeHtml(label)}</option>`).join("")}</select>`;
  } else if (field.type === "origin") {
    const routes = state.data.truck_routes || [];
    const origins = [...new Map(routes
      .filter((route) => route.active !== false)
      .map((route) => [route.origin_code, route.origin_name])).entries()];
    control = `<select id="${id}" name="${field.name}" ${required}><option value="">Select an origin</option>${origins.map(([code, name]) =>
      `<option value="${escapeHtml(code)}">${escapeHtml(name)} (${escapeHtml(code)})</option>`,
    ).join("")}</select>`;
  } else if (field.type === "destination") {
    control = `<select id="${id}" name="${field.name}" ${required} disabled>${routeOptionsMarkup("")}</select>`;
  } else if (field.type === "file") {
    control = `<input id="${id}" name="${field.name}" type="file" accept="${escapeHtml(field.accept)}" ${idPrefix === "trip-wizard-field" ? 'capture="environment"' : ""} /><small class="field-hint">JPG, PNG, or WEBP image</small>`;
  } else if (["vehicle", "truck", "trailer", "driver"].includes(field.type)) {
    const records = field.type === "vehicle" || field.type === "truck"
      ? state.data.vehicles
      : field.type === "trailer" ? state.data.trailers || [] : state.data.drivers;
    const hasOptions = records.length > 0;
    const hasEligibleOptions = field.type === "trailer"
      ? records.some((record) => record.status === "active" && Number(record.pallet_capacity) > 0)
        || (idPrefix === "trip-edit-field" && Boolean(state.editingTrip?.trailer_id))
      : hasOptions;
    const hint = !hasEligibleOptions
      ? `<small class="field-hint">${field.type === "trailer" && hasOptions
        ? "Set pallet capacity for an active trailer before assigning it to a trip."
        : `Add an active ${field.type} first.`}</small>`
      : "";
    control = `<select id="${id}" name="${field.name}" ${required} ${hasEligibleOptions ? "" : "disabled"}>${optionMarkup(field.type, idPrefix)}</select>${hint}`;
  } else if (field.type === "textarea") {
    control = `<textarea id="${id}" name="${field.name}" rows="3" ${required}></textarea>`;
  } else {
    const inputType = field.type === "currency" || field.type === "fuel_allocation"
      ? "number"
      : field.type || "text";
    control = `<input id="${id}" name="${field.name}" type="${escapeHtml(inputType)}" ${min} ${step} ${value} ${required} />`;
  }
  return `<label class="form-field" for="${id}"><span>${escapeHtml(field.label)}${field.required ? " *" : ""}</span>${control}</label>`;
}

function filterRows(rows, columns) {
  const term = state.search.trim().toLocaleLowerCase();
  if (!term) return rows;
  return rows.filter((row) => columns.some(([key]) => String(row[key] ?? "").toLocaleLowerCase().includes(term)));
}

const TRIP_HISTORY_COLUMNS = [
  ["trip_count", "Trip Count", (value) => value != null ? formatNumber(value) : "—"],
  ["ism_no", "ISM No"],
  ["shipment_date", "Shipment date"],
  ["origin", "Route", (origin, trip) =>
    `${escapeHtml(origin || "—")} → ${escapeHtml(trip.destination || "—")}`],
  ["truck_plate_number", "Truck"],
  ["trailer_plate_number", "Trailer"],
  ["driver_name", "Driver"],
];

function groupedTripMarkup(rows, config) {
  const groupOptions = [
    ["driver_name", "Driver"],
    ["truck_plate_number", "Truck"],
    ["origin", "Origin"],
    ["destination", "Destination"],
  ];
  const selectedGroup = groupOptions.find(([key]) => key === state.tripsGroupBy);
  if (!selectedGroup) {
    return tableMarkup(
      rows,
      TRIP_HISTORY_COLUMNS,
      state.data.user?.role === "dispatcher" ? null : config.api,
      {
        empty: "No trip records",
        rowAction: "trip-details",
        selectTrips: state.data.user?.role !== "dispatcher",
      },
    );
  }

  const [groupKey, groupLabel] = selectedGroup;
  const groups = new Map();
  for (const trip of rows) {
    const value = String(trip[groupKey] || `Unassigned ${groupLabel.toLowerCase()}`);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(trip);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right, undefined, { sensitivity: "base" }))
    .map(([groupName, trips]) => `
      <section class="trip-group" aria-label="${escapeHtml(groupLabel)}: ${escapeHtml(groupName)}">
        <div class="trip-group-heading">
          <h3>${escapeHtml(groupName)}</h3>
          <span class="record-count">${formatNumber(trips.length)} ${trips.length === 1 ? "trip" : "trips"}</span>
        </div>
        ${tableMarkup(
          trips,
          TRIP_HISTORY_COLUMNS,
          state.data.user?.role === "dispatcher" ? null : config.api,
          {
            empty: "No trip records",
            rowAction: "trip-details",
            selectTrips: state.data.user?.role !== "dispatcher",
          },
        )}
      </section>`)
    .join("") || `<p class="trip-empty">No trip records</p>`;
}

function tripDetailsDialogMarkup() {
  return `
    <dialog class="record-dialog trip-details-dialog" aria-labelledby="trip-details-title">
      <div class="dialog-header">
        <div><p class="eyebrow">TRIP DETAILS</p><h2 id="trip-details-title">Trip</h2></div>
        <button class="icon-button dialog-close" data-action="close-trip-details" type="button" aria-label="Close trip details">×</button>
      </div>
      <div class="trip-details-content"></div>
    </dialog>`;
}

const TRIP_HISTORY_FIELDS = [
  ["ism_no", "ISM No"],
  ["shipment_date", "Shipment date"],
  ["time_in", "Time in"],
  ["time_out", "Time out"],
  ["origin", "Origin"],
  ["destination", "Destination"],
  ["truck_id", "Truck"],
  ["trailer_id", "Trailer"],
  ["driver_id", "Driver"],
  ["load_details", "Load"],
  ["trip_fuel", "Trip/Fuel"],
  ["notes", "Notes"],
  ["route", "Route"],
  ["route_number", "Route No."],
  ["route_pair", "Route pair"],
  ["pallet_capacity", "Pallet capacity"],
  ["trip_classification", "Trip type"],
  ["driver_allowance", "Driver allowance"],
  ["truck_route_rate", "Truck hauling rate"],
  ["trip_rate_review_required", "Rate review required"],
  ["manifest_object_path", "Load manifest image"],
];

function tripHistoryValue(field, value) {
  if (field === "manifest_object_path") return value ? "Attached" : "Not attached";
  if (value === null || value === undefined || value === "") return "—";
  if (field === "vehicle_id") {
    const vehicle = state.data.vehicles.find((item) => String(item.id) === String(value));
    return vehicle ? `${vehicle.plate_number} · ${vehicle.make} ${vehicle.model}` : value;
  }
  if (field === "truck_id") {
    const truck = state.data.vehicles.find((item) => String(item.id) === String(value));
    return truck ? `${truck.plate_number} · ${truck.make} ${truck.model}` : value;
  }
  if (field === "trailer_id") {
    const trailer = (state.data.trailers || []).find((item) => String(item.id) === String(value));
    return trailer ? `${trailer.plate_number} · ${trailer.pallet_capacity} pallets` : value;
  }
  if (field === "driver_id") {
    const driver = state.data.drivers.find((item) => String(item.id) === String(value));
    return driver ? driver.name : value;
  }
  return value;
}

function renderTripHistory(entries) {
  if (!entries.length) return "<p>No edits recorded yet.</p>";
  return `<ol class="trip-history-list">${entries.map((entry) => {
    const changes = TRIP_HISTORY_FIELDS
      .filter(([field]) => JSON.stringify(entry.old_values?.[field]) !== JSON.stringify(entry.new_values?.[field]))
      .map(([field, label]) => `
        <li>
          <strong>${escapeHtml(label)}</strong>
          <span>${escapeHtml(tripHistoryValue(field, entry.old_values?.[field]))} → ${escapeHtml(tripHistoryValue(field, entry.new_values?.[field]))}</span>
        </li>`)
      .join("");
    const editedAt = new Date(entry.edited_at);
    const dateLabel = Number.isNaN(editedAt.getTime()) ? entry.edited_at : editedAt.toLocaleString();
    return `<li class="trip-history-entry">
      <div class="trip-history-meta">
        <strong>${escapeHtml(entry.edited_by_email || (entry.edited_by ? `User ${entry.edited_by}` : "Unknown user"))}</strong>
        <time>${escapeHtml(dateLabel)}</time>
      </div>
      <ul>${changes || "<li>Trip updated.</li>"}</ul>
    </li>`;
  }).join("")}</ol>`;
}

async function loadTripEditHistory(tripId, container) {
  try {
    const result = await api(`/api/trips/${encodeURIComponent(tripId)}/history`);
    if (container.isConnected) container.innerHTML = renderTripHistory(result.history || []);
  } catch (error) {
    if (container.isConnected) {
      container.innerHTML = `<p class="dialog-error" role="alert">${escapeHtml(error.message || "Could not load edit history.")}</p>`;
    }
  }
}

function closeAllDialogs() {
  document.querySelectorAll("dialog[open]").forEach((dialog) => {
    dialog.close();
  });
}

function openFleetAssetEditor(assetType, assetId) {
  const config = assetType === "trailer" ? RESOURCE_CONFIG.trailers : RESOURCE_CONFIG.vehicles;
  const collection = assetType === "trailer" ? state.data.trailers || [] : state.data.vehicles;
  const record = collection.find((item) => String(item.id) === String(assetId));
  const dialog = view.querySelector(".fleet-edit-dialog");
  if (!record || !dialog) return;
  const form = dialog.querySelector(".fleet-edit-form");
  form.dataset.assetType = assetType;
  form.dataset.assetId = String(assetId);
  dialog.querySelector("#fleet-edit-title").textContent =
    `Edit ${assetType === "trailer" ? "trailer" : "truck"} ${record.plate_number}`;
  form.querySelector(".dialog-fields").innerHTML = config.fields.map((field) =>
    fieldMarkup(field, "fleet-edit-field"),
  ).join("");
  for (const field of config.fields) {
    const control = form.elements.namedItem(field.name);
    if (control) control.value = record[field.name] ?? "";
  }
  form.querySelector(".dialog-error").hidden = true;
  closeAllDialogs();
  if (!dialog.open) dialog.showModal();
}

function openFleetAssetDetails(assetId) {
  const trailer = (state.data.trailers || []).find((item) => String(item.id) === String(assetId));
  const dialog = view.querySelector(".trailer-details-dialog");
  if (!trailer || !dialog) return;
  dialog.dataset.trailerId = String(trailer.id);
  dialog.querySelector("#trailer-details-title").textContent =
    trailer.plate_number ? `Trailer ${trailer.plate_number}` : `Trailer #${trailer.id}`;
  const details = [
    ["Trailer ID", trailer.id],
    ["Plate number", trailer.plate_number],
    ["Pallet capacity", trailer.pallet_capacity ? `${trailer.pallet_capacity} pallets` : "Not set — review required"],
    ["Year model", trailer.year_model],
    ["Make/model", trailer.make_model],
    ["MV file number", trailer.mv_file_no],
    ["Engine number", trailer.engine_no],
    ["Chassis number", trailer.chassis_no],
    ["Trailer type", trailer.trailer_type],
    ["Status", trailer.status],
    ["Capacity review", trailer.capacity_review_required ? "Needed" : "Complete"],
    ["Remarks", trailer.remarks],
  ];
  dialog.querySelector(".trailer-details-content").innerHTML = details.map(([label, value]) => {
    const placeholderValue = typeof value === "string" && /^(0|n\/?a|null)$/i.test(value.trim());
    const displayValue = placeholderValue ? "Not provided" : value ?? "—";
    const renderedValue = label === "Status"
      ? statusBadge(displayValue)
      : label === "Capacity review"
        ? `<span class="badge ${trailer.capacity_review_required ? "badge-maintenance" : "badge-active"}">${escapeHtml(displayValue)}</span>`
        : escapeHtml(displayValue);
    return `
      <div class="trip-detail-item">
        <dt>${escapeHtml(label)}</dt>
        <dd>${renderedValue}</dd>
      </div>`;
  }).join("");
  closeAllDialogs();
  if (!dialog.open) dialog.showModal();
}

function editTrailerFromDetails() {
  const dialog = view.querySelector(".trailer-details-dialog");
  const trailerId = dialog?.dataset.trailerId;
  if (!trailerId) return;
  dialog.close();
  openFleetAssetEditor("trailer", trailerId);
}

function deleteTrailerFromDetails() {
  const dialog = view.querySelector(".trailer-details-dialog");
  const trailerId = dialog?.dataset.trailerId;
  if (!trailerId) return;
  const button = document.createElement("button");
  button.dataset.resource = "trailers";
  button.dataset.id = trailerId;
  deleteRecord(button);
}

async function updateFleetAsset(form) {
  if (!form.reportValidity()) return;
  const assetType = form.dataset.assetType;
  const config = assetType === "trailer" ? RESOURCE_CONFIG.trailers : RESOURCE_CONFIG.vehicles;
  const payload = Object.fromEntries(new FormData(form).entries());
  for (const field of config.fields) {
    if (field.type === "number") {
      payload[field.name] = payload[field.name] === "" ? null : Number(payload[field.name]);
    } else if (payload[field.name] === "") {
      payload[field.name] = null;
    }
  }
  const button = form.querySelector('button[type="submit"]');
  const error = form.querySelector(".dialog-error");
  button.disabled = true;
  error.hidden = true;
  try {
    const result = await api(`/api/${config.api}/${encodeURIComponent(form.dataset.assetId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    const record = result?.data || { ...payload, id: form.dataset.assetId };
    upsertResourceRecord(config.api, record);
    view.querySelector(".fleet-edit-dialog")?.close();
    showToast(`${assetType === "trailer" ? "Trailer" : "Truck"} updated.`);
    render();
  } catch (updateError) {
    error.textContent = updateError.message || "Could not update this fleet record.";
    error.hidden = false;
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

const TRIP_WIZARD_STEPS = [
  { title: "Trip Details" },
  { title: "Driver and Vehicle Assignment" },
  { title: "Load Information" },
  { title: "Fuel Details" },
  { title: "Review Trip" },
];

function wizardFieldsMarkup(config, names) {
  return names.map((name) => {
    const field = config.fields.find((item) => item.name === name);
    return field ? fieldMarkup(field, "trip-wizard-field") : "";
  }).join("");
}

function tripCreationWizardMarkup(config, needsReferences, standalone = false) {
  const steps = TRIP_WIZARD_STEPS.map((step, index) => `
    <li class="trip-wizard-progress-item">
      <button class="trip-wizard-progress-step" type="button" data-action="trip-wizard-go-step"
        data-step="${index}" aria-label="Step ${index + 1}: ${escapeHtml(step.title)}">
        <span class="trip-wizard-step-number">${index + 1}</span>
        <span class="trip-wizard-step-name">${escapeHtml(step.title)}</span>
      </button>
    </li>`).join("");
  const loadType = fieldMarkup({
    name: "load_type",
    label: "Load type",
    type: "select",
    options: [["", "Select load type"], ["Full", "Full"], ["Empty", "Empty"]],
  }, "trip-wizard-field");
  const fuelFields = wizardFieldsMarkup(config, [
    "fuel_allocation", "actual_fuel_expense", "invoice_image", "fuel_remarks",
  ]);
  const cancelLabel = standalone ? "Back to Trips" : "Cancel";
  const wrapper = standalone
    ? `<section class="trip-wizard-page" aria-labelledby="trip-wizard-title">`
    : `<dialog class="record-dialog trip-wizard-dialog" aria-labelledby="trip-wizard-title">`;
  const closeTag = standalone ? "</section>" : "</dialog>";
  const closeButton = standalone
    ? `<a class="button button-secondary trip-wizard-cancel" href="/#trips" data-action="trip-wizard-cancel">${cancelLabel}</a>`
    : `<button class="icon-button dialog-close" data-action="trip-wizard-cancel" type="button" aria-label="Cancel trip creation">×</button>`;

  return `
    ${wrapper}
      ${standalone ? `<div class="page-heading"><div><p class="eyebrow">DISPATCHER</p><h1 id="trip-wizard-title">Add New Trip</h1><p class="page-description">Create a shipment record, confirm its route and rate, then save the trip and any supporting document.</p></div><a class="button button-secondary" href="#trips">Back to Trips</a></div>` : `<div class="dialog-header"><div><p class="eyebrow">NEW TRIP · STEP <span data-wizard-current-step>1</span> OF ${TRIP_WIZARD_STEPS.length}</p><h2 id="trip-wizard-title">Trip Details</h2></div>${closeButton}</div>`}
      <form class="trip-wizard-form" data-form="trips" novalidate>
        <div class="trip-wizard-content">
          <div class="trip-wizard-progress-wrap">
            <progress class="trip-wizard-progress-bar" max="${TRIP_WIZARD_STEPS.length}" value="1" aria-label="Trip creation progress"></progress>
            <ol class="trip-wizard-progress">${steps}</ol>
          </div>
          <section class="trip-wizard-step" data-step="0" aria-labelledby="trip-wizard-step-title-0">
            <h3 id="trip-wizard-step-title-0" tabindex="-1">Trip Details</h3>
            <p class="trip-wizard-instruction">Enter the shipment date, route, and trip reference.</p>
            <div class="dialog-fields">${wizardFieldsMarkup(config, ["shipment_date", "origin", "destination", "ism_no", "time_in", "time_out"])}</div>
            <section class="trip-route-summary trip-wizard-route-summary" aria-live="polite" aria-label="Detected route information"></section>
            <p class="trip-wizard-field-error" data-wizard-route-error role="alert" hidden></p>
          </section>
          <section class="trip-wizard-step" data-step="1" aria-labelledby="trip-wizard-step-title-1" hidden>
            <h3 id="trip-wizard-step-title-1" tabindex="-1">Driver and Vehicle Assignment</h3>
            <p class="trip-wizard-instruction">Select an eligible truck, configured trailer, and driver.</p>
            <div class="dialog-fields">${wizardFieldsMarkup(config, ["driver_id", "truck_id", "trailer_id"])}</div>
            <section class="trip-wizard-selection-summary" aria-live="polite"></section>
            <section class="trip-route-summary trip-wizard-assignment-route-summary" aria-live="polite" aria-label="Route rate and trailer capacity"></section>
            <p class="trip-wizard-field-error" data-wizard-assignment-error role="alert" hidden></p>
          </section>
          <section class="trip-wizard-step" data-step="2" aria-labelledby="trip-wizard-step-title-2" hidden>
            <h3 id="trip-wizard-step-title-2" tabindex="-1">Load Information</h3>
            <p class="trip-wizard-instruction">Record the load in the existing trip details field and attach documentation if available.</p>
            <div class="dialog-fields">
              ${loadType}
              ${wizardFieldsMarkup(config, ["load_details", "trip_fuel", "notes", "manifest_image"])}
            </div>
            <p class="trip-wizard-field-hint">Load type is recorded with the existing load details.</p>
            <div class="trip-wizard-image-preview" data-image-preview="manifest_image" hidden>
              <img alt="Selected load manifest preview" />
            </div>
          </section>
          <section class="trip-wizard-step" data-step="3" aria-labelledby="trip-wizard-step-title-3" hidden>
            <h3 id="trip-wizard-step-title-3" tabindex="-1">Fuel Details</h3>
            <p class="trip-wizard-instruction">Allocation is a monetary value in Philippine pesos. Liters are only shown when a quantity is recorded.</p>
            <div class="trip-wizard-route-card" aria-live="polite"></div>
            <div class="dialog-fields">${fuelFields}</div>
            <p class="trip-wizard-field-hint">Fuel allocation and actual expense are stored separately. Fuel entries and invoice images are optional under the current workflow.</p>
            <div class="trip-wizard-image-preview" data-image-preview="invoice_image" hidden>
              <img alt="Selected fuel invoice preview" />
            </div>
          </section>
          <section class="trip-wizard-step" data-step="4" aria-labelledby="trip-wizard-step-title-4" hidden>
            <h3 id="trip-wizard-step-title-4" tabindex="-1">Review Trip</h3>
            <p class="trip-wizard-instruction">Check each section. Use Edit to return to a step without losing your entries.</p>
            <div class="trip-wizard-review"></div>
            <p class="trip-wizard-save-error" role="alert" hidden></p>
          </section>
          <p class="dialog-error trip-wizard-error" role="alert" hidden></p>
          <div class="trip-wizard-actions">
            <button class="button button-secondary trip-wizard-back" data-action="trip-wizard-back" type="button" hidden>Back</button>
            <button class="button button-secondary trip-wizard-cancel" data-action="trip-wizard-cancel" type="button">${cancelLabel}</button>
            <button class="button button-secondary trip-wizard-continue" data-action="trip-wizard-continue" type="button">Continue</button>
            <button class="button button-primary trip-wizard-submit" data-action="trip-wizard-submit" type="button" hidden ${needsReferences ? "disabled" : ""}>Confirm and Save Trip</button>
          </div>
        </div>
      </form>
    ${closeTag}`;
}

function tripWizardForm() {
  return view.querySelector(".trip-wizard-form");
}

function tripWizardRecord(form, name) {
  const id = form.elements.namedItem(name)?.value;
  const collection = name === "driver_id"
    ? state.data.drivers
    : name === "truck_id" ? state.data.vehicles : state.data.trailers || [];
  return collection.find((record) => String(record.id) === String(id));
}

function tripWizardRoute(form) {
  const origin = form.elements.namedItem("origin")?.value;
  const destination = form.elements.namedItem("destination")?.value;
  return (state.data.truck_routes || []).find((route) =>
    route.active !== false
      && route.origin_code === origin
      && route.destination_code === destination,
  );
}

function tripWizardRouteSummaryMarkup(form, includeRate) {
  const route = tripWizardRoute(form);
  const allocation = route?.fuel_allocation;
  const resolved = tripRouteRate(form);
  return `
    <div><span>Route No.</span><strong>${escapeHtml(route?.route_number || "—")}</strong></div>
    <div><span>Route</span><strong>${escapeHtml(route?.route_pair || (route ? `${route.origin_name} → ${route.destination_name}` : "No matching route"))}</strong></div>
    <div><span>Trailer capacity</span><strong>${escapeHtml(resolved.capacity ? `${resolved.capacity} pallets` : "Select a configured trailer")}</strong></div>
    <div><span>Trip rate</span><strong>${includeRate && resolved.configured ? escapeHtml(formatCurrency(resolved.rate)) : includeRate ? "Rate not configured" : route ? "Determined by trailer capacity" : "No valid route"}</strong></div>
    ${allocation != null ? `<div><span>Fuel allocation</span><strong>${escapeHtml(formatCurrency(allocation))}</strong></div>` : ""}`;
}

function tripWizardImagePreview(form, fieldName) {
  const file = form.elements.namedItem(fieldName)?.files?.[0];
  const preview = form.querySelector(`[data-image-preview="${fieldName}"]`);
  if (!preview) return "";
  if (!file) {
    preview.hidden = true;
    return "";
  }
  return escapeHtml(state.tripWizard.objectUrls[fieldName] || "");
}

function tripWizardReviewMarkup(form) {
  const value = (name) => form.elements.namedItem(name)?.value || "";
  const route = tripWizardRoute(form);
  const resolved = tripRouteRate(form);
  const driver = tripWizardRecord(form, "driver_id");
  const truck = tripWizardRecord(form, "truck_id");
  const trailer = tripWizardRecord(form, "trailer_id");
  const allocation = value("fuel_allocation");
  const actualExpense = value("actual_fuel_expense");
  const section = (step, title, rows, image = "") => `
    <section class="trip-wizard-review-section">
      <div class="trip-wizard-review-heading"><h4>${escapeHtml(title)}</h4><button class="button button-secondary button-small" type="button" data-action="trip-wizard-go-step" data-step="${step}">Edit</button></div>
      <dl>${rows.map(([label, content]) => `<div><dt>${escapeHtml(label)}</dt><dd>${content || "—"}</dd></div>`).join("")}</dl>
      ${image}
    </section>`;
  const imageMarkup = (src, alt, emptyText) => src
    ? `<img class="trip-wizard-review-image" src="${src}" alt="${escapeHtml(alt)}" />`
    : `<p class="trip-wizard-review-note">${escapeHtml(emptyText)}</p>`;
  const imageLinkMarkup = (fieldName, alt, emptyText) => {
    const file = form.elements.namedItem(fieldName)?.files?.[0];
    return file ? imageMarkup(
      tripWizardImagePreview(form, fieldName),
      alt,
      emptyText,
    ) : `<p class="trip-wizard-review-note">${escapeHtml(emptyText)}</p>`;
  };
  return `
    ${section(0, "Trip Details", [
      ["Date", escapeHtml(value("shipment_date"))],
      ["Time in", escapeHtml(value("time_in"))],
      ["Time out", escapeHtml(value("time_out"))],
      ["Origin", escapeHtml(route?.origin_name || value("origin"))],
      ["Destination", escapeHtml(route?.destination_name || value("destination"))],
      ["Route number", escapeHtml(route?.route_number || "—")],
      ["ISM / reference", escapeHtml(value("ism_no"))],
      ["Trip rate", resolved.configured ? escapeHtml(formatCurrency(resolved.rate)) : "Rate not configured"],
    ])}
    ${section(1, "Driver and Vehicles", [
      ["Driver", escapeHtml(driver?.name || "—")],
      ["Truck", escapeHtml(truck ? `${truck.plate_number} · ${truck.make} ${truck.model}` : "—")],
      ["Trailer", escapeHtml(trailer?.plate_number || "—")],
      ["Trailer pallet capacity", escapeHtml(trailer?.pallet_capacity ? `${trailer.pallet_capacity} pallets` : "Unknown")],
    ])}
    ${section(2, "Load Information", [
      ["Load type", escapeHtml(value("load_type"))],
      ["Load details", escapeHtml(value("load_details"))],
      ["Trip/Fuel", escapeHtml(value("trip_fuel"))],
      ["Notes", escapeHtml(value("notes"))],
    ], imageLinkMarkup("manifest_image", "Selected load manifest", "No manifest image selected."))}
    ${section(3, "Fuel Allocation", [
      ["Selected route", escapeHtml(route ? `${route.origin_name} → ${route.destination_name}` : "—")],
      ["Configured allocation", route?.fuel_allocation == null ? "Not configured" : escapeHtml(formatCurrency(route.fuel_allocation))],
      ["Fuel allocation amount", allocation ? escapeHtml(formatCurrency(allocation)) : "Not entered"],
      ["Actual fuel expenditure", actualExpense ? escapeHtml(formatCurrency(actualExpense)) : "Not entered"],
      ["Fuel remarks", escapeHtml(value("fuel_remarks"))],
    ], imageLinkMarkup("invoice_image", "Selected fuel invoice", "No fuel invoice selected."))}`;
}

function updateTripWizard(form) {
  const step = state.tripWizard.step;
  const current = TRIP_WIZARD_STEPS[step];
  form.querySelectorAll(".trip-wizard-step").forEach((panel, index) => {
    panel.hidden = index !== step;
  });
  const dialog = form.closest(".trip-wizard-dialog");
  if (dialog) {
    const stepMarker = dialog.querySelector("[data-wizard-current-step]");
    const title = dialog.querySelector("#trip-wizard-title");
    if (stepMarker) stepMarker.textContent = String(step + 1);
    if (title) title.textContent = current.title;
  }
  const isStandalonePage = window.location.pathname === "/dispatcher/add-trip";
  if (isStandalonePage) {
    const title = form.closest(".trip-wizard-page")?.querySelector("#trip-wizard-title");
    if (title) title.textContent = current.title;
  }
  form.querySelector(".trip-wizard-progress-bar").value = step + 1;
  form.querySelectorAll(".trip-wizard-progress-step").forEach((button, index) => {
    button.classList.toggle("is-complete", index < step);
    button.classList.toggle("is-current", index === step);
    if (index === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
    button.disabled = index >= step;
  });
  if (state.tripWizard.createdTripId) lockTripWizardForm(form);
  else form.querySelectorAll("input, select, textarea").forEach((control) => {
    control.disabled = false;
  });
  form.querySelector(".trip-wizard-back").hidden = step === 0;
  form.querySelector(".trip-wizard-continue").hidden = step === TRIP_WIZARD_STEPS.length - 1;
  form.querySelector(".trip-wizard-submit").hidden = step !== TRIP_WIZARD_STEPS.length - 1;
  form.querySelector(".trip-wizard-error").hidden = true;
  form.querySelector(".trip-wizard-route-summary").innerHTML =
    tripWizardRouteSummaryMarkup(form, false);
  form.querySelector(".trip-wizard-assignment-route-summary").innerHTML =
    tripWizardRouteSummaryMarkup(form, true);
  form.querySelector(".trip-wizard-selection-summary").innerHTML =
    tripWizardAssignmentSummaryMarkup(form);
  const route = tripWizardRoute(form);
  form.querySelector(".trip-wizard-route-card").innerHTML = route
    ? `<strong>${escapeHtml(route.origin_name)} → ${escapeHtml(route.destination_name)}</strong><span>Route ${escapeHtml(route.route_number)}${route.fuel_allocation == null ? "" : ` · configured fuel allocation ${escapeHtml(formatCurrency(route.fuel_allocation))}`}</span>`
    : `<span class="trip-wizard-route-warning">Choose a valid origin and destination to see route allocation.</span>`;
  if (step === 3) applyTripWizardFuelAllocation(form);
  if (step === 4) {
    form.querySelector(".trip-wizard-review").innerHTML = tripWizardReviewMarkup(form);
  }
}

function tripWizardAssignmentSummaryMarkup(form) {
  const driver = tripWizardRecord(form, "driver_id");
  const truck = tripWizardRecord(form, "truck_id");
  const trailer = tripWizardRecord(form, "trailer_id");
  const items = [
    ["Driver", driver?.name || "Not selected"],
    ["Truck", truck ? `${truck.plate_number} · ${truck.make} ${truck.model}` : "Not selected"],
    ["Trailer", trailer ? `${trailer.plate_number} · ${trailer.pallet_capacity || "Unknown"} pallets` : "Not selected"],
  ];
  return `<dl>${items.map(([label, detail]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(detail)}</dd></div>`).join("")}</dl>`;
}

function applyTripWizardFuelAllocation(form) {
  const input = form.elements.namedItem("fuel_allocation");
  const route = tripWizardRoute(form);
  if (!input) return;
  if (route?.fuel_allocation !== null && route?.fuel_allocation !== undefined) {
    input.value = String(route.fuel_allocation);
    input.readOnly = true;
    input.dataset.configuredAllocation = "true";
    input.removeAttribute("aria-invalid");
  } else {
    if (input.dataset.configuredAllocation === "true") input.value = "";
    input.readOnly = false;
    delete input.dataset.configuredAllocation;
  }
}

function tripWizardStepValid(form, step) {
  const panel = form.querySelector(`.trip-wizard-step[data-step="${step}"]`);
  const customError = form.querySelector(step === 0
    ? "[data-wizard-route-error]"
    : "[data-wizard-assignment-error]");
  if (customError) {
    customError.hidden = true;
    customError.textContent = "";
  }
  const controls = [...panel.querySelectorAll("input, select, textarea")];
  for (const control of controls) {
    if (control.type === "file" && control.files?.[0]) {
      const file = control.files[0];
      const supportedMimeType = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
      const supportedExtension = !file.type && /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!supportedMimeType && !supportedExtension) {
        control.setCustomValidity("Choose a JPG, PNG, or WEBP image.");
        control.reportValidity();
        return false;
      }
      if (file.size > 10 * 1024 * 1024) {
        control.setCustomValidity("Image files must be 10 MB or smaller.");
        control.reportValidity();
        return false;
      }
      control.setCustomValidity("");
    }
    if (!control.reportValidity()) return false;
  }
  if (step === 0 && !tripWizardRoute(form)) {
    const error = form.querySelector("[data-wizard-route-error]");
    error.textContent = "No configured route matches these locations. Choose a valid origin and destination.";
    error.hidden = false;
    return false;
  }
  if (step === 1) {
    const truck = tripWizardRecord(form, "truck_id");
    const trailer = tripWizardRecord(form, "trailer_id");
    const resolved = tripRouteRate(form);
    const assignmentError = form.querySelector("[data-wizard-assignment-error]");
    const issue = !truck || !["active", "available", "assigned"].includes(truck.status)
      ? "Choose an available truck."
      : !trailer || trailer.status !== "active" || Number(trailer.pallet_capacity) <= 0
        ? "Choose an active trailer with a configured pallet capacity."
        : !resolved.configured ? "No trip rate is configured for this route and trailer capacity."
          : "";
    if (issue) {
      assignmentError.textContent = issue;
      assignmentError.hidden = false;
      return false;
    }
  }
  return true;
}

function tripWizardAdvance(form) {
  const step = state.tripWizard.step;
  if (!tripWizardStepValid(form, step)) return;
  state.tripWizard.step = Math.min(step + 1, TRIP_WIZARD_STEPS.length - 1);
  updateTripWizard(form);
  form.querySelector(`.trip-wizard-step[data-step="${state.tripWizard.step}"] h3`)?.focus();
}

function resetTripWizard(form) {
  Object.values(state.tripWizard.objectUrls).forEach((url) => URL.revokeObjectURL(url));
  form.reset();
  form.querySelectorAll("input, select, textarea").forEach((control) => {
    control.disabled = false;
    control.setCustomValidity("");
  });
  form.querySelectorAll(".trip-wizard-image-preview").forEach((preview) => {
    preview.hidden = true;
    preview.querySelector("img").removeAttribute("src");
  });
  const dateControl = form.elements.namedItem("shipment_date");
  if (dateControl) dateControl.value = isoDate(new Date());
  state.tripWizard = {
    step: 0,
    dirty: false,
    createdTripId: null,
    manifestUploaded: false,
    invoiceUploaded: false,
    objectUrls: {},
    submitting: false,
  };
  refreshTripDestinationOptions(form);
  updateTripWizard(form);
}

function lockTripWizardForm(form) {
  form.querySelectorAll("input, select, textarea").forEach((control) => {
    if (control.type !== "file") {
      control.disabled = true;
      return;
    }
    const uploaded = control.name === "manifest_image"
      ? state.tripWizard.manifestUploaded
      : state.tripWizard.invoiceUploaded;
    control.disabled = uploaded;
  });
}

function tireQueryKey() {
  const {
    items, summary, total, loading, error, requestedKey, warning_percent, ...filters
  } = state.tires;
  return JSON.stringify(filters);
}

async function loadTireMonitoring() {
  const key = tireQueryKey();
  state.tires.requestedKey = key;
  state.tires.loading = true;
  state.tires.error = "";
  if (state.page === "tires") render();
  const params = new URLSearchParams();
  for (const keyName of [
    "search", "asset_type", "asset_id", "status", "date_from", "date_to",
    "lifespan_min", "lifespan_max", "condition", "sort_by", "sort_dir",
  ]) {
    if (state.tires[keyName]) params.set(keyName, state.tires[keyName]);
  }
  params.set("page", String(state.tires.page));
  params.set("page_size", String(state.tires.page_size));
  try {
    const result = await api(`/api/tires?${params.toString()}`);
    if (key !== tireQueryKey() || state.page !== "tires") return;
    state.tires.items = result.data || [];
    state.tires.summary = result.summary || {};
    state.tires.total = Number(result.total || 0);
    state.tires.warning_percent = Number(result.warning_percent ?? 20);
  } catch (error) {
    if (key !== tireQueryKey() || state.page !== "tires") return;
    state.tires.error = error.message || "Could not load tire records.";
  } finally {
    if (key === state.tires.requestedKey) {
      state.tires.loading = false;
      if (state.page === "tires") render();
    }
  }
}

function tireLifeMarkup(row) {
  if (row.remaining_lifespan_pct === null || row.remaining_lifespan_pct === undefined
      || row.remaining_lifespan_pct === "") return "N/A";
  const value = Number(row.remaining_lifespan_pct);
  if (!Number.isFinite(value)) return "N/A";
  const percent = Math.max(0, Math.min(100, value));
  const warning = percent <= state.tires.warning_percent;
  return `<span class="tire-life ${warning ? "is-warning" : ""}">
    <span class="tire-life-track" role="progressbar" aria-label="Remaining tire lifespan"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent.toFixed(1)}">
      <span style="width:${percent}%"></span>
    </span><strong>${percent.toFixed(1)}%</strong></span>`;
}

function tireStatusBadge(status) {
  const label = status === "installed" ? "Installed" : status === "replaced" ? "Replaced" : "Removed";
  return `<span class="badge badge-${escapeHtml(status)}">${label}</span>`;
}

function tireMonitoringTable() {
  const labels = [
    "Reference No.", "Brand", "Size", "Type", "Serial No.", "Supplier",
    "Date Installed", "Date Replaced", "Life Span (%)", "Reason", "Remarks", "Plate Number",
  ];
  const records = state.tires.items;
  if (state.tires.loading) {
    return '<div class="empty-state" role="status"><strong>Loading tire records…</strong></div>';
  }
  if (state.tires.error) {
    return `<div class="error-card tire-error"><p class="eyebrow">TIRE RECORDS</p><h2>Could not load tire data</h2><p>${escapeHtml(state.tires.error)}</p><button class="button button-primary" data-action="tire-retry" type="button">Try again</button></div>`;
  }
  if (!records.length) {
    return '<div class="empty-state"><span aria-hidden="true">◉</span><strong>No tire records match these filters</strong><small>Add a tire or adjust the filters.</small></div>';
  }
  return `<div class="table-wrap tire-table-wrap"><table class="tire-table">
    <thead><tr>${labels.map((label) => `<th scope="col">${escapeHtml(label)}</th>`).join("")}<th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
    <tbody>${records.map((row) => {
      const rowValues = [
        row.reference_no, row.brand, row.size, row.tire_type, row.serial_no,
        row.supplier, row.date_installed, row.date_replaced || "—",
      ];
      return `<tr>
        ${rowValues.map((value, index) => `<td data-label="${labels[index]}">${escapeHtml(value || "—")}</td>`).join("")}
        <td data-label="Life Span (%)">${tireLifeMarkup(row)}</td>
        <td data-label="Reason"><span class="tire-cell-detail" title="${escapeHtml(row.reason || "")}">${escapeHtml(row.reason || "—")}</span></td>
        <td data-label="Remarks"><span class="tire-cell-detail" title="${escapeHtml(row.remarks || "")}">${escapeHtml(row.remarks || "—")}</span></td>
        <td data-label="Plate Number"><strong>${escapeHtml(row.plate_number || "—")}</strong><small class="tire-asset-type">${escapeHtml(row.asset_type || "")}</small></td>
        <td data-label="Status">${tireStatusBadge(row.status)}</td>
        <td data-label="Actions" class="tire-actions">
          <button class="button button-secondary button-small" type="button" data-action="tire-view" data-id="${escapeHtml(row.id)}">View</button>
          ${state.data.user?.role === "administrator" ? `
            <button class="button button-secondary button-small" type="button" data-action="tire-edit" data-id="${escapeHtml(row.id)}">Edit</button>
            ${row.status === "installed" ? `<button class="button button-secondary button-small" type="button" data-action="tire-replace" data-id="${escapeHtml(row.id)}">Replace</button><button class="button button-secondary button-small tire-remove-button" type="button" data-action="tire-remove" data-id="${escapeHtml(row.id)}">Remove</button>` : ""}
          ` : ""}
        </td>
      </tr>`;
    }).join("")}</tbody>
  </table></div>`;
}

function updateTireAssetOptions(form) {
  const assetType = form.elements.namedItem("asset_type")?.value;
  const select = form.elements.namedItem("asset_id");
  if (!select) return;
  const records = assetType === "truck"
    ? state.data.vehicles || []
    : assetType === "trailer" ? state.data.trailers || [] : [];
  select.innerHTML = `<option value="">${records.length ? "Select a plate number" : "No matching assets available"}</option>${records.map((record) =>
    `<option value="${escapeHtml(assetType)}:${escapeHtml(record.id)}">${escapeHtml(record.plate_number)}</option>`,
  ).join("")}`;
  select.disabled = records.length === 0;
}

function tireFormField(name, label, type = "text", value = "", options = {}) {
  const id = `tire-${options.form || "record"}-${name}`;
  const required = options.required ? "required" : "";
  const min = options.min !== undefined ? `min="${escapeHtml(options.min)}"` : "";
  const max = options.max !== undefined ? `max="${escapeHtml(options.max)}"` : "";
  const step = options.step ? `step="${escapeHtml(options.step)}"` : "";
  const placeholder = options.placeholder ? `placeholder="${escapeHtml(options.placeholder)}"` : "";
  if (type === "textarea") {
    return `<label class="form-field" for="${id}"><span>${escapeHtml(label)}${options.required ? " *" : ""}</span><textarea id="${id}" name="${name}" rows="3" ${required}>${escapeHtml(value)}</textarea></label>`;
  }
  return `<label class="form-field" for="${id}"><span>${escapeHtml(label)}${options.required ? " *" : ""}</span><input id="${id}" name="${name}" type="${type}" value="${escapeHtml(value)}" ${min} ${max} ${step} ${placeholder} ${required} /></label>`;
}

function tireRecordFormMarkup(mode, row = {}) {
  const isReplace = mode === "replace";
  const isEdit = mode === "edit";
  const formId = isReplace ? "tire-replace-form" : isEdit ? "tire-edit-form" : "tire-record-form";
  const title = isReplace ? "Replace tire" : isEdit ? "Edit tire details" : "Add tire record";
  const fields = [];
  if (!isEdit) {
    if (!isReplace) {
      fields.push(`<label class="form-field" for="tire-record-asset-type"><span>Asset Type *</span><select id="tire-record-asset-type" name="asset_type" required><option value="">Select asset type</option><option value="truck">Truck</option><option value="trailer">Trailer</option></select></label>`);
      fields.push(`<label class="form-field" for="tire-record-asset_id"><span>Plate Number *</span><select id="tire-record-asset_id" name="asset_id" required><option value="">Select asset type first</option></select></label>`);
    } else {
      fields.push(`<label class="form-field" for="tire-replace-plate"><span>Assigned asset</span><input id="tire-replace-plate" value="${escapeHtml(`${row.plate_number || "—"} · ${capitalize(row.asset_type || "")}`)}" readonly /></label>`);
      fields.push(tireFormField("date_replaced", "Replacement Date", "date", businessToday, { required: true, form: "replace" }));
      fields.push(tireFormField("reason", "Replacement Reason", "text", "", { required: true, form: "replace" }));
    }
  }
  fields.push(tireFormField("brand", "Brand", "text", isReplace ? row.brand : row.brand || "", { required: true, form: isReplace ? "replace" : isEdit ? "edit" : "record" }));
  fields.push(tireFormField("size", "Size", "text", row.size || "", { required: true, placeholder: "e.g. 11R22.5", form: isReplace ? "replace" : isEdit ? "edit" : "record" }));
  fields.push(tireFormField("tire_type", "Type", "text", row.tire_type || "", { required: true, placeholder: "Steer, drive, trailer…", form: isReplace ? "replace" : isEdit ? "edit" : "record" }));
  fields.push(tireFormField(
    "serial_no",
    "Serial No. (optional)",
    "text",
    isEdit ? row.serial_no || "" : "",
    { form: isReplace ? "replace" : isEdit ? "edit" : "record" },
  ));
  fields.push(tireFormField("supplier", "Supplier", "text", row.supplier || "", { form: isReplace ? "replace" : isEdit ? "edit" : "record" }));
  if (isEdit) {
    fields.push(`<div class="tire-edit-assignment"><strong>Assigned asset</strong><span>${escapeHtml(row.plate_number || "—")} · ${escapeHtml(capitalize(row.asset_type || ""))}</span><small>Installed ${escapeHtml(row.date_installed || "—")}; assignment and installation history cannot be edited.</small></div>`);
  } else if (!isReplace) {
    fields.push(tireFormField("date_installed", "Date Installed", "date", businessToday, { required: true, form: "record" }));
  }
  fields.push(tireFormField(
    "remaining_lifespan_pct",
    "Life Span (%)",
    "number",
    isReplace ? 100 : (row.remaining_lifespan_pct ?? 100),
    { required: true, min: 0, max: 100, step: "0.1", form: isReplace ? "replace" : isEdit ? "edit" : "record" },
  ));
  if (isEdit && row.reason) fields.push(tireFormField("reason", "Reason", "text", row.reason, { form: "edit" }));
  fields.push(tireFormField("remarks", "Remarks", "textarea", row.remarks || "", { form: isReplace ? "replace" : isEdit ? "edit" : "record" }));
  return `<div class="dialog-header"><div><p class="eyebrow">TIRE MONITORING</p><h2 id="tire-dialog-title">${title}</h2></div><button class="icon-button dialog-close" data-action="close-tire-dialog" type="button" aria-label="Close tire form">×</button></div>
    <form class="dialog-form tire-record-form" id="${formId}" data-tire-id="${escapeHtml(row.id || "")}">
      <div class="dialog-fields">${fields.join("")}</div>
      ${isReplace ? '<p class="field-hint">The replaced tire remains in the history, and the new tire is assigned to the same asset.</p>' : ""}
      <p class="field-hint">Life span is the recorded remaining-life percentage; inspect tread and tire condition physically.</p>
      <p class="dialog-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="button button-secondary" data-action="close-tire-dialog" type="button">Cancel</button><button class="button button-primary" type="submit">${isReplace ? "Confirm replacement" : isEdit ? "Save changes" : "Save tire"}</button></div>
    </form>`;
}

function renderTireMonitoring() {
  const tires = state.tires;
  const summary = tires.summary || {};
  const summaryValue = (key) => tires.summary
    ? formatNumber(summary[key] || 0)
    : "—";
  const admin = state.data.user?.role === "administrator";
  const selectedType = tires.asset_type;
  const assets = selectedType === "truck" ? state.data.vehicles || []
    : selectedType === "trailer" ? state.data.trailers || [] : [];
  const maxPage = Math.max(1, Math.ceil(tires.total / tires.page_size));
  return `
    ${header("FUEL & MAINTENANCE", "Tire Monitoring Sheet", "Track truck and trailer tire assignments, replacement history, and estimated remaining service life.", `<button class="button button-secondary" data-action="tire-export" type="button" ${tires.loading ? "disabled" : ""}>Export Excel</button><button class="button button-primary" data-action="tire-add" type="button" ${tires.loading ? "disabled" : ""}><span aria-hidden="true">＋</span> Add Tire</button>`)}
    <section class="tire-monitoring-page">
      <div class="stats-grid tire-summary-grid">
        ${statCard("Total Tire Records", summaryValue("total_records"), "blue", "◉")}
        ${statCard("Currently Installed", summaryValue("installed_tires"), "green", "✓")}
        ${statCard("Near End of Lifespan", summaryValue("near_end_tires"), "pink", "⌁", `At or below ${tires.warning_percent}% remaining`)}
        ${statCard("Replaced Tires", summaryValue("replaced_tires"), "sky", "↻")}
      </div>
      <section class="panel records-panel tire-records-panel">
        <div class="panel-heading records-heading">
          <div><p class="eyebrow">TIRE HISTORY</p><h2>Records</h2></div>
          <span class="record-count">${formatNumber(tires.total)} ${tires.total === 1 ? "record" : "records"}</span>
        </div>
        <form class="tire-filters" id="tire-filter-form">
          <label class="search-box tire-search"><span class="sr-only">Search tires</span><span aria-hidden="true">⌕</span><input type="search" id="tire-search" name="search" placeholder="Reference, brand, size, serial, supplier…" value="${escapeHtml(tires.search)}" /></label>
          <label class="form-field"><span>Asset Type</span><select name="asset_type" data-tire-filter><option value="">All assets</option><option value="truck" ${selectedType === "truck" ? "selected" : ""}>Truck</option><option value="trailer" ${selectedType === "trailer" ? "selected" : ""}>Trailer</option></select></label>
          <label class="form-field"><span>Plate Number</span><select name="asset_id" data-tire-filter ${selectedType ? "" : "disabled"}><option value="">All plates</option>${assets.map((asset) => `<option value="${escapeHtml(asset.id)}" ${String(asset.id) === tires.asset_id ? "selected" : ""}>${escapeHtml(asset.plate_number)}</option>`).join("")}</select></label>
          <label class="form-field"><span>Tire Status</span><select name="status" data-tire-filter><option value="">All statuses</option><option value="installed" ${tires.status === "installed" ? "selected" : ""}>Installed</option><option value="replaced" ${tires.status === "replaced" ? "selected" : ""}>Replaced</option><option value="removed" ${tires.status === "removed" ? "selected" : ""}>Removed</option></select></label>
          <label class="form-field"><span>Installed From</span><input type="date" name="date_from" value="${escapeHtml(tires.date_from)}" data-tire-filter /></label>
          <label class="form-field"><span>Installed To</span><input type="date" name="date_to" value="${escapeHtml(tires.date_to)}" data-tire-filter /></label>
          <label class="form-field"><span>Life Span Min (%)</span><input type="number" name="lifespan_min" min="0" max="100" value="${escapeHtml(tires.lifespan_min)}" data-tire-filter /></label>
          <label class="form-field"><span>Life Span Max (%)</span><input type="number" name="lifespan_max" min="0" max="100" value="${escapeHtml(tires.lifespan_max)}" data-tire-filter /></label>
          <label class="form-field"><span>Condition</span><select name="condition" data-tire-filter><option value="">Any condition</option><option value="near_end" ${tires.condition === "near_end" ? "selected" : ""}>Near end (≤ ${tires.warning_percent}%)</option><option value="above_warning" ${tires.condition === "above_warning" ? "selected" : ""}>Above warning level</option></select></label>
          <label class="form-field"><span>Sort By</span><select name="sort_by" data-tire-filter><option value="date_installed" ${tires.sort_by === "date_installed" ? "selected" : ""}>Installation date</option><option value="lifespan" ${tires.sort_by === "lifespan" ? "selected" : ""}>Lifespan</option><option value="brand" ${tires.sort_by === "brand" ? "selected" : ""}>Brand</option><option value="plate" ${tires.sort_by === "plate" ? "selected" : ""}>Plate number</option></select></label>
          <label class="form-field"><span>Sort Direction</span><select name="sort_dir" data-tire-filter><option value="desc" ${tires.sort_dir === "desc" ? "selected" : ""}>Descending</option><option value="asc" ${tires.sort_dir === "asc" ? "selected" : ""}>Ascending</option></select></label>
          <button class="button button-secondary button-small tire-reset-button" type="button" data-action="tire-reset">Reset filters</button>
        </form>
        ${tireMonitoringTable()}
        <div class="tire-pagination" aria-label="Tire record pages">
          <span>Page ${tires.page} of ${maxPage} · ${formatNumber(tires.total)} records</span>
          <div><button class="button button-secondary button-small" type="button" data-action="tire-page" data-page="${tires.page - 1}" ${tires.page <= 1 || tires.loading ? "disabled" : ""}>Previous</button><button class="button button-secondary button-small" type="button" data-action="tire-page" data-page="${tires.page + 1}" ${tires.page >= maxPage || tires.loading ? "disabled" : ""}>Next</button></div>
        </div>
      </section>
      <p class="tire-lifespan-note">Life Span (%) is the recorded estimate of remaining tire life. New tires default to 100%; update the percentage after inspections or service. It does not replace physical tread inspection.</p>
      <dialog class="record-dialog tire-dialog" id="tire-dialog" aria-labelledby="tire-dialog-title"><div id="tire-dialog-content"></div></dialog>
    </section>`;
}

function tireDialogContent(markup, focusSelector = "input, select, textarea") {
  const dialog = view.querySelector("#tire-dialog");
  const content = view.querySelector("#tire-dialog-content");
  if (!dialog || !content) return null;
  content.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  content.querySelector(focusSelector)?.focus();
  return dialog;
}

function tireHistoryMarkup(entries) {
  if (!entries.length) return '<p class="tire-history-empty">No audit history is available.</p>';
  return `<ol class="tire-history-list">${entries.map((entry) => {
    const timestamp = new Date(entry.created_at);
    const timeLabel = Number.isNaN(timestamp.getTime())
      ? entry.created_at || ""
      : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(timestamp);
    const snapshot = entry.new_values && JSON.stringify(entry.new_values, null, 2);
    return `<li><div><strong>${escapeHtml(capitalize(entry.action || "updated"))}</strong><time>${escapeHtml(timeLabel)}</time></div>
      <small>Recorded by ${escapeHtml(entry.actor_id || "system")}</small>
      ${snapshot ? `<details><summary>View recorded details</summary><pre>${escapeHtml(snapshot)}</pre></details>` : ""}
    </li>`;
  }).join("")}</ol>`;
}

async function openTireDetails(tireId) {
  const dialog = view.querySelector("#tire-dialog");
  if (!dialog) return;
  tireDialogContent('<div class="dialog-header"><div><p class="eyebrow">TIRE MONITORING</p><h2 id="tire-dialog-title">Loading tire details…</h2></div><button class="icon-button dialog-close" data-action="close-tire-dialog" type="button" aria-label="Close tire details">×</button></div><p class="loading-card">Loading record and audit history…</p>', ".loading-card");
  try {
    const result = await api(`/api/tires/${encodeURIComponent(tireId)}`);
    const row = result.data;
    const entries = [
      ["Reference No.", row.reference_no],
      ["Asset", `${row.plate_number || "—"} · ${capitalize(row.asset_type || "")}`],
      ["Status", tireStatusBadge(row.status)],
      ["Brand", row.brand],
      ["Size", row.size],
      ["Type", row.tire_type],
      ["Serial No.", row.serial_no],
      ["Supplier", row.supplier],
      ["Date Installed", row.date_installed],
      ["Date Replaced", row.date_replaced],
      ["Replaces Tire", result.replaces ? `${result.replaces.reference_no} · ${result.replaces.brand} ${result.replaces.size}` : null],
      ["Replacement Tire", result.replacement ? `${result.replacement.reference_no} · ${result.replacement.brand} ${result.replacement.size}` : null],
      ["Remaining Lifespan", tireLifeMarkup(row)],
      ["Reason", row.reason],
      ["Remarks", row.remarks],
      ["Created", row.created_at],
    ];
    const detailRows = entries.map(([label, value]) =>
      `<div class="tire-detail-row"><dt>${escapeHtml(label)}</dt><dd>${label === "Status" || label === "Remaining Lifespan" ? value || "—" : escapeHtml(value || "—")}</dd></div>`,
    ).join("");
    const adminActions = state.data.user?.role === "administrator" ? `
      <button class="button button-secondary" data-action="tire-edit" data-id="${escapeHtml(row.id)}" type="button">Edit details</button>
      ${row.status === "installed" ? `<button class="button button-secondary" data-action="tire-replace" data-id="${escapeHtml(row.id)}" type="button">Replace tire</button><button class="button button-secondary tire-remove-button" data-action="tire-remove" data-id="${escapeHtml(row.id)}" type="button">Remove tire</button>` : ""}
    ` : "";
    tireDialogContent(`
      <div class="dialog-header"><div><p class="eyebrow">TIRE MONITORING · ${escapeHtml(row.reference_no)}</p><h2 id="tire-dialog-title">Tire details</h2></div><button class="icon-button dialog-close" data-action="close-tire-dialog" type="button" aria-label="Close tire details">×</button></div>
      <div class="tire-details-content"><dl class="tire-details-grid">${detailRows}</dl>
        <section class="tire-history"><h3>Assignment and audit history</h3>${tireHistoryMarkup(result.history || [])}</section>
        <div class="dialog-actions">${adminActions}<button class="button button-secondary" data-action="close-tire-dialog" type="button">Close</button></div>
      </div>`, ".tire-details-content");
  } catch (error) {
    tireDialogContent(`<div class="dialog-header"><div><p class="eyebrow">TIRE MONITORING</p><h2 id="tire-dialog-title">Could not load details</h2></div><button class="icon-button dialog-close" data-action="close-tire-dialog" type="button" aria-label="Close tire details">×</button></div><div class="tire-details-content"><p class="dialog-error">${escapeHtml(error.message)}</p><button class="button button-secondary" data-action="close-tire-dialog" type="button">Close</button></div>`, ".tire-details-content");
  }
}

async function openTireEdit(tireId) {
  try {
    const result = await api(`/api/tires/${encodeURIComponent(tireId)}`);
    tireDialogContent(tireRecordFormMarkup("edit", result.data));
  } catch (error) {
    showToast(error.message, "error");
  }
}

function openTireRemove(tireId) {
  const row = state.tires.items.find((item) => String(item.id) === String(tireId));
  if (!row) return;
  tireDialogContent(`
    <div class="dialog-header"><div><p class="eyebrow">TIRE MONITORING</p><h2 id="tire-dialog-title">Remove tire</h2></div><button class="icon-button dialog-close" data-action="close-tire-dialog" type="button" aria-label="Close removal form">×</button></div>
    <form class="dialog-form tire-record-form" id="tire-remove-form" data-tire-id="${escapeHtml(row.id)}">
      <p>Remove <strong>${escapeHtml(row.reference_no)}</strong> from <strong>${escapeHtml(row.plate_number || "—")}</strong>. The record will be retained in history.</p>
      <div class="dialog-fields">${tireFormField("date_replaced", "Removal Date", "date", businessToday, { required: true, form: "remove" })}${tireFormField("reason", "Removal Reason", "text", "", { required: true, form: "remove" })}</div>
      <p class="dialog-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="button button-secondary" data-action="close-tire-dialog" type="button">Cancel</button><button class="button button-primary tire-remove-button" type="submit">Confirm removal</button></div>
    </form>`);
}

async function submitTireForm(form) {
  const mode = form.id === "tire-edit-form" ? "edit"
    : form.id === "tire-replace-form" ? "replace"
      : form.id === "tire-remove-form" ? "remove" : "create";
  if (mode === "replace" && !window.confirm("Replace this tire? The current record will be retained and marked replaced.")) return;
  if (mode === "remove" && !window.confirm("Remove this tire? Its record will be retained and marked removed.")) return;

  const submit = form.querySelector('button[type="submit"]');
  const errorMessage = form.querySelector(".dialog-error");
  const payload = Object.fromEntries(new FormData(form).entries());
  if (payload.remaining_lifespan_pct !== undefined) {
    payload.remaining_lifespan_pct = Number(payload.remaining_lifespan_pct);
  }
  if (mode === "create") {
    const [assetType, rawId] = String(payload.asset_id || "").split(":");
    if (!assetType || !rawId) {
      errorMessage.textContent = "Select a valid truck or trailer.";
      errorMessage.hidden = false;
      return;
    }
    delete payload.asset_id;
    payload.asset_type = assetType;
    payload[assetType === "truck" ? "vehicle_id" : "trailer_id"] = Number(rawId);
  }
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    const tireId = encodeURIComponent(form.dataset.tireId);
    const endpoint = mode === "edit" ? `/api/tires/${tireId}`
      : mode === "replace" ? `/api/tires/${tireId}/replace`
        : mode === "remove" ? `/api/tires/${tireId}/remove` : "/api/tires";
    await api(endpoint, {
      method: mode === "edit" ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    });
    form.closest("dialog")?.close();
    showToast(mode === "replace" ? "Tire replacement recorded; the previous tire remains in history."
      : mode === "remove" ? "Tire removal recorded; the tire history was preserved."
        : mode === "edit" ? "Tire details updated."
          : "Tire record saved.");
    state.tires.requestedKey = "";
    render();
  } catch (error) {
    errorMessage.textContent = error.message || "Could not save this tire record.";
    errorMessage.hidden = false;
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

async function exportTireMonitoring(button) {
  const params = new URLSearchParams();
  for (const key of [
    "search", "asset_type", "asset_id", "status", "date_from", "date_to",
    "lifespan_min", "lifespan_max", "condition", "sort_by", "sort_dir",
  ]) {
    if (state.tires[key]) params.set(key, state.tires[key]);
  }
  params.set("export", "xlsx");
  button.disabled = true;
  try {
    const response = await fetch(`/api/tires?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) returnToSignIn();
      throw new Error(result.error || `Export failed (${response.status})`);
    }
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "tire-monitoring.xlsx";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error) {
    showToast(error.message || "Could not export tire records.", "error");
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function loadDispatchWorkflow({ force = false } = {}) {
  if ((state.dispatch.loading && !force) || (state.dispatch.loaded && !force)) return;
  const requestId = ++state.dispatch.requestId;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);
  state.dispatch.loading = true;
  state.dispatch.error = "";
  try {
    const params = new URLSearchParams({
      queue: state.dispatch.tab,
      page: String(state.dispatch.page),
      page_size: "25",
      search: state.dispatch.search,
    });
    const requests = [
      api(`/api/dispatch/movements?${params.toString()}`, { signal: controller.signal }),
      api("/api/dispatch/locations", { signal: controller.signal }),
    ];
    if (state.data.user?.role === "administrator") {
      requests.push(
        api("/api/dispatch/users", { signal: controller.signal }),
        api("/api/dispatch/assignments", { signal: controller.signal }),
      );
    }
    const [movementResult, locationResult, userResult, assignmentResult] = await Promise.all(requests);
    if (requestId !== state.dispatch.requestId) return;
    state.dispatch.movements = movementResult.movements || [];
    state.dispatch.total = Number(movementResult.total || 0);
    state.dispatch.locations = locationResult.locations || [];
    state.dispatch.users = userResult?.users || [];
    state.dispatch.assignments = assignmentResult?.assignments || [];
    state.dispatch.loaded = true;
  } catch (error) {
    if (requestId === state.dispatch.requestId) {
      state.dispatch.error = controller.signal.aborted
        ? "The dispatch service did not respond within 20 seconds. Check that the server is running and the location-dispatch database migration has been applied, then retry."
        : error.message || "Could not load dispatch movements.";
    }
  } finally {
    window.clearTimeout(timeoutId);
    if (requestId === state.dispatch.requestId) {
      state.dispatch.loading = false;
      if (
        state.page === "trips"
        || (state.page === "settings" && state.settings.section === "dispatch")
      ) {
        render();
      }
    }
  }
}

async function loadDispatchLoadCatalog({ force = false } = {}) {
  if (state.dispatch.loadCatalogLoading
      || (state.dispatch.loadCatalogLoaded && !force)) return;
  state.dispatch.loadCatalogLoading = true;
  state.dispatch.loadCatalogError = "";
  try {
    const result = await api("/api/dispatch/load-catalog");
    if (!Array.isArray(result.products)) {
      throw new Error("The load catalog response was invalid.");
    }
    state.dispatch.loadCatalog = result.products;
    state.dispatch.loadCatalogLoaded = true;
  } catch (error) {
    state.dispatch.loadCatalogError = error.message === "Not found"
      ? "The running app server does not have the load-catalog API yet. Restart or redeploy the Flask app, then retry."
      : error.message || "Could not load the product catalog.";
  } finally {
    state.dispatch.loadCatalogLoading = false;
    if (state.page === "trips"
        && window.location.pathname === "/dispatcher/add-trip"
        && !window.location.hash) {
      refreshDispatchCatalogStage(view.querySelector(".dispatch-departure-form"));
    }
    if (state.page === "completed-trips") {
      const completedForm = view.querySelector(".completed-trip-form");
      if (completedForm) refreshCompletedTripCatalog(completedForm);
      else render();
    }
  }
}

function dispatchStatusLabel(status) {
  return ({
    awaiting_arrival: "Awaiting Arrival",
    arrival_submitted: "Arrival Submitted",
    needs_correction: "Needs Correction",
    completed: "Completed",
  })[status] || "Unknown";
}

function dispatchDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function canViewDispatchIsm(movement, mode) {
  const isArrivalQueue = mode === "arrivals";
  const userId = String(state.data.user?.id || "");
  return state.data.user?.role === "administrator"
    || (isArrivalQueue
      ? Boolean(movement.ism_no && movement.arrival_verified_at)
      : String(movement.departure_user_id || "") === userId
        || state.dispatch.dashboard.locations.some(
          (location) => location.id === movement.origin_location_id && location.can_depart,
        ));
}

function dispatchLoadItemsMarkup() {
  const items = state.dispatch.departureLoadItems;
  if (!items.length) return '<p class="dispatch-load-empty">No products added yet.</p>';
  return `<ul class="dispatch-load-item-list">${items.map((item) => {
    const product = state.dispatch.loadCatalog.find(
      (candidate) => Number(candidate.id) === Number(item.product_id),
    );
    if (!product) return "";
    return `<li><span><strong>${escapeHtml(product.brand)}</strong><small>${escapeHtml(product.section)}${product.packing ? ` · ${escapeHtml(product.packing)}` : ""}${product.quantity == null ? "" : ` · ${formatNumber(product.quantity)} units in pack`}</small></span><span class="dispatch-load-item-quantity">${formatNumber(item.pallet_quantity)} ${Number(item.pallet_quantity) === 1 ? "pallet" : "pallets"}</span><button class="button button-secondary button-small" type="button" data-action="dispatch-remove-load-item" data-product-id="${escapeHtml(product.id)}" aria-label="Remove ${escapeHtml(product.brand)}">Remove</button></li>`;
  }).join("")}</ul>`;
}

function dispatchProductCatalogMarkup() {
  const sections = [...new Set(state.dispatch.loadCatalog.map((product) => product.section))];
  const search = state.dispatch.loadCatalogSearch.trim().toLocaleLowerCase();
  const products = state.dispatch.loadCatalog.filter((product) =>
    (!state.dispatch.loadCatalogSection || product.section === state.dispatch.loadCatalogSection)
    && (!search || `${product.brand} ${product.section} ${product.packing}`.toLocaleLowerCase().includes(search)),
  );
  const sectionFilters = [
    `<button class="dispatch-catalog-filter ${state.dispatch.loadCatalogSection ? "" : "is-active"}" type="button" data-action="dispatch-load-section" data-section="" aria-pressed="${!state.dispatch.loadCatalogSection}">All products</button>`,
    ...sections.map((section) =>
      `<button class="dispatch-catalog-filter ${state.dispatch.loadCatalogSection === section ? "is-active" : ""}" type="button" data-action="dispatch-load-section" data-section="${escapeHtml(section)}" aria-pressed="${state.dispatch.loadCatalogSection === section}">${escapeHtml(section)}</button>`,
    ),
  ].join("");
  const cards = products.length
    ? `<div class="dispatch-product-grid">${products.map((product) => {
      const selected = state.dispatch.departureLoadItems.find(
        (item) => Number(item.product_id) === Number(product.id),
      );
      return `<article class="dispatch-product-card ${selected ? "is-selected" : ""}">
        <button class="dispatch-product-card-select" type="button" data-action="dispatch-select-load-product" data-product-id="${escapeHtml(product.id)}" aria-pressed="${Boolean(selected)}">
          <span class="dispatch-product-visual"><span class="dispatch-product-art" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M8 15.5 24 7l16 8.5v18L24 42 8 33.5v-18Z"/><path d="m8.5 15.7 15.5 8.5 15.5-8.5M24 24v17.5M16 11.3l16 8.8"/></svg></span>${selected ? '<span class="dispatch-product-selected-badge"><span aria-hidden="true">✓</span> Selected</span>' : ""}</span>
          <span class="dispatch-product-card-copy"><span class="dispatch-product-section">${escapeHtml(product.section)}</span><strong>${escapeHtml(product.brand)}</strong><span>${product.packing ? escapeHtml(product.packing) : "Packing not specified"}</span>${product.quantity == null ? "" : `<small>${formatNumber(product.quantity)} units in pack</small>`}</span>
        </button>
        ${selected ? `<div class="dispatch-product-quantity" aria-label="Selected pallet quantity">
          <button class="dispatch-product-quantity-button" type="button" data-action="dispatch-adjust-load-product" data-product-id="${escapeHtml(product.id)}" data-delta="-1" aria-label="Remove one pallet of ${escapeHtml(product.brand)}" ${selected.pallet_quantity <= 1 ? "disabled" : ""}>−</button>
          <span>${formatNumber(selected.pallet_quantity)} ${Number(selected.pallet_quantity) === 1 ? "pallet" : "pallets"}</span>
          <button class="dispatch-product-quantity-button" type="button" data-action="dispatch-adjust-load-product" data-product-id="${escapeHtml(product.id)}" data-delta="1" aria-label="Add one pallet of ${escapeHtml(product.brand)}">+</button>
        </div>` : ""}
      </article>`;
    }).join("")}</div>`
    : '<p class="dispatch-catalog-empty">No products match your search. Try a different name or section.</p>';
  return `<div class="dispatch-catalog-toolbar">
      <label class="search-box dispatch-catalog-search"><span class="sr-only">Search load products</span><span aria-hidden="true">⌕</span><input type="search" name="load_catalog_search" placeholder="Search products or packing" value="${escapeHtml(state.dispatch.loadCatalogSearch)}" autocomplete="off" /></label>
      <div class="dispatch-catalog-filters" role="group" aria-label="Filter load products by section">${sectionFilters}</div>
    </div>
    <div class="dispatch-product-results" aria-live="polite">${cards}</div>`;
}

function renderDispatchLoadSelection(form) {
  const selected = form.querySelectorAll(".dispatch-selected-load");
  const hiddenInput = form.elements.namedItem("load_items");
  selected.forEach((container) => {
    const loadType = form.elements.namedItem("load_type").value;
    container.innerHTML = container.closest(".dispatch-wizard-step")?.dataset.step === "4"
      && loadType === "EMPTIES"
      ? '<p class="dispatch-load-empty">Product selection is not required for empty-container movements.</p>'
      : container.closest(".dispatch-wizard-step")?.dataset.step === "4"
        && loadType === "NO_LOAD"
        ? '<p class="dispatch-load-empty">No load or pallets are recorded for this movement.</p>'
        : dispatchLoadItemsMarkup();
  });
  const catalog = form.querySelector(".dispatch-product-catalog");
  if (catalog) catalog.innerHTML = dispatchProductCatalogMarkup();
  if (hiddenInput) {
    hiddenInput.value = JSON.stringify(
      form.elements.namedItem("load_type").value === "FULLS"
        ? state.dispatch.departureLoadItems
        : [],
    );
  }
}

function dispatchCatalogStepMarkup() {
  if (state.dispatch.loadCatalogLoading) {
    return '<p class="dispatch-catalog-empty" role="status">Loading load catalog…</p>';
  }
  if (state.dispatch.loadCatalogError) {
    return `<div class="dispatch-load-catalog-error" role="alert"><p>${escapeHtml(state.dispatch.loadCatalogError)}</p><button class="button button-secondary button-small" type="button" data-action="dispatch-load-catalog-retry">Retry</button></div>`;
  }
  if (!state.dispatch.loadCatalog.length) {
    return '<p class="dispatch-catalog-empty">No active products are available in the load catalog.</p>';
  }
  return `<div class="dispatch-product-catalog">${dispatchProductCatalogMarkup()}</div>`;
}

function refreshDispatchCatalogStage(form) {
  const stage = form?.querySelector(".dispatch-catalog-stage");
  if (stage) stage.innerHTML = dispatchCatalogStepMarkup();
}

function dispatchWizardReviewMarkup(form) {
  const value = (name) => form.elements.namedItem(name)?.value || "Not provided";
  const labelFor = (name, id) => {
    const options = [...(form.elements.namedItem(name)?.options || [])];
    return options.find((option) => option.value === id)?.textContent.trim() || id || "Not selected";
  };
  const productSummary = value("load_type") === "NO_LOAD"
    ? "No load or pallets"
    : value("load_type") === "EMPTIES"
      ? "Empty containers (product selection not required)"
      : state.dispatch.departureLoadItems.map((item) => {
        const product = state.dispatch.loadCatalog.find(
          (candidate) => Number(candidate.id) === Number(item.product_id),
        );
        return product
          ? `${product.section} · ${product.brand}${product.packing ? ` (${product.packing})` : ""} — ${formatNumber(item.pallet_quantity)} ${Number(item.pallet_quantity) === 1 ? "pallet" : "pallets"}`
          : "";
      }).filter(Boolean).join(", ") || "No products selected";
  const manifest = form.elements.namedItem("departure_manifest").files?.[0]?.name || "Not attached";
  const invoice = form.elements.namedItem("fuel_invoice").files?.[0]?.name || "Not attached";
  const rows = [
    ["Driver", labelFor("driver_id", value("driver_id"))],
    ["Truck", labelFor("truck_id", value("truck_id"))],
    ["Trailer", labelFor("trailer_id", value("trailer_id"))],
    ["Route", `${labelFor("origin_location_id", value("origin_location_id"))} → ${labelFor("destination_location_id", value("destination_location_id"))}`],
    ["Load type", value("load_type")],
    ["Pallet quantity", value("pallet_quantity")],
    ["Trailer contents", productSummary],
    ["ISM number", value("ism_no")],
    ["Trip date", value("trip_date")],
    ["Departure time", value("departure_at") === "Not provided" ? "Not recorded" : value("departure_at")],
    ["Fuel allocation", value("fuel_allocation") ? `${formatNumber(value("fuel_allocation"))} L` : "Not entered"],
    ["Actual fuel expense", value("actual_fuel_expense") ? `${formatCurrency(value("actual_fuel_expense"))}` : "Not entered"],
    ["Fuel remarks", value("fuel_remarks")],
    ["Departure manifest", manifest],
    ["Fuel invoice", invoice],
  ];
  return `<dl>${rows.map(([label, content]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(content)}</dd></div>`).join("")}</dl>`;
}

function setDispatchWizardStep(form, step, { focus = false } = {}) {
  const stepDescriptions = [
    "Choose the driver for this movement.",
    "Assign an active truck and trailer.",
    "Select an origin and an active destination route.",
    "Choose the products this trailer will carry.",
    "Record the load type and pallet quantity.",
    "Enter departure references, fuel details, and documentation.",
    "Review the movement details before recording it.",
  ];
  const steps = [...form.querySelectorAll(".dispatch-wizard-step")];
  const index = Math.max(0, Math.min(step, steps.length - 1));
  state.dispatch.departureWizardStep = index;
  steps.forEach((section, sectionIndex) => {
    section.hidden = sectionIndex !== index;
  });
  form.querySelector("[data-dispatch-wizard-current]").textContent = String(index + 1);
  form.querySelector("[data-dispatch-wizard-description]").textContent = stepDescriptions[index];
  form.querySelector(".dispatch-wizard-progress-wrap progress").value = index + 1;
  form.querySelectorAll(".dispatch-wizard-progress-step").forEach((item, itemIndex) => {
    item.classList.toggle("is-active", itemIndex === index);
    item.classList.toggle("is-complete", itemIndex < index);
    if (itemIndex === index) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  form.querySelector('[data-action="dispatch-wizard-back"]').hidden = index === 0;
  form.querySelector(".dispatch-wizard-cancel").hidden = index === steps.length - 1;
  form.querySelector('[data-action="dispatch-wizard-continue"]').hidden = index === steps.length - 1;
  form.querySelector(".dispatch-wizard-submit").hidden = index !== steps.length - 1;
  const error = form.querySelector(".dispatch-form-error");
  error.hidden = true;
  if (index === steps.length - 1) {
    form.querySelector(".dispatch-wizard-review").innerHTML = dispatchWizardReviewMarkup(form);
  }
  if (focus) steps[index].querySelector("h3")?.focus();
}

function validateDispatchWizardStep(form, stepIndex) {
  const section = form.querySelector(`.dispatch-wizard-step[data-step="${stepIndex}"]`);
  const error = form.querySelector(".dispatch-form-error");
  error.hidden = true;
  if (stepIndex === 4 && form.elements.namedItem("load_type").value === "FULLS"
      && !state.dispatch.departureLoadItems.length) {
    error.textContent = "Select at least one product in the Load Catalog step for a FULLS movement.";
    error.hidden = false;
    return false;
  }
  if (stepIndex === 4) validateDispatchPalletQuantity(form);
  for (const field of section.querySelectorAll("input, select, textarea")) {
    if (!field.required || field.disabled || field.checkValidity()) continue;
    field.reportValidity();
    return false;
  }
  return true;
}

function dispatchMovementCard(movement, mode) {
  const isAdmin = state.data.user?.role === "administrator";
  const isVerified = Boolean(movement.ism_no && movement.arrival_verified_at);
  const status = dispatchStatusLabel(movement.status);
  const isArrivalQueue = mode === "arrivals";
  const locationLine = `${movement.origin_location_name || movement.origin_location_id} → ${movement.destination_location_name || movement.destination_location_id}`;
  const canViewIsm = canViewDispatchIsm(movement, mode);
  const contentSummary = Array.isArray(movement.load_items) && movement.load_items.length
    ? movement.load_items.map((item) => {
      const productLabel = `${item.brand}${item.packing ? ` (${item.packing})` : ""}`;
      if (item.pallet_quantity != null) {
        return `${productLabel} × ${formatNumber(item.pallet_quantity)} ${Number(item.pallet_quantity) === 1 ? "pallet" : "pallets"}`;
      }
      return `${productLabel} × ${formatNumber(item.quantity)} legacy quantity`;
    }).join(", ")
    : "No product details";
  const detailLines = [
    ["Truck", movement.truck_plate || `#${movement.truck_id}`],
    ["Driver", movement.driver_name || "—"],
    ["Trailer", movement.trailer_plate || `#${movement.trailer_id}`],
    ["Load", movement.load_type === "NO_LOAD"
      ? "No load"
      : `${movement.load_type} · ${formatNumber(movement.pallet_quantity)} pallets`],
    ["Contents", movement.load_type === "NO_LOAD" ? "No load" : contentSummary],
    ...(movement.trip_date ? [["Trip date", movement.trip_date]] : []),
    ["Departed", dispatchDateTime(movement.departure_at)],
    ...(movement.canonical_trip_id
      ? [["Official trip", `Trip #${movement.canonical_trip_id}`]]
      : []),
    ...(movement.arrival_at ? [["Arrived", dispatchDateTime(movement.arrival_at)]] : []),
    ...(canViewIsm && movement.ism_no ? [["ISM", movement.ism_no]] : []),
  ];
  const manifestLinks = [
    movement.departure_manifest_path
      ? `<a href="/api/dispatch/movements/${encodeURIComponent(movement.id)}/documents/departure" target="_blank" rel="noopener">Departure manifest</a>`
      : "",
    movement.arrival_manifest_path
      ? `<a href="/api/dispatch/movements/${encodeURIComponent(movement.id)}/documents/arrival" target="_blank" rel="noopener">Arrival manifest</a>`
      : "",
    movement.fuel_invoice_path
      ? `<a href="/api/dispatch/movements/${encodeURIComponent(movement.id)}/documents/fuel_invoice" target="_blank" rel="noopener">Fuel invoice</a>`
      : "",
  ].filter(Boolean).join(" · ");
  let actions = "";
  if (
    mode === "departures"
    && !movement.departure_document_ready
    && movement.departure_user_id === state.data.user?.id
    && movement.status !== "completed"
  ) {
    actions = `
      <form class="dispatch-departure-document-form" data-movement-id="${escapeHtml(movement.id)}">
        <p class="dispatch-document-warning">This movement is not sent to Arrivals until its required departure manifest is uploaded.</p>
        <label class="form-field"><span>Upload the missing departure manifest</span><input name="departure_manifest" type="file" data-dispatch-preview="departure_manifest" accept="image/jpeg,image/png,image/webp" capture="environment" required /><img class="dispatch-image-preview" data-dispatch-preview="departure_manifest" alt="Departure manifest preview" hidden /></label>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-primary" type="submit">Upload departure manifest</button>
      </form>`;
  } else if (
    mode === "departures"
    && !movement.departure_document_ready
    && movement.status !== "completed"
  ) {
    actions = '<p class="dispatch-document-warning">This movement is not sent to Arrivals because its departure manifest is missing. Only the dispatcher who recorded the departure can upload it.</p>';
  }
  if (isArrivalQueue && !isAdmin && !isVerified
      && ["awaiting_arrival", "needs_correction"].includes(movement.status)) {
    actions = `
      <form class="dispatch-verify-form" data-movement-id="${escapeHtml(movement.id)}">
        <label class="form-field"><span>Enter ISM from the physical manifest</span><input name="ism_no" autocomplete="off" required maxlength="120" /></label>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-primary" type="submit">Verify ISM</button>
      </form>`;
  } else if (isArrivalQueue && !isAdmin && isVerified
      && ["awaiting_arrival", "needs_correction"].includes(movement.status)) {
    actions = `
      <form class="dispatch-arrival-form" data-movement-id="${escapeHtml(movement.id)}">
        <div class="dialog-fields">
          <label class="form-field"><span>Arrival time (optional)</span><input name="arrival_at" type="datetime-local" /></label>
          <label class="form-field"><span>Arrival fuel expense (optional)</span><input name="arrival_fuel_expense" type="number" min="0" step="0.01" /></label>
          <label class="form-field"><span>Arrival manifest / documentation</span><input name="arrival_manifest" type="file" data-dispatch-preview="arrival_manifest" accept="image/jpeg,image/png,image/webp" capture="environment" required /><img class="dispatch-image-preview" data-dispatch-preview="arrival_manifest" alt="Arrival document preview" hidden /></label>
        </div>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-primary" type="submit">Record Arrival</button>
      </form>`;
  } else if (isAdmin && movement.status === "arrival_submitted") {
    actions = `
      <div class="dispatch-review-actions">
        <button class="button button-primary" type="button" data-action="dispatch-arrival-review" data-id="${escapeHtml(movement.id)}">Record Arrival for Review</button>
        <button class="button button-secondary" type="button" data-action="dispatch-correction-toggle" data-id="${escapeHtml(movement.id)}">Request correction</button>
      </div>
      <form class="dispatch-correction-form" data-movement-id="${escapeHtml(movement.id)}" hidden>
        <label class="form-field"><span>Correction reason</span><textarea name="reason" rows="2" required maxlength="1000"></textarea></label>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-secondary" type="submit">Send correction request</button>
      </form>`;
  }
  if (isAdmin) {
    const completedTrip = movement.status === "completed" && movement.canonical_trip_id;
    actions += `
      <button class="button button-secondary button-small" type="button"
        data-action="dispatch-delete-movement"
        data-id="${escapeHtml(movement.id)}"
        data-trip-id="${escapeHtml(movement.canonical_trip_id || "")}">
        ${completedTrip ? "Delete completed trip" : "Delete movement"}
      </button>`;
  }
  return `<article class="panel dispatch-movement-card">
    <div class="dispatch-movement-heading">
      <div><p class="eyebrow">${escapeHtml(movement.origin_location_id)} → ${escapeHtml(movement.destination_location_id)}</p><h3>${escapeHtml(locationLine)}</h3></div>
      <span class="badge badge-${escapeHtml(movement.status)}">${escapeHtml(status)}</span>
    </div>
    <dl class="dispatch-movement-details">${detailLines.map(([label, value]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
    ).join("")}</dl>
    ${isArrivalQueue && !isAdmin && !isVerified
      ? '<p class="dispatch-ism-hidden">ISM is hidden until you verify the physical manifest.</p>'
      : ""}
    ${isArrivalQueue && isAdmin && !movement.departure_document_ready
      ? '<p class="dispatch-document-warning">This movement has no departure manifest. It is visible to administrators for follow-up, but the receiving dispatcher must have the manifest before processing arrival.</p>'
      : ""}
    ${manifestLinks ? `<p class="dispatch-document-links">${manifestLinks}</p>` : ""}
    ${actions}
    <div><button class="button button-secondary button-small" type="button" data-action="dispatch-history" data-id="${escapeHtml(movement.id)}">View movement history</button></div>
    <div class="dispatch-history" data-history-for="${escapeHtml(movement.id)}" hidden></div>
  </article>`;
}

function dispatchCompletedMovementListItem(movement) {
  const ism = canViewDispatchIsm(movement, "completed") && movement.ism_no
    ? `ISM ${movement.ism_no}`
    : "ISM unavailable";
  return `<details class="dispatch-completed-item">
    <summary class="dispatch-completed-summary">
      <span>${escapeHtml(ism)}</span>
      <span class="dispatch-completed-chevron" aria-hidden="true"></span>
    </summary>
    ${dispatchMovementCard(movement, "completed")}
  </details>`;
}

function dispatchDepartureForm() {
  const isAdmin = state.data.user?.role === "administrator";
  const originOptions = state.dispatch.locations.filter((location) =>
    isAdmin || location.can_depart,
  );
  const originId = state.dispatch.departureOrigin || originOptions[0]?.id || "";
  const destinationOptions = (state.data.truck_routes || [])
    .filter((route) => route.active !== false && route.origin_code === originId)
    .map((route) => ({
      id: route.destination_code,
      name: route.destination_name,
    }));
  const uniqueDestinations = [...new Map(destinationOptions.map((item) => [item.id, item])).values()];
  const trucks = (state.data.vehicles || []).filter((item) =>
    ["active", "available", "assigned"].includes(item.status),
  );
  const trailers = (state.data.trailers || []).filter((item) =>
    item.status === "active" && Number(item.pallet_capacity) > 0,
  );
  const drivers = (state.data.drivers || []).filter((item) =>
    item.status === "active",
  );
  const wizardSteps = [
    "Driver", "Truck & Trailer", "Route", "Load Catalog",
    "Load Details", "Departure Details", "Review",
  ];
  const progress = wizardSteps.map((title, index) => `
    <li><span class="dispatch-wizard-progress-step" aria-label="Step ${index + 1}: ${title}">
      <span>${index + 1}</span><small>${title}</small>
    </span></li>`).join("");
  const selectedTrailer = trailers.find(
    (trailer) => String(trailer.id) === String(state.dispatch.departureTrailer || ""),
  );
  const selectedItems = state.dispatch.departureLoadItems;
  const selectedContents = selectedItems.length
    ? dispatchLoadItemsMarkup()
    : '<p class="dispatch-load-empty">No products selected.</p>';
  return `<section class="panel dispatch-form-panel dispatch-wizard-panel">
    ${!originOptions.length
      ? '<p class="empty-state">No departure location is assigned to this account. Ask an administrator to configure access.</p>'
      : ""}
    <form class="dispatch-departure-form" novalidate>
      <header class="dispatch-wizard-header">
        <div><p class="eyebrow">NEW DEPARTURE · STEP <span data-dispatch-wizard-current>1</span> OF ${wizardSteps.length}</p><h2 data-dispatch-wizard-title>Create a movement</h2><p data-dispatch-wizard-description>Choose the driver for this movement.</p></div>
        <a class="button button-secondary" href="#trips">Cancel</a>
      </header>
      <div class="dispatch-wizard-progress-wrap"><progress max="${wizardSteps.length}" value="${state.dispatch.departureWizardStep + 1}" aria-label="Departure creation progress"></progress><ol>${progress}</ol></div>
      <div class="dispatch-wizard-content">
        <section class="dispatch-wizard-step" data-step="0" aria-labelledby="dispatch-step-title-0">
          <h3 id="dispatch-step-title-0" tabindex="-1">Choose a driver</h3><p class="dispatch-wizard-instruction">Select the active driver assigned to this departure.</p>
          <label class="form-field"><span>Driver</span><select name="driver_id" required><option value="">Select driver</option>
            ${drivers.map((driver) => `<option value="${escapeHtml(driver.id)}" ${String(state.dispatch.departureDriver || "") === String(driver.id) ? "selected" : ""}>${escapeHtml(driver.name)}</option>`).join("")}
          </select></label>
        </section>
        <section class="dispatch-wizard-step" data-step="1" aria-labelledby="dispatch-step-title-1" hidden>
          <h3 id="dispatch-step-title-1" tabindex="-1">Choose truck and trailer</h3><p class="dispatch-wizard-instruction">Only active fleet vehicles are available for selection.</p>
          <div class="dialog-fields">
            <label class="form-field"><span>Truck</span><select name="truck_id" required><option value="">Select truck</option>
              ${trucks.map((truck) => `<option value="${escapeHtml(truck.id)}" ${String(state.dispatch.departureTruck || "") === String(truck.id) ? "selected" : ""}>${escapeHtml(truck.plate_number)} · ${escapeHtml(truck.make || "")} ${escapeHtml(truck.model || "")}</option>`).join("")}
            </select></label>
            <label class="form-field"><span>Trailer</span><select name="trailer_id" required><option value="">Select trailer</option>
              ${trailers.map((trailer) => `<option value="${escapeHtml(trailer.id)}" ${String(state.dispatch.departureTrailer || "") === String(trailer.id) ? "selected" : ""}>${escapeHtml(trailer.plate_number)} · ${escapeHtml(trailer.pallet_capacity || "Capacity unknown")} pallets</option>`).join("")}
            </select></label>
          </div>
          <div class="dispatch-trailer-capacity" data-dispatch-trailer-capacity>${selectedTrailer ? `Selected trailer capacity: <strong>${formatNumber(selectedTrailer.pallet_capacity)} pallets</strong>` : "Select a trailer to see its pallet capacity."}</div>
        </section>
        <section class="dispatch-wizard-step" data-step="2" aria-labelledby="dispatch-step-title-2" hidden>
          <h3 id="dispatch-step-title-2" tabindex="-1">Choose origin and destination</h3><p class="dispatch-wizard-instruction">Destinations are limited to active routes from your assigned departure location.</p>
          <div class="dialog-fields">
            <label class="form-field"><span>Origin</span><select name="origin_location_id" data-dispatch-origin required>
              <option value="">Select origin</option>${originOptions.map((location) => `<option value="${escapeHtml(location.id)}" ${location.id === originId ? "selected" : ""}>${escapeHtml(location.name)} (${escapeHtml(location.id)})</option>`).join("")}
            </select></label>
            <label class="form-field"><span>Destination</span><select name="destination_location_id" required><option value="">Select destination</option>
              ${uniqueDestinations.map((location) => `<option value="${escapeHtml(location.id)}" ${String(state.dispatch.departureDestination || "") === String(location.id) ? "selected" : ""}>${escapeHtml(location.name)} (${escapeHtml(location.id)})</option>`).join("")}
            </select></label>
          </div>
        </section>
        <section class="dispatch-wizard-step" data-step="3" aria-labelledby="dispatch-step-title-3" hidden>
          <h3 id="dispatch-step-title-3" tabindex="-1">Browse the load catalog</h3><p class="dispatch-wizard-instruction">Select every product going on this trailer. Pack quantities can be adjusted on each selected card.</p>
          <div class="dispatch-catalog-stage">${dispatchCatalogStepMarkup()}</div>
          <div class="dispatch-selected-load" aria-live="polite">${selectedContents}</div>
        </section>
        <section class="dispatch-wizard-step" data-step="4" aria-labelledby="dispatch-step-title-4" hidden>
          <h3 id="dispatch-step-title-4" tabindex="-1">Load type and pallet quantity</h3><p class="dispatch-wizard-instruction">Record whether this trailer carries full goods, empty containers, or no load.</p>
          <div class="dialog-fields">
            <label class="form-field"><span>Load type</span><select name="load_type" required><option value="">Select load type</option><option value="FULLS" ${state.dispatch.departureLoadType === "FULLS" ? "selected" : ""}>FULLS</option><option value="EMPTIES" ${state.dispatch.departureLoadType === "EMPTIES" ? "selected" : ""}>EMPTIES</option><option value="NO_LOAD" ${state.dispatch.departureLoadType === "NO_LOAD" ? "selected" : ""}>NO LOAD</option></select></label>
            <label class="form-field"><span>Pallet quantity</span><input name="pallet_quantity" type="number" min="${state.dispatch.departureLoadType === "NO_LOAD" ? "0" : "1"}" step="1" required ${state.dispatch.departureLoadType === "NO_LOAD" ? "readonly" : ""} value="${state.dispatch.departureLoadType === "NO_LOAD" ? "0" : escapeHtml(state.dispatch.departurePalletQuantity || "")}" /></label>
          </div>
          <div class="dispatch-trailer-capacity" data-dispatch-trailer-capacity>${selectedTrailer ? `Trailer capacity: <strong>${formatNumber(selectedTrailer.pallet_capacity)} pallets</strong>` : "Select a trailer in the previous step to view its capacity."}</div>
          <section class="dispatch-load-summary" aria-labelledby="dispatch-load-summary-title"><h4 id="dispatch-load-summary-title">Selected trailer contents</h4><div class="dispatch-selected-load" aria-live="polite">${state.dispatch.departureLoadType === "NO_LOAD" ? '<p class="dispatch-load-empty">No load or pallets are recorded for this movement.</p>' : state.dispatch.departureLoadType === "EMPTIES" ? '<p class="dispatch-load-empty">Product selection is not required for empty-container movements.</p>' : selectedContents}</div></section>
        </section>
        <section class="dispatch-wizard-step" data-step="5" aria-labelledby="dispatch-step-title-5" hidden>
          <h3 id="dispatch-step-title-5" tabindex="-1">Departure details and documentation</h3><p class="dispatch-wizard-instruction">Enter the trip date and departure reference. Departure time is optional; attach the required departure manifest.</p>
          <div class="dialog-fields">
            <label class="form-field"><span>ISM number</span><input name="ism_no" required maxlength="120" autocomplete="off" value="${escapeHtml(state.dispatch.departureIsm || "")}" /></label>
            <label class="form-field"><span>Trip date</span><input name="trip_date" type="date" value="${escapeHtml(state.dispatch.departureDate || "")}" required /></label>
            <label class="form-field"><span>Departure time (optional)</span><input name="departure_at" type="datetime-local" value="${escapeHtml(state.dispatch.departureAt || "")}" /></label>
            <label class="form-field"><span>Fuel allocation (L)</span><input name="fuel_allocation" type="number" min="0" step="0.01" placeholder="Liters" value="${escapeHtml(state.dispatch.departureFuelAllocation || "")}" /></label>
            <label class="form-field"><span>Actual fuel expense (₱)</span><input name="actual_fuel_expense" type="number" min="0" step="0.01" value="${escapeHtml(state.dispatch.departureFuelExpense || "")}" /></label>
            <label class="form-field"><span>Fuel remarks</span><input name="fuel_remarks" maxlength="500" value="${escapeHtml(state.dispatch.departureFuelRemarks || "")}" /></label>
            <label class="form-field"><span>Departure manifest / required documentation</span><input name="departure_manifest" type="file" data-dispatch-preview="departure_manifest" accept="image/jpeg,image/png,image/webp" capture="environment" required /><img class="dispatch-image-preview" data-dispatch-preview="departure_manifest" alt="Departure document preview" hidden /></label>
            <label class="form-field"><span>Fuel invoice (if applicable)</span><input name="fuel_invoice" type="file" data-dispatch-preview="fuel_invoice" accept="image/jpeg,image/png,image/webp" capture="environment" /><img class="dispatch-image-preview" data-dispatch-preview="fuel_invoice" alt="Fuel invoice preview" hidden /></label>
          </div>
        </section>
        <section class="dispatch-wizard-step" data-step="6" aria-labelledby="dispatch-step-title-6" hidden>
          <h3 id="dispatch-step-title-6" tabindex="-1">Review and confirm</h3><p class="dispatch-wizard-instruction">Review the departure details before recording the movement.</p>
          <div class="dispatch-wizard-review" aria-live="polite"></div>
        </section>
        <p class="dialog-error dispatch-form-error" role="alert" hidden></p>
      </div>
      <footer class="dispatch-wizard-actions">
        <button class="button button-secondary dispatch-wizard-back" type="button" data-action="dispatch-wizard-back" hidden>Back</button>
        <a class="button button-secondary dispatch-wizard-cancel" href="#trips">Cancel</a>
        <button class="button button-primary dispatch-wizard-continue" type="button" data-action="dispatch-wizard-continue">Continue</button>
        <button class="button button-primary dispatch-wizard-submit" type="submit" hidden>Confirm and Record Departure</button>
      </footer>
      <p class="page-description dispatch-availability-message" role="status" hidden></p>
      <input type="hidden" name="load_items" value="${escapeHtml(JSON.stringify(selectedItems))}" />
    </form>
  </section>`;
}

function dispatchAdminSetup() {
  if (state.data.user?.role !== "administrator") return "";
  const locations = state.dispatch.locations;
  const users = state.dispatch.users;
  return `<details class="panel dispatch-admin-setup">
    <summary class="dispatch-admin-summary">
      <span class="dispatch-admin-summary-copy">
        <span class="eyebrow">ADMINISTRATION</span>
        <strong>Dispatcher access and locations</strong>
      </span>
      <span class="dispatch-admin-toggle" aria-hidden="true">Manage access</span>
    </summary>
    <div class="dispatch-admin-content">
    <div class="dispatch-admin-forms">
      <form class="dispatch-assignment-form">
        <h3>Assign a dispatcher</h3>
        <label class="form-field"><span>Dispatcher account</span><select name="user_id" required><option value="">Select account</option>
          ${users.map((user) => `<option value="${escapeHtml(user.user_id)}">${escapeHtml(user.email || user.full_name || user.user_id)}</option>`).join("")}
        </select></label>
        <label class="form-field"><span>Location</span><select name="location_id" required><option value="">Select location</option>
          ${locations.map((location) => `<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)} (${escapeHtml(location.id)})</option>`).join("")}
        </select></label>
        <label class="dispatch-permission"><input name="can_depart" type="checkbox" checked /> May create departures</label>
        <label class="dispatch-permission"><input name="can_arrive" type="checkbox" checked /> May receive arrivals</label>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-secondary" type="submit" ${users.length ? "" : "disabled"}>Save assignment</button>
        ${users.length ? "" : '<small>Dispatcher accounts must first be marked as dispatchers in Auth metadata. Location permissions are granted only when an administrator assigns them.</small>'}
      </form>
      <form class="dispatch-location-form">
        <h3>Configure a location</h3>
        <label class="form-field"><span>Stable location ID</span><input name="id" required maxlength="32" pattern="[A-Z0-9_-]+" placeholder="e.g. DAV1" /></label>
        <label class="form-field"><span>Display name</span><input name="name" required maxlength="120" /></label>
        <p class="dialog-error" role="alert" hidden></p>
        <button class="button button-secondary" type="submit">Save location</button>
      </form>
    </div>
    <div class="dispatch-assignment-list">
      ${state.dispatch.assignments.length
        ? state.dispatch.assignments.map((assignment) => `<p><strong>${escapeHtml(assignment.email || assignment.user_id)}</strong> · ${escapeHtml(assignment.location_name)} (${escapeHtml(assignment.location_id)}) · ${assignment.can_depart ? "Departures" : ""}${assignment.can_depart && assignment.can_arrive ? " / " : ""}${assignment.can_arrive ? "Arrivals" : ""}</p>`).join("")
        : '<p class="empty-state">No dispatcher location assignments are configured yet.</p>'}
    </div>
    </div>
  </details>`;
}

function renderDispatchWorkflow() {
  const isDispatcherAddTripPage = state.data.user?.role === "dispatcher"
    && window.location.pathname === "/dispatcher/add-trip"
    && !window.location.hash;
  if (isDispatcherAddTripPage
      && !state.dispatch.loadCatalogLoaded
      && !state.dispatch.loadCatalogLoading
      && !state.dispatch.loadCatalogError) {
    loadDispatchLoadCatalog();
  }
  if (state.dispatch.error && !state.dispatch.loaded) {
    return `${header("LOCATION DISPATCH", "Movement workflow", "Securely hand off each movement from departure through arrival.", '<button class="button button-secondary" data-action="dispatch-reload" type="button">Retry</button>')}<section class="error-card"><p>${escapeHtml(state.dispatch.error)}</p></section>`;
  }
  if (!state.dispatch.loaded && !state.dispatch.loading) {
    loadDispatchWorkflow();
  }
  if (state.dispatch.loading && !state.dispatch.loaded) {
    return `${header("LOCATION DISPATCH", "Movement workflow", "Securely hand off each movement from departure through arrival.")}<section class="panel"><p>Loading dispatch workflow…</p></section>`;
  }

  const isAdmin = state.data.user?.role === "administrator";
  if (isDispatcherAddTripPage) {
    return `${header("LOCATION DISPATCH", "Add Trip", "Create a new movement and submit its departure manifest.", '<a class="button button-secondary" href="#trips">Movement Queues</a>')}
      ${dispatchDepartureForm()}`;
  }

  const tab = state.dispatch.tab;
  const eligible = state.dispatch.movements;
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(state.dispatch.total / pageSize));
  state.dispatch.page = Math.min(state.dispatch.page, pageCount);
  const pageRows = eligible;
  const pageMarkup = pageCount > 1 ? `<nav class="pagination" aria-label="Dispatch movements pages">
    <button class="button button-secondary button-small" data-action="dispatch-page" data-page="${Math.max(1, state.dispatch.page - 1)}" ${state.dispatch.page === 1 ? "disabled" : ""}>Previous</button>
    <span>Page ${state.dispatch.page} of ${pageCount}</span>
    <button class="button button-secondary button-small" data-action="dispatch-page" data-page="${Math.min(pageCount, state.dispatch.page + 1)}" ${state.dispatch.page === pageCount ? "disabled" : ""}>Next</button>
  </nav>` : "";
  const listMarkup = pageRows.length
    ? tab === "completed"
      ? `<div class="dispatch-completed-list">${pageRows.map(dispatchCompletedMovementListItem).join("")}</div>${pageMarkup}`
      : `<div class="dispatch-movement-list">${pageRows.map((row) => dispatchMovementCard(row, tab)).join("")}</div>${pageMarkup}`
    : `<div class="empty-state"><span>↗</span><strong>No ${tab === "departures" ? "departures" : tab === "arrivals" ? "incoming movements" : "completed movements"} found</strong><small>${state.dispatch.search
      ? "Try another search."
      : tab === "arrivals" && !isAdmin
        ? "Arrivals only show movements with a submitted departure manifest for locations where your account has receive-arrivals access. Ask an administrator to assign you at the destination location."
        : "New movements will appear here when they match this workflow."}</small></div>`;
  const legacyRows = isAdmin
    ? `<section class="panel records-panel dispatch-historical-records"><div class="panel-heading"><div><p class="eyebrow">HISTORICAL RECORDS</p><h2>Trips recorded before the dispatch workflow</h2><p class="dispatch-table-guidance">Scroll horizontally to review all trip fields. Select Edit to update a trip; route number, pallet capacity, and trip rate are resolved from the selected route and trailer.</p></div></div>
        ${tableMarkup(state.data.trips || [], RESOURCE_CONFIG.trips.columns, RESOURCE_CONFIG.trips.api, { empty: "No historical trip records", rowAction: "trip-details", editTrips: true })}</section>`
    : "";
  return `
    ${header("LOCATION DISPATCH", "Departure → Arrival", "One movement ID. The receiving dispatcher verifies the manifest before arrival; only admins finalize financial trips.", '<button class="button button-secondary" data-action="dispatch-reload" type="button">Refresh</button>')}
    <section class="panel records-panel dispatch-queue-panel">
      <div class="panel-heading records-heading">
        <div><p class="eyebrow">MOVEMENT QUEUES</p><h2>${tab === "departures" ? "Departures" : tab === "arrivals" ? "Arrivals" : "Completed Trips"}</h2></div>
        <label class="search-box"><span class="sr-only">Search movements</span><span aria-hidden="true">⌕</span><input type="search" id="dispatch-search" placeholder="Search movements" value="${escapeHtml(state.dispatch.search)}" /></label>
      </div>
      <nav class="trip-view-tabs" aria-label="Dispatch workflow">
        ${[["departures", "Departures"], ["arrivals", "Arrivals"], ["completed", "Completed Trips"]].map(([key, label]) =>
          `<button class="trip-view-tab ${tab === key ? "trip-view-tab-active" : ""}" type="button" data-action="dispatch-tab" data-tab="${key}" aria-pressed="${tab === key}">${label}</button>`,
        ).join("")}
      </nav>
      <p class="record-count">${formatNumber(state.dispatch.total)} ${state.dispatch.total === 1 ? "movement" : "movements"}</p>
      ${listMarkup}
    </section>
    ${tab === "completed" ? `${legacyRows}${tripDetailsDialogMarkup()}` : ""}`;
}

function tripRecordsQueryKey() {
  const { search, date_from, date_to, origin, destination, driver, load_type, status, page, page_size, sort, sort_dir } =
    state.tripRecords;
  return JSON.stringify({
    search, date_from, date_to, origin, destination, driver,
    load_type, status, page, page_size, sort, sort_dir,
  });
}

async function loadTripRecords({ force = false } = {}) {
  const key = tripRecordsQueryKey();
  const records = state.tripRecords;
  if (records.loading || (!force && records.requestedKey === key && !records.error)) return;
  records.requestedKey = key;
  records.loading = true;
  records.error = "";
  render();

  const params = new URLSearchParams();
  for (const [keyName, value] of Object.entries({
    search: records.search,
    date_from: records.date_from,
    date_to: records.date_to,
    origin: records.origin,
    destination: records.destination,
    driver: records.driver,
    load_type: records.load_type,
    status: records.status,
    page: records.page,
    page_size: records.page_size,
    sort: records.sort,
    sort_dir: records.sort_dir,
  })) {
    if (value !== "") params.set(keyName, String(value));
  }

  try {
    const result = await api(`/api/admin/trip-records?${params.toString()}`);
    if (key !== tripRecordsQueryKey()) return;
    records.records = result.records || [];
    records.total = Number(result.total || 0);
    records.summary = result.summary || null;
    records.driverRouteSummary = result.driver_route_summary || [];
    records.filters = result.filters || records.filters;
  } catch (error) {
    if (key === tripRecordsQueryKey()) records.error = error.message || "Could not load trip records.";
  } finally {
    if (key === records.requestedKey) {
      records.loading = false;
      if (
        state.page === "trip-records"
        || (state.page === "settings" && state.settings.section === "duplicate-trips")
      ) render();
    }
  }
}

async function scanTripDuplicates() {
  const scan = state.tripRecords.duplicateScan;
  if (scan.loading) return;
  scan.loading = true;
  scan.error = "";
  render();
  try {
    const result = await api("/api/admin/trip-duplicates");
    scan.groups = result.groups || [];
    scan.keepers = {};
    scan.scanned = true;
  } catch (error) {
    scan.error = error.message || "Could not scan all trips for duplicates.";
  } finally {
    scan.loading = false;
    if (
      state.page === "trip-records"
      || (state.page === "settings" && state.settings.section === "duplicate-trips")
    ) render();
  }
}

function renderDriverRouteSummary(rows) {
  const routes = new Map();
  const drivers = new Map();
  for (const row of rows) {
    const routeNumber = row.route_number != null && row.route_number !== "" ? String(row.route_number) : null;
    const routeLabel = routeNumber ? `Route ${routeNumber}` : "Route —";
    const route = {
      label: routeLabel,
      origin: row.origin || "Unknown origin",
      destination: row.destination || "Unknown destination",
    };
    const routeKey = JSON.stringify([
      routeNumber || routeLabel,
      route.origin,
      route.destination,
    ]);
    routes.set(routeKey, route);
    const driverName = row.driver_name || "Unassigned driver";
    if (!drivers.has(driverName)) drivers.set(driverName, new Map());
    drivers.get(driverName).set(routeKey, Number(row.total_trips) || 0);
  }

  const routeEntries = [...routes.entries()];
  const driverEntries = [...drivers.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  );
  const table = routeEntries.length
    ? `<div class="trip-driver-route-summary-wrap"><table class="trip-record-table trip-driver-route-summary-table" aria-label="Trip counts by driver and route">
        <thead><tr>
          <th scope="col">Driver</th>
          ${routeEntries.map(([, route]) => `<th scope="col">${escapeHtml(route.label)}</th>`).join("")}
          <th scope="col" class="trip-driver-route-summary-total-heading">Total</th>
        </tr></thead>
        <tbody>${driverEntries.map(([driverName, counts]) => {
          const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
          return `<tr>
            <th scope="row">${escapeHtml(driverName)}</th>
            ${routeEntries.map(([routeKey]) => `<td>${formatNumber(counts.get(routeKey) || 0)}</td>`).join("")}
            <td><strong>${formatNumber(total)}</strong></td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>`
    : '<div class="empty-state"><strong>No trip counts to summarize</strong><small>Trips matching the current filters will appear here.</small></div>';

  const legend = routeEntries.length
    ? `<p class="trip-route-legend"><strong>Route Legend:</strong> ${routeEntries.map(([, route]) => `${escapeHtml(route.label)} = ${escapeHtml(`${route.origin} → ${route.destination}`)}`).join(" &nbsp;|&nbsp; ")}</p>`
    : "";

  return `<section class="panel trip-driver-route-summary-panel" aria-label="Summary per driver">
    <div class="panel-heading"><div><p class="eyebrow">TRIP COUNTS</p><h2>Summary per driver</h2><p class="trip-driver-route-summary-note">Number of trips made by each driver on each route.</p></div></div>
    ${legend}${table}
  </section>`;
}

const TRIP_REPORT_TYPES = {
  all: "All Trips",
  driver: "By Driver",
  origin: "By Origin",
  destination: "By Destination",
  truck: "By Truck",
  trailer: "By Trailer",
};

async function loadTripReportOptions({ force = false } = {}) {
  const report = state.tripReport;
  if (report.optionsLoading || (!force && (report.options || report.optionsAttempted))) return;
  report.optionsLoading = true;
  report.optionsAttempted = true;
  report.optionsError = "";
  try {
    report.options = await api("/api/admin/trip-reports/options");
  } catch (error) {
    report.optionsError = error.message === "Not found" || error.message?.includes("(404)")
      ? "The Trip Reports endpoint is missing from the running Flask server. Stop the old server process, start app.py from this project folder, and refresh this page."
      : error.message || "Could not load trip report filters.";
  } finally {
    report.optionsLoading = false;
    if (state.page === "trip-reports") render();
  }
}

function tripReportQueryKey() {
  const { report_type, date_from, date_to, driver_ids, truck_ids, origins,
    trailer_ids, destinations, routes, statuses, search, page, page_size } = state.tripReport;
  return JSON.stringify({
    report_type, date_from, date_to, driver_ids, truck_ids, trailer_ids, origins,
    destinations, routes, statuses, search, page, page_size,
  });
}

function tripReportActiveFilterCount(report = state.tripReport) {
  return [
    report.report_type !== "all",
    report.date_from,
    report.date_to,
    report.search.trim(),
    ...report.driver_ids,
    ...report.truck_ids,
    ...report.trailer_ids,
    ...report.origins,
    ...report.destinations,
    ...report.routes,
    ...report.statuses,
  ].filter(Boolean).length;
}

async function loadTripReportPreview({ force = false } = {}) {
  const report = state.tripReport;
  const key = tripReportQueryKey();
  if (report.loading || (!force && report.requestKey === key)) return;
  report.requestKey = key;
  report.loading = true;
  report.error = "";
  render();
  const params = new URLSearchParams({
    report_type: report.report_type,
    page: String(report.page),
    page_size: String(report.page_size),
    search: report.search,
    date_from: report.date_from,
    date_to: report.date_to,
  });
  for (const [field, values] of [
    ["driver_id", report.driver_ids],
    ["truck_id", report.truck_ids],
    ["trailer_id", report.trailer_ids],
    ["origin", report.origins],
    ["destination", report.destinations],
    ["route", report.routes],
    ["status", report.statuses],
  ]) {
    values.forEach((value) => params.append(field, String(value)));
  }
  try {
    const result = await api(`/api/admin/trip-reports?${params.toString()}`);
    if (key !== tripReportQueryKey()) return;
    report.records = result.records || [];
    report.total = Number(result.total || 0);
    report.summary = result.summary || null;
    report.filtersDirty = false;
  } catch (error) {
    if (key === tripReportQueryKey()) {
      report.error = error.message || "Could not load the trip report preview.";
    }
  } finally {
    if (key === report.requestKey) {
      report.loading = false;
      if (state.page === "trip-reports") render();
    }
  }
}

function tripReportFilterSelect(key, label, values, selected, getValue, getLabel) {
  const choices = (values || []).map((item) => ({
    value: String(getValue(item)),
    label: String(getLabel(item)),
  }));
  const selectedLabels = choices
    .filter((choice) => selected.includes(choice.value))
    .map((choice) => choice.label);
  const summary = selectedLabels.length
    ? `${selectedLabels.length} selected`
    : `All ${label.toLowerCase()}`;
  const options = choices.length
    ? choices.map((choice) => `
        <label class="trip-report-dropdown-option">
          <input type="checkbox" data-trip-report-filter="${key}" value="${escapeHtml(choice.value)}" ${selected.includes(choice.value) ? "checked" : ""} />
          <span>${escapeHtml(choice.label)}</span>
        </label>`).join("")
    : '<p class="trip-report-dropdown-empty">No options available</p>';
  return `<details class="trip-report-dropdown">
    <summary class="trip-report-dropdown-summary" aria-label="${label}">
      <span>${label}</span><span class="trip-report-dropdown-value" data-trip-report-dropdown-value="${key}">${escapeHtml(summary)}</span>
    </summary>
    <div class="trip-report-dropdown-menu">${options}</div>
  </details>`;
}

function groupTripReportRecords(records, groupBy) {
  const groups = new Map();
  for (const trip of records) {
    const name = String(trip.driver_name || "").trim().replace(/\s+/g, " ");
    let label;
    let identity;
    if (groupBy === "driver") {
      label = name || "Unassigned driver";
      identity = label.toLocaleLowerCase();
    } else if (groupBy === "origin") {
      label = String(trip.origin || "").trim() || "Unknown origin";
      identity = label.toLocaleLowerCase();
    } else if (groupBy === "destination") {
      label = String(trip.destination || "").trim() || "Unknown destination";
      identity = label.toLocaleLowerCase();
    } else if (groupBy === "truck") {
      label = String(trip.truck_plate || "").trim() || "Unknown truck";
      identity = trip.truck_id ?? label.toLocaleLowerCase();
    } else if (groupBy === "trailer") {
      label = String(trip.trailer_plate || "").trim() || "No trailer";
      identity = trip.trailer_id ?? label.toLocaleLowerCase();
    } else {
      label = "All Trips";
      identity = "all";
    }
    const key = `${groupBy}:${identity}`;
    if (!groups.has(key)) {
      groups.set(key, { name: label, records: [] });
    }
    groups.get(key).records.push(trip);
  }
  return Array.from(groups.values()).sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
}

function tripReportRouteIdentifier(trip) {
  const routeNumber = trip.route_number;
  return routeNumber == null || !String(routeNumber).trim()
    ? ""
    : String(routeNumber).trim();
}

function tripReportRouteKey(identifier, origin, destination) {
  const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return [normalize(identifier), normalize(origin), normalize(destination)].join("\u0000");
}

function tripReportGroupedTables(records, groupBy) {
  const tripHeaders = [
    "Trip Count", "Trip Date", "Driver", "Truck", "Trailer", "Shipment / ISM",
    "Origin", "Destination", "Time In", "Time Out",
  ];
  const tripTable = (groupTrips, includeRoute = false) => {
    const headers = [
      ...(includeRoute ? ["Route", "Route Description"] : []),
      ...tripHeaders,
    ];
    const routeLookup = new Map(
      routes.map((route) => [route.key, route]),
    );
    return `
    <div class="table-wrap trip-report-preview-wrap"><table class="trip-record-table">
      <thead><tr>${headers.map((label) => `<th>${label}</th>`).join("")}</tr></thead>
      <tbody>${groupTrips.map((item) => {
        const route = routeLookup.get(tripReportRouteKey(
          tripReportRouteIdentifier(item), item.origin, item.destination,
        ));
        return `<tr>
        ${includeRoute ? `<td>${escapeHtml(route?.label || "—")}</td><td>${escapeHtml(route ? `${route.origin} → ${route.destination}` : "—")}</td>` : ""}
        <td>${escapeHtml(item.trip_count == null ? "—" : formatNumber(item.trip_count))}</td>
        <td>${escapeHtml(item.trip_date || item.shipment_date || "—")}</td>
        <td>${escapeHtml(item.driver_name || "—")}</td>
        <td>${escapeHtml(item.truck_plate || "—")}</td>
        <td>${escapeHtml(item.trailer_plate || "—")}</td>
        <td>${escapeHtml(item.ism_no || "—")}</td>
        <td>${escapeHtml(item.origin || "—")}</td><td>${escapeHtml(item.destination || "—")}</td>
        <td>${escapeHtml(item.time_in || "—")}</td><td>${escapeHtml(item.time_out || "—")}</td>
      </tr>`;
      }).join("")}</tbody>
    </table></div>`;
  };

  const routeGroups = new Map();
  for (const trip of records) {
    const origin = String(trip.origin || "").trim().replace(/\s+/g, " ");
    const destination = String(trip.destination || "").trim().replace(/\s+/g, " ");
    const identifier = tripReportRouteIdentifier(trip);
    const key = tripReportRouteKey(identifier, origin, destination);
    if (!routeGroups.has(key)) {
      routeGroups.set(key, {
        key,
        identifier,
        origin: origin || "Unknown origin",
        destination: destination || "Unknown destination",
        records: [],
      });
    }
    routeGroups.get(key).records.push(trip);
  }
  const routes = Array.from(routeGroups.values()).sort((left, right) =>
    `${left.origin}\u0000${left.destination}\u0000${left.identifier}`.localeCompare(
      `${right.origin}\u0000${right.destination}\u0000${right.identifier}`,
      undefined,
      { sensitivity: "base" },
    ));
  routes.forEach((route) => {
    route.label = route.identifier ? `Route ${route.identifier}` : "Route —";
  });
  const driverGroups = groupTripReportRecords(records, "driver");
  const routeChunkSize = routes.length || 1;
  const driverRouteSummary = Array.from(
    { length: Math.ceil(routes.length / routeChunkSize) },
    (_, chunkIndex) => {
      const routeChunk = routes.slice(
        chunkIndex * routeChunkSize,
        (chunkIndex + 1) * routeChunkSize,
      );
      return `
        <section class="trip-report-section">
          <h3>Summary Per Driver${routes.length > routeChunkSize
            ? ` · Routes ${chunkIndex * routeChunkSize + 1}–${chunkIndex * routeChunkSize + routeChunk.length}`
            : ""}</h3>
          <p class="trip-route-legend"><strong>Route Legend:</strong> ${routeChunk.map((route) => `${escapeHtml(route.label)} = ${escapeHtml(`${route.origin} → ${route.destination}`)}`).join(" &nbsp;|&nbsp; ")}</p>
          <div class="table-wrap"><table class="trip-record-table trip-driver-route-summary-table">
            <thead>
              <tr><th>Driver</th>${routeChunk.map((route) => `<th>${escapeHtml(route.label)}</th>`).join("")}<th>No. of Trips</th></tr>
            </thead>
            <tbody>${driverGroups.map((driver) => `<tr>
              <th scope="row">${escapeHtml(driver.name)}</th>
              ${routeChunk.map((route) => `<td>${formatNumber(route.records.filter((trip) => driver.records.includes(trip)).length)}</td>`).join("")}
              <td><strong>${formatNumber(driver.records.length)}</strong></td>
            </tr>`).join("")}</tbody>
          </table></div>
        </section>`;
    },
  ).join("");
  const routeSummary = `
    <section class="trip-report-section">
      <h3>Route Summary</h3>
      <div class="table-wrap"><table class="trip-record-table trip-report-summary-table">
        <thead><tr><th>Route</th><th>Route Description</th><th>Total Trips</th></tr></thead>
        <tbody>${routes.map((route) => `<tr>
          <td>${escapeHtml(route.label)}</td>
          <td>${escapeHtml(`${route.origin} → ${route.destination}`)}</td>
          <td>${formatNumber(route.records.length)}</td>
        </tr>`).join("")}</tbody>
      </table></div>
    </section>`;

  if (groupBy !== "driver") {
    return `${driverRouteSummary}${routeSummary}<section class="trip-report-section">
      <h3>Route Details</h3>
      ${tripTable(records, true)}
    </section>`;
  }
  const driverSections = driverGroups.map((driver) => {
    const driverRouteRecords = new Map();
    for (const trip of driver.records) {
      const key = tripReportRouteKey(
        tripReportRouteIdentifier(trip), trip.origin, trip.destination,
      );
      if (!driverRouteRecords.has(key)) driverRouteRecords.set(key, []);
      driverRouteRecords.get(key).push(trip);
    }
    const routeRows = routes
      .filter((route) => driverRouteRecords.has(route.key))
      .map((route) => ({
        ...route,
        records: driverRouteRecords.get(route.key),
      }));
    return `<section class="trip-report-section trip-report-driver-section">
      <h3>Driver: ${escapeHtml(driver.name)} <span>(${formatNumber(driver.records.length)} trips)</span></h3>
      ${tripTable(driver.records, true)}
      <h4>Movement Summary</h4>
      <div class="table-wrap"><table class="trip-record-table trip-report-summary-table">
        <thead><tr><th>Route</th><th>Route Description</th><th>Total Trips</th></tr></thead>
        <tbody>${routeRows.map((route) => {
          return `<tr><td>${escapeHtml(route.label)}</td><td>${escapeHtml(`${route.origin} → ${route.destination}`)}</td><td>${formatNumber(route.records.length)}</td></tr>`;
        }).join("")}</tbody>
      </table></div>
    </section>`;
  }).join("");
  return `${driverRouteSummary}<section class="trip-report-section"><h3>Per-Driver Trips and Movement</h3>${driverSections}</section>`;
}

function renderTripReports() {
  if (state.data?.user?.role !== "administrator") {
    return `${header("REPORTS & ANALYTICS", "Trip Reports", "Administrator access is required.")}<section class="error-card"><p>Only administrators can generate trip reports.</p></section>`;
  }
  const report = state.tripReport;
  if (!report.options && !report.optionsLoading && !report.optionsAttempted) {
    loadTripReportOptions();
  }

  const reportOptions = report.options || {};
  const reportActiveFilters = tripReportActiveFilterCount(report);
  const reportDatePart = [report.date_from, report.date_to].filter(Boolean).join("_to_")
    || new Date().toISOString().slice(0, 10);
  const reportPreview = report.loading
    ? '<div class="empty-state"><strong>Loading filtered report…</strong></div>'
    : report.error
      ? `<section class="error-card"><p>${escapeHtml(report.error)}</p></section>`
      : report.requestKey && !report.filtersDirty
        ? report.records.length
          ? tripReportGroupedTables(report.records, report.report_type)
          : '<div class="empty-state"><strong>No trips match these filters</strong><small>Change one or more filters and preview again.</small></div>'
        : '<div class="empty-state"><strong>Choose report filters</strong><small>Apply filters to preview matching trips before exporting.</small></div>';

  return `
    ${header("REPORTS & ANALYTICS", "Trip Reports", "Create and export filtered trip reports.")}
    <section class="panel trip-report-panel" aria-labelledby="trip-report-title">
      <div class="panel-heading records-heading trip-report-heading">
        <div><p class="eyebrow">TRIP REPORTS</p><h2 id="trip-report-title">Trip Reports</h2><p class="muted-copy">Review trips by route and driver, then export the filtered report to Excel or PDF.</p></div>
        <div class="trip-report-actions">
          <button class="button button-primary" type="button" data-action="trip-report-apply" ${report.loading || report.exporting ? "disabled" : ""}>Preview Report</button>
          <button class="button button-secondary" type="button" data-action="trip-report-clear" ${report.loading || report.exporting ? "disabled" : ""}>Clear filters</button>
          <button class="button button-secondary" type="button" data-action="trip-report-generate-pdf" ${report.loading || report.exporting || report.filtersDirty || !report.total ? "disabled" : ""}>${report.exporting === "pdf" ? "Generating PDF…" : "Export to PDF (.pdf)"}</button>
          <button class="button button-secondary" type="button" data-action="trip-report-excel" ${report.loading || report.exporting || report.filtersDirty || !report.total ? "disabled" : ""}>${report.exporting === "excel" ? "Generating Excel…" : "Export to Excel (.xlsx)"}</button>
          ${report.generatedPdfUrl && !report.filtersDirty ? `<a class="button button-secondary" href="${report.generatedPdfUrl}" download="Trip_Report_${escapeHtml(reportDatePart)}_${escapeHtml(report.report_type)}.pdf">Download PDF</a><button class="button button-secondary" type="button" data-action="trip-report-print">Print Report</button>` : ""}
        </div>
      </div>
      ${report.optionsLoading ? '<p class="record-count">Loading report filter options…</p>' : ""}
      ${report.optionsError ? `<section class="error-card"><p>${escapeHtml(report.optionsError)}</p><button class="button button-secondary button-small" type="button" data-action="trip-report-options-retry">Retry filter options</button></section>` : ""}
      <details class="trip-report-filter-disclosure" ${report.filters_open ? "open" : ""}>
        <summary class="trip-report-filter-summary">
          <span>Filters</span>
          <span class="trip-report-filter-indicator">${reportActiveFilters ? `${reportActiveFilters} selected` : "No filters selected"}</span>
        </summary>
        <div class="trip-report-basic-filters" aria-label="Trip report options">
          <label class="form-field"><span>Report grouping</span><select data-trip-report-filter="report_type">${Object.entries(TRIP_REPORT_TYPES).map(([value, label]) => `<option value="${value}" ${report.report_type === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
          <label class="form-field"><span>Shipment date from</span><input type="date" data-trip-report-filter="date_from" value="${escapeHtml(report.date_from)}" /></label>
          <label class="form-field"><span>Shipment date to</span><input type="date" data-trip-report-filter="date_to" value="${escapeHtml(report.date_to)}" /></label>
          <label class="form-field"><span>Search</span><input type="search" data-trip-report-filter="search" value="${escapeHtml(report.search)}" placeholder="ISM, trip ID, driver, plate…" /></label>
        </div>
        <div class="trip-report-filters" aria-label="Additional trip report filters">
          ${tripReportFilterSelect("driver_ids", "Drivers", reportOptions.drivers, report.driver_ids, (item) => item.id, (item) => item.name)}
          ${tripReportFilterSelect("truck_ids", "Vehicles", reportOptions.trucks, report.truck_ids, (item) => item.id, (item) => item.plate_number)}
          ${tripReportFilterSelect("trailer_ids", "Trailers", reportOptions.trailers, report.trailer_ids, (item) => item.id, (item) => item.plate_number)}
          ${tripReportFilterSelect("origins", "Origins", reportOptions.origins, report.origins, (item) => item, (item) => item)}
          ${tripReportFilterSelect("destinations", "Destinations", reportOptions.destinations, report.destinations, (item) => item, (item) => item)}
          ${tripReportFilterSelect("routes", "Routes", reportOptions.routes, report.routes, (item) => item.value, (item) => item.label)}
          ${tripReportFilterSelect("statuses", "Trip status", reportOptions.statuses, report.statuses, (item) => item.value, (item) => item.label)}
        </div>
      </details>
      <div class="trip-report-summary">
        <strong>${formatNumber(report.total)} trips</strong><span>·</span>
        <span>${formatNumber(report.total_unique_routes || 0)} unique routes</span><span>·</span>
        <span>${formatNumber(report.total_drivers || 0)} drivers</span><span>·</span>
        ${report.summary?.distance_trip_count ? `<span>from ${formatNumber(report.summary.distance_trip_count)} trips with odometer readings</span>` : ""}
      </div>
      <div class="trip-report-preview">${reportPreview}</div>
    </section>`;
}

function tripReportQueryString() {
  const report = state.tripReport;
  const params = new URLSearchParams({
    report_type: report.report_type,
    search: report.search,
    date_from: report.date_from,
    date_to: report.date_to,
  });
  for (const [field, values] of [
    ["driver_id", report.driver_ids],
    ["truck_id", report.truck_ids],
    ["trailer_id", report.trailer_ids],
    ["origin", report.origins],
    ["destination", report.destinations],
    ["route", report.routes],
    ["status", report.statuses],
  ]) {
    values.forEach((value) => params.append(field, String(value)));
  }
  return params.toString();
}

function releaseTripReportPdf() {
  const report = state.tripReport;
  if (report.generatedPdfUrl) URL.revokeObjectURL(report.generatedPdfUrl);
  report.generatedPdfUrl = "";
}

function markTripReportDirty() {
  const report = state.tripReport;
  report.filtersDirty = true;
  report.total = 0;
  report.records = [];
  report.summary = null;
  report.requestKey = "";
  report.loading = false;
  report.error = "";
  releaseTripReportPdf();
  const summary = view.querySelector(".trip-report-summary");
  if (summary) summary.innerHTML = "<strong>Filters changed</strong><span>Preview again to refresh the report.</span>";
  const preview = view.querySelector(".trip-report-preview");
  if (preview) preview.innerHTML = '<div class="empty-state"><strong>Preview required</strong><small>Apply filters to see matching trips.</small></div>';
  const activeFilters = tripReportActiveFilterCount(report);
  const filterIndicator = view.querySelector(".trip-report-filter-indicator");
  if (filterIndicator) {
    filterIndicator.textContent = activeFilters
      ? `${activeFilters} selected`
      : "No filters selected";
  }
  view.querySelectorAll('[data-action="trip-report-generate-pdf"], [data-action="trip-report-excel"]').forEach((button) => {
    button.disabled = true;
  });
  view.querySelectorAll('[data-action="trip-report-print"], a[download^="trip-report-"]').forEach((element) => {
    element.remove();
  });
}

async function downloadTripReport(format) {
  const report = state.tripReport;
  if (report.exporting) return;
  report.error = "";
  if (report.total < 1) {
    report.error = "Apply filters and preview at least one trip before exporting.";
    render();
    return;
  }
  const action = format === "pdf" ? "pdf" : "excel";
  report.exporting = format;
  render();
  try {
    const response = await fetch(`/api/admin/trip-reports/${action}?${tripReportQueryString()}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `Report export failed (${response.status}).`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const datePart = [report.date_from, report.date_to].filter(Boolean).join("_to_")
      || new Date().toISOString().slice(0, 10);
    const serverFilename = response.headers.get("Content-Disposition")
      ?.match(/filename="?([^";]+)"?/i)?.[1];
    if (format === "pdf") {
      releaseTripReportPdf();
      report.generatedPdfUrl = url;
      const link = document.createElement("a");
      link.href = url;
      link.download = serverFilename
        || `Trip_Report_${datePart}_${report.report_type}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.download = serverFilename || `Trip_Report_${datePart}.xlsx`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    report.error = error.message || "Could not export this trip report.";
  } finally {
    report.exporting = "";
    if (state.page === "trip-reports") render();
  }
}

function tripRecordFilterOptions(values, selected, label, valueFor) {
  return `<option value="">All ${label}</option>${values.map((item) => {
    const value = valueFor(item);
    return `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? "selected" : ""}>${escapeHtml(typeof item === "object" ? item.name : item)}</option>`;
  }).join("")}`;
}

function tripRecordStatusLabel(status) {
  return ({
    completed: "Completed",
    awaiting_arrival: "Awaiting arrival",
    arrival_submitted: "Arrival submitted",
    needs_correction: "Needs correction",
    recorded: "Recorded",
  })[status] || status || "Unknown";
}

function tripRecordSortButton(label, field) {
  const records = state.tripRecords;
  const selected = records.sort === field;
  const direction = selected ? records.sort_dir : "";
  const ariaSort = selected
    ? (direction === "asc" ? "ascending" : "descending")
    : "none";
  return `<th scope="col" aria-sort="${ariaSort}"><button class="text-button trip-record-sort" type="button" data-action="trip-record-sort" data-sort="${field}">${label}${selected ? (direction === "asc" ? " ↑" : " ↓") : ""}</button></th>`;
}

function renderDuplicateTripSettings() {
  const duplicateScan = state.tripRecords.duplicateScan;
  const duplicateMarkup = duplicateScan.loading
    ? '<div class="empty-state"><strong>Scanning all trips…</strong><small>Checking every recorded trip, not just this page or the current filters.</small></div>'
    : duplicateScan.error
      ? `<section class="error-card"><p>${escapeHtml(duplicateScan.error)}</p><button class="button button-secondary" type="button" data-action="trip-duplicates-scan">Retry scan</button></section>`
      : duplicateScan.scanned && !duplicateScan.groups.length
        ? '<div class="empty-state"><strong>No duplicate ISM numbers found</strong><small>Every trip with a non-empty ISM number was checked.</small></div>'
        : duplicateScan.groups.map((group) => `
          <section class="trip-duplicate-group" aria-labelledby="trip-duplicate-${escapeHtml(group.key)}">
            <div class="trip-group-heading">
              <h3 id="trip-duplicate-${escapeHtml(group.key)}">ISM ${escapeHtml(group.ism_no)}</h3>
              <span class="record-count">${group.trips.length} matching trips</span>
            </div>
            <div class="table-wrap">
              <table class="data-table trip-duplicate-table">
                <thead><tr><th scope="col">Trip Count</th><th scope="col">Trip ID</th><th scope="col">Shipment date</th><th scope="col">Route</th><th scope="col">Driver</th><th scope="col">Truck / trailer</th><th scope="col">Decision</th></tr></thead>
                <tbody>${group.trips.map((trip) => {
                  const keeperId = duplicateScan.keepers[group.key];
                  const isKeeper = String(keeperId) === String(trip.id);
                  const canDelete = keeperId && !isKeeper;
                  return `<tr class="${isKeeper ? "trip-duplicate-keeper" : ""}">
                    <td data-label="Trip Count">${trip.trip_count == null ? "—" : formatNumber(trip.trip_count)}</td>
                    <td data-label="Trip ID">#${escapeHtml(trip.id)}</td>
                    <td data-label="Shipment date">${escapeHtml(trip.shipment_date || trip.trip_date || "—")}</td>
                    <td data-label="Route">${escapeHtml([trip.origin, trip.destination].filter(Boolean).join(" → ") || "—")}</td>
                    <td data-label="Driver">${escapeHtml(trip.driver_name || "—")}</td>
                    <td data-label="Truck / trailer">${escapeHtml([trip.truck_plate, trip.trailer_plate].filter(Boolean).join(" / ") || "—")}</td>
                    <td data-label="Decision"><label class="trip-duplicate-keep"><input type="radio" name="keep-${escapeHtml(group.key)}" value="${escapeHtml(trip.id)}" data-trip-duplicate-keep="${escapeHtml(group.key)}" ${isKeeper ? "checked" : ""} /><span>Keep this trip</span></label>${canDelete ? `<button class="button button-secondary button-small trip-duplicate-delete" type="button" data-action="trip-duplicate-delete" data-group-key="${escapeHtml(group.key)}" data-trip-id="${escapeHtml(trip.id)}">Delete this trip</button>` : ""}</td>
                  </tr>`;
                }).join("")}</tbody>
              </table>
            </div>
            ${!duplicateScan.keepers[group.key] ? '<p class="trip-duplicate-guidance">Choose the trip to keep before deleting any other match.</p>' : ""}
          </section>`).join("");
  return `
    <section class="panel trip-duplicate-panel">
      <div class="panel-heading">
        <div><p class="eyebrow">DATA CLEANUP</p><h2>Duplicate trips</h2><p class="muted-copy">Scan every trip for repeated, non-empty ISM numbers. Select one trip to keep before deleting another.</p></div>
        <button class="button button-secondary" type="button" data-action="trip-duplicates-scan" ${duplicateScan.loading ? "disabled" : ""}>${duplicateScan.loading ? "Scanning…" : duplicateScan.scanned ? "Scan again" : "Scan all trips"}</button>
      </div>
      ${duplicateScan.scanned || duplicateScan.loading || duplicateScan.error ? duplicateMarkup : '<p class="trip-duplicate-guidance">No scan has been run yet. The scan is not limited by the filters or page below.</p>'}
    </section>`;
}

function renderTripRecords() {
  if (state.data?.user?.role !== "administrator") {
    return `${header("OPERATIONS", "Trip Records", "Administrator access is required.")}<section class="error-card"><p>Only administrators can view trip records.</p></section>`;
  }
  const records = state.tripRecords;
  const summary = records.summary || {};
  const activeFilterCount = [
    records.date_from,
    records.date_to,
    records.origin,
    records.destination,
    records.driver,
    records.load_type,
    records.status,
  ].filter(Boolean).length;
  const totalPages = Math.max(1, Math.ceil(records.total / records.page_size));
  const table = records.loading
    ? '<div class="empty-state"><strong>Loading trip records…</strong></div>'
    : records.error
      ? `<section class="error-card"><p>${escapeHtml(records.error)}</p><button class="button button-secondary" type="button" data-action="trip-record-retry">Retry</button></section>`
      : records.records.length
        ? `<div class="table-wrap trip-record-table-wrap"><table class="trip-record-table">
          <thead><tr>
            <th scope="col">Trip Count</th>
            ${tripRecordSortButton("Trip ID", "trip_id")}
            <th scope="col">ISM Number</th>
            ${tripRecordSortButton("Origin", "origin")}
            ${tripRecordSortButton("Destination", "destination")}
            ${tripRecordSortButton("Driver", "driver")}
            <th scope="col">Truck Plate</th><th scope="col">Trailer Plate</th>
            <th scope="col">Load Type</th><th scope="col">Pallets</th>
            <th scope="col">Time Out</th><th scope="col">Time In</th>
            ${tripRecordSortButton("Route Rate / Trip Revenue", "rate")}
            ${tripRecordSortButton("Trip Status", "status")}
            <th scope="col">Dispatcher</th>
            ${tripRecordSortButton("Date Recorded", "recorded_at")}
            <th scope="col">Action</th>
          </tr></thead><tbody>${records.records.map((record) => `
            <tr tabindex="0" class="clickable-row" data-action="trip-record-detail" data-id="${escapeHtml(record.id)}" aria-label="View trip ${escapeHtml(record.ism_no || record.id)} details">
              <td data-label="Trip Count">${(record.trip_count ?? record.details?.trip_count) == null ? "—" : formatNumber(record.trip_count ?? record.details?.trip_count)}</td>
              <td data-label="Trip ID">${escapeHtml(record.id)}</td>
              <td data-label="ISM Number">${escapeHtml(record.ism_no || "—")}</td>
              <td data-label="Origin">${escapeHtml(record.origin || "—")}</td>
              <td data-label="Destination">${escapeHtml(record.destination || "—")}</td>
              <td data-label="Driver">${escapeHtml(record.driver_name || "—")}</td>
              <td data-label="Truck Plate">${escapeHtml(record.truck_plate || "—")}</td>
              <td data-label="Trailer Plate">${escapeHtml(record.trailer_plate || "—")}</td>
              <td data-label="Load Type">${escapeHtml(record.load_type === "NO_LOAD" ? "No load" : record.load_type || "—")}</td>
              <td data-label="Pallets">${record.pallet_quantity == null ? "—" : formatNumber(record.pallet_quantity)}</td>
              <td data-label="Time Out">${escapeHtml(record.departure_at ? dispatchDateTime(record.departure_at) : record.time_out || "—")}</td>
              <td data-label="Time In">${escapeHtml(record.arrival_at ? dispatchDateTime(record.arrival_at) : record.time_in || "—")}</td>
              <td data-label="Route Rate / Trip Revenue">${record.route_rate == null ? "—" : escapeHtml(formatCurrency(record.route_rate))}${record.revenue_status ? `<small class="trip-record-subvalue">${escapeHtml(record.revenue_status)}</small>` : ""}</td>
              <td data-label="Trip Status"><span class="badge badge-${escapeHtml(record.status)}">${escapeHtml(tripRecordStatusLabel(record.status))}</span>${record.requires_review ? '<small class="trip-record-subvalue">Review required</small>' : ""}</td>
              <td data-label="Dispatcher">${escapeHtml(record.dispatcher_name || record.dispatcher_email || "—")}</td>
              <td data-label="Date Recorded">${escapeHtml(record.date_recorded || "—")}</td>
              <td data-label="Action"><button class="button button-secondary button-small" data-action="edit-trip-record" data-id="${escapeHtml(record.id)}" type="button">Edit</button></td>
            </tr>`).join("")}</tbody>
          </table></div>`
        : '<div class="empty-state"><span aria-hidden="true">⌁</span><strong>No trips match these filters</strong><small>Adjust your search or filters to see records.</small></div>';

  if (!records.loading && !records.error && records.requestedKey !== tripRecordsQueryKey()) {
    loadTripRecords();
  }

  return `
    ${header("OPERATIONS", "Trip Records", "Search and review all recorded trips, dispatch activity, and financial details.")}
    <section class="trip-record-summary" aria-label="Trip record summary">
      ${statCard("Total trips", formatNumber(summary.total_trips || 0), "blue", "▤")}
      ${statCard("Completed trips", formatNumber(summary.completed_trips || 0), "green", "✓")}
      ${statCard("Pending arrivals", formatNumber(summary.pending_arrivals || 0), "orange", "↗")}
      ${statCard("Trips requiring review", formatNumber(summary.trips_requiring_review || 0), "red", "!")}
    </section>
    <section class="panel records-panel">
      <div class="panel-heading records-heading">
        <div><p class="eyebrow">TRIP RECORDS</p><h2>All trips</h2></div>
        <label class="search-box"><span class="sr-only">Search by ISM, trip ID, driver, or vehicle plate</span><span aria-hidden="true">⌕</span><input id="trip-record-search" type="search" placeholder="Search trips" value="${escapeHtml(records.search)}" /></label>
      </div>
      <details class="trip-record-filter-disclosure" ${records.filters_open ? "open" : ""}>
        <summary class="trip-record-filter-summary">
          <span>Filters</span>
          <span class="trip-record-filter-indicator">${activeFilterCount ? `${activeFilterCount} active` : "Show filters"}</span>
        </summary>
      <div class="trip-record-filters" aria-label="Trip record filters">
        <label class="form-field"><span>Date from</span><input type="date" data-trip-record-filter="date_from" value="${escapeHtml(records.date_from)}" /></label>
        <label class="form-field"><span>Date to</span><input type="date" data-trip-record-filter="date_to" value="${escapeHtml(records.date_to)}" /></label>
        <label class="form-field"><span>Origin</span><select data-trip-record-filter="origin">${tripRecordFilterOptions(records.filters.origins || [], records.origin, "origins", (item) => item)}</select></label>
        <label class="form-field"><span>Destination</span><select data-trip-record-filter="destination">${tripRecordFilterOptions(records.filters.destinations || [], records.destination, "destinations", (item) => item)}</select></label>
        <label class="form-field"><span>Driver</span><select data-trip-record-filter="driver">${tripRecordFilterOptions(records.filters.drivers || [], records.driver, "drivers", (item) => item.id)}</select></label>
        <label class="form-field"><span>Load type</span><select data-trip-record-filter="load_type"><option value="">All load types</option><option value="FULLS" ${records.load_type === "FULLS" ? "selected" : ""}>FULLS</option><option value="EMPTIES" ${records.load_type === "EMPTIES" ? "selected" : ""}>EMPTIES</option><option value="NO_LOAD" ${records.load_type === "NO_LOAD" ? "selected" : ""}>NO LOAD</option></select></label>
        <label class="form-field"><span>Trip status</span><select data-trip-record-filter="status">${tripRecordFilterOptions(records.filters.statuses || [], records.status, "statuses", (item) => item)}</select></label>
        <label class="form-field"><span>Rows per page</span><select data-trip-record-filter="page_size">${[10, 25, 50, 100].map((size) => `<option value="${size}" ${records.page_size === size ? "selected" : ""}>${size}</option>`).join("")}</select></label>
      </div>
      </details>
      <p class="record-count">${formatNumber(records.total)} ${records.total === 1 ? "trip" : "trips"}${records.loading ? " · Loading…" : ""}</p>
      ${table}
      ${!records.loading && !records.error && records.total ? `<nav class="pagination trip-record-pagination" aria-label="Trip records pages">
        <button class="button button-secondary button-small" type="button" data-action="trip-record-page" data-page="${Math.max(1, records.page - 1)}" ${records.page <= 1 ? "disabled" : ""}>Previous</button>
        <span>Page ${records.page} of ${totalPages}</span>
        <button class="button button-secondary button-small" type="button" data-action="trip-record-page" data-page="${Math.min(totalPages, records.page + 1)}" ${records.page >= totalPages ? "disabled" : ""}>Next</button>
      </nav>` : ""}
    </section>
    ${!records.loading && !records.error ? renderDriverRouteSummary(records.driverRouteSummary) : ""}
    <dialog class="record-dialog trip-record-detail-dialog" aria-labelledby="trip-record-detail-title">
      <div class="dialog-header">
        <div><p class="eyebrow">TRIP DETAILS</p><h2 id="trip-record-detail-title">Trip details</h2></div>
        <button class="icon-button dialog-close" data-action="close-trip-record-detail" type="button" aria-label="Close trip details">×</button>
      </div>
      <div class="trip-record-detail-content"></div>
    </dialog>
    ${tripDetailsDialogMarkup()}`;
}

function openTripRecordDetails(recordId) {
  const record = state.tripRecords.records.find(
    (item) => String(item.id) === String(recordId),
  );
  const dialog = view.querySelector(".trip-record-detail-dialog");
  if (!record || !dialog) return;

  const details = record.details || {};
  const fields = [
    ["Trip ID", record.id],
    ["Trip Count", record.trip_count ?? details.trip_count],
    ["ISM number", record.ism_no],
    ["Trip status", tripRecordStatusLabel(record.status)],
    ["Date recorded", record.date_recorded],
    ["Shipment date", details.shipment_date],
    ["Origin", record.origin],
    ["Destination", record.destination],
    ["Driver", record.driver_name],
    ["Truck plate", record.truck_plate],
    ["Trailer plate", record.trailer_plate],
    ["Load type", record.load_type === "NO_LOAD" ? "No load" : record.load_type],
    ["Pallet quantity", record.pallet_quantity],
    ["Departure", record.departure_at || record.time_out],
    ["Arrival", record.arrival_at || record.time_in],
    ["Route", details.route],
    ["Route number", details.route_number],
    ["Route pair", details.route_pair],
    ["Pallet capacity", details.pallet_capacity],
    ["Route rate / trip revenue", record.route_rate == null ? null : formatCurrency(record.route_rate)],
    ["Revenue status", record.revenue_status],
    ["Trip rate review required", details.trip_rate_review_required ? "Yes" : "No"],
    ["Trailer review required", details.trailer_review_required ? "Yes" : "No"],
    ["Dispatcher", record.dispatcher_name || record.dispatcher_email],
    ["Notes", details.notes],
    ["Load details", details.load_details],
    ["Trip fuel", details.trip_fuel],
  ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "");
  const docs = [];
  if (record.has_trip_manifest) {
    docs.push(`<a class="text-link" href="/api/trips/${encodeURIComponent(record.id)}/manifest" target="_blank" rel="noopener">Trip load manifest</a>`);
  }
  if (record.has_trip_fuel_invoice) {
    docs.push(`<a class="text-link" href="/api/trips/${encodeURIComponent(record.id)}/fuel-invoice" target="_blank" rel="noopener">Trip fuel invoice</a>`);
  }
  if (record.movement_id && record.has_departure_manifest) {
    docs.push(`<a class="text-link" href="/api/dispatch/movements/${encodeURIComponent(record.movement_id)}/documents/departure" target="_blank" rel="noopener">Departure manifest</a>`);
  }
  if (record.movement_id && record.has_arrival_manifest) {
    docs.push(`<a class="text-link" href="/api/dispatch/movements/${encodeURIComponent(record.movement_id)}/documents/arrival" target="_blank" rel="noopener">Arrival manifest</a>`);
  }
  if (record.movement_id && record.has_dispatch_fuel_invoice) {
    docs.push(`<a class="text-link" href="/api/dispatch/movements/${encodeURIComponent(record.movement_id)}/documents/fuel_invoice" target="_blank" rel="noopener">Dispatch fuel invoice</a>`);
  }
  const movement = record.movement || {};
  const fuel = record.fuel || {};
  const detailMarkup = fields.map(([label, value]) => `
    <div class="trip-detail-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
  const movementFields = [
    ["Dispatch status", movement.status],
    ["Departure timestamp", movement.departure_at],
    ["Arrival verified at", movement.arrival_verified_at],
    ["Arrival timestamp", movement.arrival_at],
    ["Fuel allocation", movement.fuel_allocation],
    ["Departure fuel expense", movement.actual_fuel_expense],
    ["Arrival fuel expense", movement.arrival_fuel_expense],
    ["Fuel remarks", movement.fuel_remarks],
  ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "");
  const fuelFields = [
    ["Trip fuel allocation", fuel.fuel_allocation],
    ["Trip actual expense", fuel.actual_expense],
    ["Trip fuel total cost", fuel.total_cost],
    ["Trip fuel remarks", fuel.remarks],
  ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "");

  dialog.querySelector("#trip-record-detail-title").textContent =
    record.ism_no ? `Trip ${record.ism_no}` : `Trip #${record.id}`;
  const content = dialog.querySelector(".trip-record-detail-content");
  content.innerHTML = `
    <section><h3>Trip record</h3><dl class="trip-details-grid">${detailMarkup || "<p>No trip details are available.</p>"}</dl></section>
    ${movementFields.length ? `<section><h3>Departure and arrival</h3><dl class="trip-details-grid">${movementFields.map(([label, value]) => `<div class="trip-detail-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl></section>` : ""}
    ${fuelFields.length ? `<section><h3>Financial details</h3><dl class="trip-details-grid">${fuelFields.map(([label, value]) => `<div class="trip-detail-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl></section>` : ""}
    <section><h3>Supporting documents</h3>${docs.length ? `<div class="trip-record-document-links">${docs.join("")}</div>` : "<p>No supporting documents are attached.</p>"}</section>
    ${state.data?.user?.role === "administrator" ? `<div class="dialog-actions"><button class="button button-primary" data-action="edit-trip-record" data-id="${escapeHtml(record.id)}" type="button">Edit trip</button></div>` : ""}
    <section><h3>Trip edit history</h3><div class="trip-record-edit-history"><p>Loading trip history…</p></div></section>
    ${record.movement_id ? '<section><h3>Dispatch audit history</h3><div class="trip-record-dispatch-history"><p>Loading dispatch history…</p></div></section>' : ""}`;
  closeAllDialogs();
  dialog.showModal();
  loadTripRecordHistory(record, content);
}

async function loadTripRecordHistory(record, content) {
  const editHistory = content.querySelector(".trip-record-edit-history");
  if (editHistory) {
    try {
      const result = await api(`/api/trips/${encodeURIComponent(record.id)}/history`);
      if (editHistory.isConnected) {
        editHistory.innerHTML = renderTripHistory(result.history || []);
      }
    } catch (error) {
      if (editHistory.isConnected) {
        editHistory.innerHTML = `<p class="dialog-error" role="alert">${escapeHtml(error.message || "Could not load trip edit history.")}</p>`;
      }
    }
  }

  const dispatchHistory = content.querySelector(".trip-record-dispatch-history");
  if (!dispatchHistory || !record.movement_id) return;
  try {
    const result = await api(
      `/api/dispatch/movements/${encodeURIComponent(record.movement_id)}/history`,
    );
    if (dispatchHistory.isConnected) {
      const entries = result.history || [];
      dispatchHistory.innerHTML = entries.length
        ? `<ol class="trip-history-list">${entries.map((entry) => `
          <li class="trip-history-entry">
            <div class="trip-history-meta"><strong>${escapeHtml(entry.action || "Movement updated")}</strong><time>${escapeHtml(entry.created_at || "")}</time></div>
            <pre>${escapeHtml(JSON.stringify(entry.details || {}, null, 2))}</pre>
          </li>`).join("")}</ol>`
        : "<p>No dispatch audit events recorded.</p>";
    }
  } catch (error) {
    if (dispatchHistory.isConnected) {
      dispatchHistory.innerHTML = `<p class="dialog-error" role="alert">${escapeHtml(error.message || "Could not load dispatch history.")}</p>`;
    }
  }
}

async function uploadDispatchDocument(movementId, kind, file) {
  if (!file || file.size === 0) {
    throw new Error(`${kind === "arrival" ? "Arrival" : "Departure"} documentation is required.`);
  }
  const body = new FormData();
  body.append("image", await prepareDispatchDocument(file));
  await api(
    `/api/dispatch/movements/${encodeURIComponent(movementId)}/documents/${kind}`,
    { method: "POST", body },
  );
}

async function submitDispatchDepartureDocument(form) {
  if (form.dataset.submitting === "true") return;
  form.dataset.submitting = "true";
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  errorElement.hidden = true;
  try {
    await uploadDispatchDocument(
      form.dataset.movementId,
      "departure",
      form.elements.namedItem("departure_manifest").files?.[0],
    );
    showToast("Departure manifest uploaded. The movement is now eligible for Arrivals.");
    await refreshDispatcherDispatchView();
  } catch (error) {
    errorElement.textContent = error.message || "Could not upload the departure manifest.";
    errorElement.hidden = false;
  } finally {
    form.dataset.submitting = "false";
    if (submit.isConnected) submit.disabled = false;
  }
}

async function prepareDispatchDocument(file) {
  const maxRequestImageBytes = 3 * 1024 * 1024;
  if (file.size <= maxRequestImageBytes) return file;
  if (typeof createImageBitmap !== "function") {
    throw new Error("This image is too large to upload from this browser. Choose a smaller image.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const sourceMaxDimension = Math.max(bitmap.width, bitmap.height);
    const dimensions = [...new Set(
      [2200, 1760, 1408, 1126].map((dimension) =>
        Math.min(dimension, sourceMaxDimension),
      ),
    )];
    for (const maxDimension of dimensions) {
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image compression is not available in this browser.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.84, 0.74, 0.64]) {
        const compressed = await new Promise((resolve, reject) => {
          canvas.toBlob(
            (blob) => blob
              ? resolve(blob)
              : reject(new Error("Could not compress this image for upload.")),
            "image/jpeg",
            quality,
          );
        });
        if (compressed.size <= maxRequestImageBytes) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "dispatch-document";
          return new File([compressed], `${baseName}.jpg`, {
            type: "image/jpeg",
            lastModified: file.lastModified,
          });
        }
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message === "Could not compress this image for upload.") {
      throw error;
    }
    throw new Error("Could not prepare this image for upload. Choose a smaller image and retry.");
  } finally {
    bitmap?.close();
  }
  throw new Error("This image could not be reduced enough to upload. Choose a smaller image and retry.");
}

async function refreshDispatcherDispatchView() {
  if (state.page === "dashboard" && state.data?.user?.role === "dispatcher") {
    state.dispatch.dashboard.loaded = false;
    await loadDispatcherDashboard({ force: true });
    return;
  }
  state.dispatch.loaded = false;
  await loadDispatchWorkflow({ force: true });
}

async function deleteDispatchMovement(button) {
  const movementId = button.dataset.id;
  const tripId = button.dataset.tripId;
  const confirmation = tripId
    ? `Delete completed trip #${tripId}, its dispatch movement, audit history, and uploaded documents? This cannot be undone. Trips referenced by payroll or other protected financial records cannot be deleted.`
    : "Delete this dispatch movement, its audit history, and uploaded documents? This cannot be undone.";
  if (!movementId || !window.confirm(confirmation)) return;

  button.disabled = true;
  try {
    const result = await api(
      `/api/dispatch/movements/${encodeURIComponent(movementId)}`,
      { method: "DELETE" },
    );
    if (result.trip_id) {
      removeResourceRecord("trips", result.trip_id);
    }
    if (state.dispatch.page > 1 && state.dispatch.movements.length === 1) {
      state.dispatch.page -= 1;
    }
    state.dispatch.loaded = false;
    await loadDispatchWorkflow({ force: true });
    showToast(
      result.warning || result.message || (tripId ? "Completed trip deleted." : "Movement deleted."),
      result.warning ? "error" : "success",
    );
  } catch (error) {
    showToast(error.message || "Could not delete the movement.", "error");
    if (button.isConnected) button.disabled = false;
  }
}

async function submitDispatchDeparture(form) {
  if (form.dataset.submitting === "true") return;
  const errorElement = form.querySelector(".dispatch-form-error");
  if (form.elements.namedItem("load_type").value === "FULLS"
      && !state.dispatch.departureLoadItems.length) {
    setDispatchWizardStep(form, 3, { focus: true });
    errorElement.textContent = "Add at least one product to the trailer contents.";
    errorElement.hidden = false;
    form.querySelector(".dispatch-product-card-select")?.focus();
    return;
  }
  form.dataset.submitting = "true";
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  submit.textContent = "Saving departure…";
  errorElement.hidden = true;
  try {
    let movementId = form.dataset.movementId;
    if (!movementId) {
      const values = Object.fromEntries(new FormData(form).entries());
      const result = await api("/api/dispatch/movements", {
        method: "POST",
        body: JSON.stringify({
          origin_location_id: values.origin_location_id,
          destination_location_id: values.destination_location_id,
          ism_no: values.ism_no,
          truck_id: values.truck_id,
          driver_id: values.driver_id,
          trailer_id: values.trailer_id,
          load_type: values.load_type,
          pallet_quantity: values.pallet_quantity,
          load_items: values.load_type === "FULLS"
            ? state.dispatch.departureLoadItems
            : [],
          departure_at: values.departure_at || null,
          trip_date: values.trip_date,
          fuel_allocation: values.fuel_allocation || null,
          actual_fuel_expense: values.actual_fuel_expense || null,
          fuel_remarks: values.fuel_remarks || null,
        }),
      });
      movementId = result.id;
      if (!movementId) throw new Error("Departure was saved without a movement ID.");
      form.dataset.movementId = movementId;
      for (const control of form.elements) {
        if (!["departure_manifest", "fuel_invoice"].includes(control.name)) control.disabled = true;
      }
    }
    if (form.dataset.departureUploaded !== "true") {
      submit.textContent = "Uploading departure manifest…";
      await uploadDispatchDocument(
        movementId, "departure", form.elements.namedItem("departure_manifest").files?.[0],
      );
      form.dataset.departureUploaded = "true";
      form.elements.namedItem("departure_manifest").disabled = true;
    }
    const invoice = form.elements.namedItem("fuel_invoice").files?.[0];
    if (invoice && form.dataset.fuelInvoiceUploaded !== "true") {
      submit.textContent = "Uploading fuel invoice…";
      await uploadDispatchDocument(movementId, "fuel_invoice", invoice);
      form.dataset.fuelInvoiceUploaded = "true";
      form.elements.namedItem("fuel_invoice").disabled = true;
    }
    showToast("Departure saved and its official trip was registered. The movement will enter the receiving queue with its required manifest.");
    state.dispatch.loaded = false;
    state.dispatch.loading = false;
    state.dispatch.departureLoadItems = [];
    state.dispatch.departureWizardStep = 0;
    state.dispatch.departureDriver = "";
    state.dispatch.departureTruck = "";
    state.dispatch.departureTrailer = "";
    state.dispatch.departureDestination = "";
    state.dispatch.departureLoadType = "";
    state.dispatch.departurePalletQuantity = "";
    state.dispatch.departureIsm = "";
    state.dispatch.departureDate = "";
    state.dispatch.departureAt = "";
    state.dispatch.departureFuelAllocation = "";
    state.dispatch.departureFuelExpense = "";
    state.dispatch.departureFuelRemarks = "";
    state.dispatch.loadCatalogSearch = "";
    state.dispatch.loadCatalogSection = "";
    if (window.location.pathname === "/dispatcher/add-trip" && !window.location.hash) {
      window.location.hash = "trips";
      return;
    }
    await refreshDispatcherDispatchView();
  } catch (error) {
    errorElement.textContent = form.dataset.movementId
      ? `Movement ${form.dataset.movementId} was saved, but its documentation was not fully uploaded. Retry to finish without creating a duplicate. ${error.message}`
      : error.message || "Could not save this departure.";
    errorElement.hidden = false;
  } finally {
    form.dataset.submitting = "false";
    if (submit.isConnected) {
      submit.disabled = false;
      submit.textContent = form.dataset.movementId
        ? "Retry document upload"
        : "Confirm and Record Departure";
    }
  }
}

async function submitDispatchVerification(form) {
  if (form.dataset.submitting === "true") return;
  form.dataset.submitting = "true";
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  submit.textContent = "Verifying ISM…";
  errorElement.hidden = true;
  try {
    const result = await api(
      `/api/dispatch/movements/${encodeURIComponent(form.dataset.movementId)}/verify`,
      {
        method: "POST",
        body: JSON.stringify({
          ism_no: form.elements.namedItem("ism_no").value,
        }),
      },
    );
    if (!result?.verified) {
      errorElement.textContent = "The ISM did not match. Check the physical manifest and try again.";
      errorElement.hidden = false;
      return;
    }
    showToast("ISM verified. The departure details are now available for arrival entry.");
    await refreshDispatcherDispatchView();
  } catch (error) {
    errorElement.textContent = error.message || "Could not verify the ISM.";
    errorElement.hidden = false;
  } finally {
    form.dataset.submitting = "false";
    if (submit.isConnected) {
      submit.disabled = false;
      submit.textContent = "Verify ISM";
    }
  }
}

async function submitDispatchArrival(form) {
  if (form.dataset.submitting === "true") return;
  form.dataset.submitting = "true";
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  errorElement.hidden = true;
  try {
    if (form.dataset.arrivalUploaded !== "true") {
      submit.textContent = "Uploading arrival document…";
      await uploadDispatchDocument(
        form.dataset.movementId,
        "arrival",
        form.elements.namedItem("arrival_manifest").files?.[0],
      );
      form.dataset.arrivalUploaded = "true";
      form.elements.namedItem("arrival_manifest").disabled = true;
    }
    const values = Object.fromEntries(new FormData(form).entries());
    await api(
      `/api/dispatch/movements/${encodeURIComponent(form.dataset.movementId)}/arrival`,
      {
        method: "POST",
        body: JSON.stringify({
          arrival_at: values.arrival_at,
          arrival_fuel_expense: values.arrival_fuel_expense || null,
        }),
      },
    );
    showToast("Arrival recorded and the official trip was updated automatically.");
    await refreshDispatcherDispatchView();
  } catch (error) {
    errorElement.textContent = error.message || "Could not submit this arrival.";
    errorElement.hidden = false;
  } finally {
    form.dataset.submitting = "false";
    if (submit.isConnected) {
      submit.disabled = false;
      submit.textContent = "Record Arrival";
    }
  }
}

async function submitDispatchAssignment(form) {
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  errorElement.hidden = true;
  try {
    await api("/api/dispatch/assignments", {
      method: "POST",
      body: JSON.stringify({
        user_id: form.elements.namedItem("user_id").value,
        location_id: form.elements.namedItem("location_id").value,
        can_depart: form.elements.namedItem("can_depart").checked,
        can_arrive: form.elements.namedItem("can_arrive").checked,
      }),
    });
    showToast("Dispatcher location access saved.");
    state.dispatch.loaded = false;
    await loadDispatchWorkflow({ force: true });
  } catch (error) {
    errorElement.textContent = error.message || "Could not save the assignment.";
    errorElement.hidden = false;
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

async function submitDispatchLocation(form) {
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  errorElement.hidden = true;
  try {
    await api("/api/dispatch/locations", {
      method: "POST",
      body: JSON.stringify({
        id: form.elements.namedItem("id").value.trim().toUpperCase(),
        name: form.elements.namedItem("name").value.trim(),
        active: true,
      }),
    });
    showToast("Dispatch location saved.");
    state.dispatch.loaded = false;
    await loadDispatchWorkflow({ force: true });
  } catch (error) {
    errorElement.textContent = error.message || "Could not save the location.";
    errorElement.hidden = false;
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

async function submitDispatchCorrection(form) {
  const submit = form.querySelector('button[type="submit"]');
  const errorElement = form.querySelector('[role="alert"]');
  submit.disabled = true;
  errorElement.hidden = true;
  try {
    await api(
      `/api/dispatch/movements/${encodeURIComponent(form.dataset.movementId)}/correction`,
      {
        method: "POST",
        body: JSON.stringify({ reason: form.elements.namedItem("reason").value.trim() }),
      },
    );
    showToast("Correction request recorded in movement history.");
    state.dispatch.loaded = false;
    await loadDispatchWorkflow({ force: true });
  } catch (error) {
    errorElement.textContent = error.message || "Could not request a correction.";
    errorElement.hidden = false;
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

async function loadDispatchHistory(button) {
  const panel = button.closest(".dispatch-movement-card")?.querySelector(".dispatch-history");
  if (!panel) return;
  if (!panel.hidden) {
    panel.hidden = true;
    button.textContent = "View movement history";
    return;
  }
  panel.hidden = false;
  panel.innerHTML = "<p>Loading history…</p>";
  button.disabled = true;
  try {
    const result = await api(
      `/api/dispatch/movements/${encodeURIComponent(button.dataset.id)}/history`,
    );
    panel.innerHTML = result.history?.length
      ? `<ol>${result.history.map((entry) => `<li><strong>${escapeHtml(entry.action.replaceAll("_", " "))}</strong> · ${escapeHtml(dispatchDateTime(entry.created_at))}<br /><small>${escapeHtml(JSON.stringify(entry.details || {}))}</small></li>`).join("")}</ol>`
      : "<p>No workflow events recorded.</p>";
    button.textContent = "Hide movement history";
  } catch (error) {
    panel.innerHTML = `<p class="dialog-error">${escapeHtml(error.message || "Could not load history.")}</p>`;
  } finally {
    button.disabled = false;
  }
}

function refreshDispatchDestinations(form) {
  const origin = form.elements.namedItem("origin_location_id")?.value;
  const destination = form.elements.namedItem("destination_location_id");
  if (!destination) return;
  const currentValue = destination.value;
  const routes = (state.data.truck_routes || []).filter((route) =>
    route.active !== false && route.origin_code === origin,
  );
  const destinations = [...new Map(routes.map((route) => [
    route.destination_code,
    { id: route.destination_code, name: route.destination_name },
  ])).values()];
  destination.innerHTML = `<option value="">Select destination</option>${destinations.map((location) =>
    `<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)} (${escapeHtml(location.id)})</option>`,
  ).join("")}`;
  if (destinations.some((location) => location.id === currentValue)) {
    destination.value = currentValue;
  }
  state.dispatch.departureDestination = destination.value;
  updateDispatchFuelAllocationDefault(form);
  updateDispatchDepartureAvailability(form);
}

function updateDispatchFuelAllocationDefault(form) {
  const field = form.elements.namedItem("fuel_allocation");
  if (!field) return;
  const route = (state.data.truck_routes || []).find((item) =>
    item.active !== false
      && item.origin_code === form.elements.namedItem("origin_location_id")?.value
      && item.destination_code === form.elements.namedItem("destination_location_id")?.value,
  );
  const value = route?.fuel_allocation;
  field.value = value == null ? "" : String(value);
  state.dispatch.departureFuelAllocation = field.value;
}

function updateDispatchDepartureAvailability(form) {
  const origin = form.elements.namedItem("origin_location_id")?.value || "";
  const destination = form.elements.namedItem("destination_location_id");
  const submit = form.querySelector('button[type="submit"]');
  const message = form.querySelector(".dispatch-availability-message");
  if (!destination || !submit || !message) return;

  const hasActiveRoute = (state.data.truck_routes || []).some((route) =>
    route.active !== false
      && route.origin_code === origin
      && route.destination_code !== origin,
  );
  const hasTrucks = (state.data.vehicles || []).some((item) =>
    ["active", "available", "assigned"].includes(item.status),
  );
  const hasTrailers = (state.data.trailers || []).some((item) =>
    item.status === "active" && Number(item.pallet_capacity) > 0,
  );
  const hasDrivers = (state.data.drivers || []).some((item) =>
    item.status === "active",
  );
  const reasons = [];
  if (!origin) reasons.push("Select an active origin.");
  if (!hasActiveRoute) reasons.push("No active route is configured from this origin.");
  if (!hasTrucks || !hasDrivers || !hasTrailers) {
    reasons.push("Active trucks, drivers, and trailers are required before a departure can be created.");
  }
  submit.disabled = reasons.length > 0;
  message.textContent = reasons.join(" ");
  message.hidden = reasons.length === 0;
}

function validateDispatchPalletQuantity(form) {
  const trailerId = form.elements.namedItem("trailer_id")?.value;
  const quantity = form.elements.namedItem("pallet_quantity");
  if (!quantity) return;
  const trailer = (state.data.trailers || []).find((item) =>
    String(item.id) === String(trailerId),
  );
  const capacity = Number(trailer?.pallet_capacity);
  if (Number.isFinite(capacity) && capacity > 0) {
    quantity.max = String(capacity);
    quantity.setCustomValidity(
      Number(quantity.value) > capacity
        ? `Pallet quantity cannot exceed this trailer's capacity of ${capacity}.`
        : "",
    );
  } else {
    quantity.removeAttribute("max");
    quantity.setCustomValidity("");
  }
}

function syncCompletedTripsNavigation() {
  const existing = document.querySelector('[data-nav-feature="completed-trips"]');
  if (state.data?.user?.can_add_completed_trip !== true) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const grid = document.querySelector("#nav-panel-operations .nav-mega-grid");
  if (!grid) return;
  const link = document.createElement("a");
  link.className = "nav-link nav-item";
  link.href = "#completed-trips";
  link.dataset.page = "completed-trips";
  link.dataset.navFeature = "completed-trips";
  link.setAttribute("aria-label", "Add a Completed Trip");
  link.innerHTML = `
    <svg class="nav-item-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="9"/></svg>
    <span><span class="nav-link-label">Add a Completed Trip</span><small>Manage your private trip history</small></span>`;
  grid.append(link);
}

function parseCompletedTripLoad(value) {
  const raw = String(value || "");
  if (!raw.startsWith("CATALOG:")) {
    return { load_type: "", pallet_quantity: "", items: [] };
  }
  try {
    const parsed = JSON.parse(raw.slice("CATALOG:".length));
    return {
      load_type: ["FULLS", "EMPTIES", "NO_LOAD"].includes(parsed.load_type)
        ? parsed.load_type
        : "",
      pallet_quantity: parsed.pallet_quantity == null
        ? ""
        : String(parsed.pallet_quantity),
      items: Array.isArray(parsed.items)
        ? parsed.items.filter((item) =>
          Number.isInteger(Number(item.product_id))
          && Number(item.product_id) > 0
          && Number.isInteger(Number(item.pallet_quantity))
          && Number(item.pallet_quantity) > 0,
        ).map((item) => ({
          product_id: Number(item.product_id),
          pallet_quantity: Number(item.pallet_quantity),
        }))
        : [],
    };
  } catch {
    return { load_type: "", pallet_quantity: "", items: [] };
  }
}

function completedTripLoadLabel(value) {
  const parsed = parseCompletedTripLoad(value);
  if (!String(value || "").startsWith("CATALOG:")) return String(value || "—");
  if (parsed.load_type === "NO_LOAD") return "NO LOAD";
  if (parsed.load_type === "EMPTIES") {
    return `EMPTIES · ${parsed.pallet_quantity || 0} pallets`;
  }
  const products = parsed.items.map((item) => {
    const product = state.dispatch.loadCatalog.find(
      (candidate) => Number(candidate.id) === item.product_id,
    );
    return `${product ? `${product.brand}${product.packing ? ` (${product.packing})` : ""}` : `Product #${item.product_id}`} × ${item.pallet_quantity} pallets`;
  });
  return [`FULLS · ${parsed.pallet_quantity || 0} pallets`, ...products].join(" · ");
}

function completedTripSelectedLoadMarkup() {
  const completed = state.completedTrips;
  const loadType = completed.loadType;
  if (loadType === "NO_LOAD") {
    return '<p class="dispatch-load-empty">No load or pallets are recorded for this trip.</p>';
  }
  if (loadType === "EMPTIES") {
    return '<p class="dispatch-load-empty">Product selection is not required for empty-container trips.</p>';
  }
  const selected = completed.loadItems;
  if (!selected.length) {
    return '<p class="dispatch-load-empty">No products selected.</p>';
  }
  return `<div class="dispatch-selected-load-list">${selected.map((item) => {
    const product = state.dispatch.loadCatalog.find(
      (candidate) => Number(candidate.id) === Number(item.product_id),
    );
    if (!product) return "";
    return `<article class="dispatch-selected-load-item">
      <div><strong>${escapeHtml(product.brand)}</strong><small>${escapeHtml(product.section)}${product.packing ? ` · ${escapeHtml(product.packing)}` : ""}</small></div>
      <span>${formatNumber(item.pallet_quantity)} ${item.pallet_quantity === 1 ? "pallet" : "pallets"}</span>
      <button class="button button-secondary button-small" type="button" data-action="completed-trip-remove-load-product" data-product-id="${escapeHtml(product.id)}">Remove</button>
    </article>`;
  }).join("")}</div>`;
}

function completedTripCatalogMarkup() {
  const completed = state.completedTrips;
  if (completed.loadType !== "FULLS") {
    return '<p class="dispatch-catalog-empty">Select FULLS to choose products from the load catalog.</p>';
  }
  if (state.dispatch.loadCatalogLoading) {
    return '<p class="dispatch-catalog-empty" role="status">Loading load catalog…</p>';
  }
  if (state.dispatch.loadCatalogError) {
    return `<div class="dispatch-load-catalog-error" role="alert"><p>${escapeHtml(state.dispatch.loadCatalogError)}</p><button class="button button-secondary button-small" type="button" data-action="dispatch-load-catalog-retry">Retry</button></div>`;
  }
  if (!state.dispatch.loadCatalog.length) {
    return '<p class="dispatch-catalog-empty">No active products are available in the load catalog.</p>';
  }
  const sections = [...new Set(state.dispatch.loadCatalog.map((product) => product.section))];
  const search = completed.loadCatalogSearch.trim().toLocaleLowerCase();
  const products = state.dispatch.loadCatalog.filter((product) =>
    (!completed.loadCatalogSection || product.section === completed.loadCatalogSection)
    && (!search || `${product.brand} ${product.section} ${product.packing}`.toLocaleLowerCase().includes(search)),
  );
  const filters = [
    `<button class="dispatch-catalog-filter ${completed.loadCatalogSection ? "" : "is-active"}" type="button" data-action="completed-trip-load-section" data-section="" aria-pressed="${!completed.loadCatalogSection}">All products</button>`,
    ...sections.map((section) =>
      `<button class="dispatch-catalog-filter ${completed.loadCatalogSection === section ? "is-active" : ""}" type="button" data-action="completed-trip-load-section" data-section="${escapeHtml(section)}" aria-pressed="${completed.loadCatalogSection === section}">${escapeHtml(section)}</button>`,
    ),
  ].join("");
  const cards = products.length
    ? `<div class="dispatch-product-grid">${products.map((product) => {
      const selected = completed.loadItems.find(
        (item) => Number(item.product_id) === Number(product.id),
      );
      return `<article class="dispatch-product-card ${selected ? "is-selected" : ""}">
        <button class="dispatch-product-card-select" type="button" data-action="completed-trip-select-load-product" data-product-id="${escapeHtml(product.id)}" aria-pressed="${Boolean(selected)}">
          <span class="dispatch-product-visual"><span class="dispatch-product-art" aria-hidden="true">▧</span>${selected ? '<span class="dispatch-product-selected-badge">✓ Selected</span>' : ""}</span>
          <span class="dispatch-product-card-copy"><span class="dispatch-product-section">${escapeHtml(product.section)}</span><strong>${escapeHtml(product.brand)}</strong><span>${product.packing ? escapeHtml(product.packing) : "Packing not specified"}</span>${product.quantity == null ? "" : `<small>${formatNumber(product.quantity)} units in pack</small>`}</span>
        </button>
        ${selected ? `<div class="dispatch-product-quantity">
          <button class="dispatch-product-quantity-button" type="button" data-action="completed-trip-adjust-load-product" data-product-id="${escapeHtml(product.id)}" data-delta="-1" aria-label="Remove one pallet of ${escapeHtml(product.brand)}" ${selected.pallet_quantity <= 1 ? "disabled" : ""}>−</button>
          <span>${formatNumber(selected.pallet_quantity)} ${selected.pallet_quantity === 1 ? "pallet" : "pallets"}</span>
          <button class="dispatch-product-quantity-button" type="button" data-action="completed-trip-adjust-load-product" data-product-id="${escapeHtml(product.id)}" data-delta="1" aria-label="Add one pallet of ${escapeHtml(product.brand)}">+</button>
        </div>` : ""}
      </article>`;
    }).join("")}</div>`
    : '<p class="dispatch-catalog-empty">No products match your search. Try another name or section.</p>';
  return `<div class="dispatch-catalog-toolbar">
    <label class="search-box dispatch-catalog-search"><span class="sr-only">Search load products</span><span aria-hidden="true">⌕</span><input type="search" name="completed_trip_load_catalog_search" placeholder="Search products or packing" value="${escapeHtml(completed.loadCatalogSearch)}" autocomplete="off" /></label>
    <div class="dispatch-catalog-filters" role="group" aria-label="Filter load products by section">${filters}</div>
  </div><div class="dispatch-product-results" aria-live="polite">${cards}</div>`;
}

function refreshCompletedTripCatalog(form) {
  const catalog = form?.querySelector(".completed-trip-catalog-stage");
  const selected = form?.querySelector(".completed-trip-selected-load");
  if (catalog) catalog.innerHTML = completedTripCatalogMarkup();
  if (selected) selected.innerHTML = completedTripSelectedLoadMarkup();
}

function refreshCompletedTripDestinations(form) {
  const origin = form.elements.namedItem("origin")?.value;
  const destination = form.elements.namedItem("destination");
  if (!destination) return;
  const routes = (state.data.truck_routes || []).filter((route) =>
    route.active !== false && route.origin_code === origin,
  );
  const choices = [...new Map(routes.map((route) => [
    route.destination_code,
    { code: route.destination_code, name: route.destination_name },
  ])).values()];
  destination.innerHTML = `<option value="">Select destination</option>${choices.map((item) =>
    `<option value="${escapeHtml(item.code)}">${escapeHtml(item.name)} (${escapeHtml(item.code)})</option>`,
  ).join("")}`;
  updateCompletedTripRouteValues(form);
}

function updateCompletedTripRouteValues(form) {
  const origin = form.elements.namedItem("origin")?.value;
  const destination = form.elements.namedItem("destination")?.value;
  const route = (state.data.truck_routes || []).find((item) =>
    item.active !== false
      && item.origin_code === origin
      && item.destination_code === destination,
  );
  const trailerPlate = form.elements.namedItem("trailer_plate")?.value;
  const trailer = (state.data.trailers || []).find(
    (item) => String(item.plate_number) === String(trailerPlate),
  );
  const capacityField = form.elements.namedItem("pallet_capacity");
  const rateField = form.elements.namedItem("trip_rate");
  const routeNumberField = form.elements.namedItem("route_number");
  const fuelField = form.elements.namedItem("fuel_allocation");
  if (capacityField) {
    capacityField.value = trailer?.pallet_capacity == null ? "" : String(trailer.pallet_capacity);
  }
  if (routeNumberField) {
    routeNumberField.value = route?.route_number == null ? "" : String(route.route_number);
  }
  const rate = (state.data.truck_route_rates || []).find((item) =>
    item.origin_code === origin
      && item.destination_code === destination
      && Number(item.pallet_capacity) === Number(trailer?.pallet_capacity),
  );
  if (rateField) rateField.value = rate?.hauling_rate == null ? "" : String(rate.hauling_rate);
  if (fuelField) {
    fuelField.value = route?.fuel_allocation == null ? "" : String(route.fuel_allocation);
  }
  const quantity = form.elements.namedItem("pallet_quantity");
  if (quantity) {
    quantity.max = trailer?.pallet_capacity == null ? "" : String(trailer.pallet_capacity);
    if (trailer?.pallet_capacity && Number(quantity.value) > Number(trailer.pallet_capacity)) {
      quantity.value = String(trailer.pallet_capacity);
    }
  }
}

function completedTripFormMarkup() {
  const trip = state.completedTrips.records.find(
    (record) => String(record.id) === String(state.completedTrips.editingId),
  );
  const value = (key) => escapeHtml(trip?.[key] ?? "");
  const routes = (state.data?.truck_routes || []).filter((route) => route.active !== false);
  const options = (items, selected, getValue, getLabel, emptyLabel) => {
    const choices = items.map((item) => ({
      value: String(getValue(item) ?? ""),
      label: String(getLabel(item) ?? ""),
    }));
    if (selected && !choices.some((item) => item.value === String(selected))) {
      choices.push({ value: String(selected), label: `${selected} (existing trip)` });
    }
    return `<option value="">${emptyLabel}</option>${choices.map((item) =>
      `<option value="${escapeHtml(item.value)}" ${item.value === String(selected || "") ? "selected" : ""}>${escapeHtml(item.label)}</option>`,
    ).join("")}`;
  };
  const origins = [...new Map(routes.map((route) => [
    route.origin_code,
    { code: route.origin_code, name: route.origin_name },
  ])).values()];
  const initialOriginRoute = routes.find((route) =>
    route.origin_name === trip?.origin || route.origin_code === trip?.origin,
  );
  const selectedOrigin = initialOriginRoute?.origin_code || trip?.origin || "";
  const destinations = [...new Map(routes
    .filter((route) => route.origin_code === selectedOrigin)
    .map((route) => [
      route.destination_code,
      { code: route.destination_code, name: route.destination_name },
    ])).values()];
  const initialDestinationRoute = routes.find((route) =>
    route.origin_code === selectedOrigin
      && (route.destination_name === trip?.destination || route.destination_code === trip?.destination),
  );
  const selectedDestination = initialDestinationRoute?.destination_code || trip?.destination || "";
  const selectedRoute = initialDestinationRoute;
  const drivers = (state.data?.drivers || []).filter((driver) =>
    driver.status === "active" || String(driver.name) === String(trip?.driver || ""),
  );
  const trucks = (state.data?.vehicles || []).filter((truck) =>
    ["active", "available", "assigned"].includes(truck.status)
      || String(truck.plate_number) === String(trip?.truck_plate || ""),
  );
  const trailers = (state.data?.trailers || []).filter((trailer) =>
    trailer.status === "active"
      || String(trailer.plate_number) === String(trip?.trailer_plate || ""),
  );
  const selectedTrailer = trailers.find(
    (trailer) => String(trailer.plate_number) === String(trip?.trailer_plate || ""),
  );
  const selectedRouteRate = (state.data?.truck_route_rates || []).find((rate) =>
    rate.origin_code === selectedOrigin
      && rate.destination_code === selectedDestination
      && Number(rate.pallet_capacity) === Number(selectedTrailer?.pallet_capacity),
  );
  const savedLoad = parseCompletedTripLoad(trip?.load);
  if (trip && !state.completedTrips.loadType) {
    state.completedTrips.loadType = savedLoad.load_type || "";
    state.completedTrips.loadItems = savedLoad.items;
  }
  const loadTypes = [
    ["FULLS", "FULLS"],
    ["EMPTIES", "EMPTIES"],
    ["NO_LOAD", "NO LOAD"],
  ];
  const imageLink = (url) => url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">View image</a>`
    : `<span class="completed-trip-no-image">No image uploaded</span>`;
  return `
    <section class="panel completed-trip-form-panel" aria-labelledby="completed-trip-form-title">
      <div class="panel-heading">
        <div><p class="eyebrow">PRIVATE TRIP HISTORY</p>
          <h2 id="completed-trip-form-title">${trip ? "Edit completed trip" : "Add a Completed Trip"}</h2>
        </div>
      </div>
      <form class="completed-trip-form">
        <div class="dialog-fields">
          <label class="form-field"><span>ISM No *</span><input name="ism_no" maxlength="80" required value="${value("ism_no")}" /></label>
          <label class="form-field"><span>Shipment Date *</span><input name="shipment_date" type="date" required value="${value("shipment_date")}" /></label>
          <label class="form-field"><span>Driver *</span><select name="driver" required>${options(drivers, trip?.driver, (item) => item.name, (item) => item.name, "Select driver")}</select></label>
          <label class="form-field"><span>Truck *</span><select name="truck_plate" required>${options(trucks, trip?.truck_plate, (item) => item.plate_number, (item) => `${item.plate_number} · ${item.make || ""} ${item.model || ""}`.trim(), "Select truck")}</select></label>
          <label class="form-field"><span>Trailer *</span><select name="trailer_plate" required data-completed-trip-trailer>${options(trailers, trip?.trailer_plate, (item) => item.plate_number, (item) => `${item.plate_number} · ${item.pallet_capacity || "Capacity unknown"} pallets`, "Select trailer")}</select></label>
          <label class="form-field"><span>Origin *</span><select name="origin" required data-completed-trip-origin>${options(origins, selectedOrigin, (item) => item.code, (item) => `${item.name} (${item.code})`, "Select origin")}</select></label>
          <label class="form-field"><span>Destination *</span><select name="destination" required data-completed-trip-destination>${options(destinations, selectedDestination, (item) => item.code, (item) => `${item.name} (${item.code})`, "Select destination")}</select></label>
          <label class="form-field"><span>Route No.</span><input name="route_number" type="number" min="1" step="1" readonly value="${escapeHtml(selectedRoute?.route_number ?? trip?.route_number ?? "")}" /></label>
          <label class="form-field"><span>Pallet Capacity</span><input name="pallet_capacity" type="number" min="1" step="1" readonly value="${escapeHtml(selectedTrailer?.pallet_capacity ?? trip?.pallet_capacity ?? "")}" /></label>
          <label class="form-field"><span>Trip Rate (₱)</span><input name="trip_rate" type="number" min="0" step="0.01" readonly value="${escapeHtml(selectedRouteRate?.hauling_rate ?? trip?.trip_rate ?? "")}" /></label>
          <label class="form-field"><span>Fuel Allocation (L)</span><input name="fuel_allocation" type="number" min="0" step="0.01" value="${escapeHtml(selectedRoute?.fuel_allocation ?? trip?.fuel_allocation ?? "")}" /></label>
          <label class="form-field"><span>Actual Fuel Expense (₱)</span><input name="actual_fuel" type="number" min="0" step="0.01" value="${value("actual_fuel")}" /></label>
          <label class="form-field"><span>Time In</span><input name="time_in" type="time" value="${escapeHtml(String(trip?.time_in || "").slice(0, 5))}" /></label>
          <label class="form-field"><span>Time Out</span><input name="time_out" type="time" value="${escapeHtml(String(trip?.time_out || "").slice(0, 5))}" /></label>
          <label class="form-field"><span>Load type *</span><select name="load_type" required data-completed-trip-load-type><option value="">Select load type</option>${loadTypes.map(([key, label]) => `<option value="${key}" ${state.completedTrips.loadType === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
          <label class="form-field"><span>Pallet quantity *</span><input name="pallet_quantity" type="number" min="${state.completedTrips.loadType === "NO_LOAD" ? "0" : "1"}" max="${escapeHtml(selectedTrailer?.pallet_capacity ?? trip?.pallet_capacity ?? "")}" step="1" ${state.completedTrips.loadType === "NO_LOAD" ? "readonly" : ""} value="${state.completedTrips.loadType === "NO_LOAD" ? "0" : escapeHtml(savedLoad.pallet_quantity || "")}" /></label>
          <div class="form-field completed-trip-catalog-field"><span>Load catalog</span><div class="completed-trip-catalog-stage">${completedTripCatalogMarkup()}</div><div class="completed-trip-selected-load" aria-live="polite">${completedTripSelectedLoadMarkup()}</div></div>
          <input name="load" type="hidden" />
          <label class="form-field"><span>Trip/Fuel</span><textarea name="trip_fuel" rows="2" maxlength="5000">${value("trip_fuel")}</textarea></label>
          <label class="form-field"><span>Manifest</span><input name="manifest_image" type="file" accept="image/jpeg,image/png,image/webp" /><small class="field-hint">JPG, PNG, or WEBP, up to 10 MB. ${imageLink(trip?.manifest_url, "manifest")}</small></label>
          <label class="form-field"><span>Fuel Receipt</span><input name="fuel_receipt_image" type="file" accept="image/jpeg,image/png,image/webp" /><small class="field-hint">JPG, PNG, or WEBP, up to 10 MB. ${imageLink(trip?.fuel_receipt_url, "receipt")}</small></label>
        </div>
        <p class="dialog-error completed-trip-form-error" role="alert" ${state.completedTrips.formError ? "" : "hidden"}>${escapeHtml(state.completedTrips.formError)}</p>
        <div class="dialog-actions">
          <button class="button button-secondary" data-action="completed-trip-cancel" type="button">Cancel</button>
          <button class="button button-primary" type="submit">${trip ? "Save Changes" : "Save Completed Trip"}</button>
        </div>
      </form>
    </section>`;
}

function completedTripDetailsMarkup(trip) {
  const fields = [
    ["ISM No", trip.ism_no],
    ["Shipment date", trip.shipment_date],
    ["Origin", trip.origin],
    ["Destination", trip.destination],
    ["Route No.", trip.route_number],
    ["Truck plate", trip.truck_plate],
    ["Trailer plate", trip.trailer_plate],
    ["Pallet capacity", trip.pallet_capacity ? `${trip.pallet_capacity} pallets` : null],
    ["Trip rate", trip.trip_rate == null ? null : formatCurrency(trip.trip_rate)],
    ["Fuel allocation", trip.fuel_allocation == null ? null : formatCurrency(trip.fuel_allocation)],
    ["Actual fuel", trip.actual_fuel == null ? null : formatCurrency(trip.actual_fuel)],
    ["Time in", trip.time_in],
    ["Time out", trip.time_out],
    ["Load", completedTripLoadLabel(trip.load)],
    ["Driver", trip.driver],
    ["Trip/Fuel", trip.trip_fuel],
  ];
  return fields.map(([label, value]) => `
    <div class="trip-detail-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "—")}</dd></div>`).join("");
}

function renderCompletedTrips() {
  if (
    !state.dispatch.loadCatalogLoaded
    && !state.dispatch.loadCatalogLoading
    && !state.dispatch.loadCatalogError
  ) {
    loadDispatchLoadCatalog();
  }
  const trips = state.completedTrips.records;
  const canEdit = state.data?.user?.role === "administrator";
  const rows = trips.map((trip) => `
    <tr>
      <td>${escapeHtml(trip.ism_no || "—")}</td>
      <td>${escapeHtml(trip.shipment_date || "—")}</td>
      <td>${escapeHtml(trip.origin || "—")}</td>
      <td>${escapeHtml(trip.destination || "—")}</td>
      <td>${escapeHtml(trip.route_number ?? "—")}</td>
      <td>${escapeHtml(trip.truck_plate || "—")}</td>
      <td>${escapeHtml(trip.trailer_plate || "—")}</td>
      <td>${trip.pallet_capacity ? `${escapeHtml(trip.pallet_capacity)} pallets` : "—"}</td>
      <td>${trip.trip_rate == null ? "—" : escapeHtml(formatCurrency(trip.trip_rate))}</td>
      <td>${trip.fuel_allocation == null ? "—" : escapeHtml(formatCurrency(trip.fuel_allocation))}</td>
      <td>${trip.actual_fuel == null ? "—" : escapeHtml(formatCurrency(trip.actual_fuel))}</td>
      <td>${escapeHtml(trip.time_in || "—")}</td>
      <td>${escapeHtml(trip.time_out || "—")}</td>
      <td>${escapeHtml(completedTripLoadLabel(trip.load))}</td>
      <td>${escapeHtml(trip.driver || "—")}</td>
      <td>${escapeHtml(trip.trip_fuel || "—")}</td>
      <td>${trip.manifest_url ? `<a href="${escapeHtml(trip.manifest_url)}" target="_blank" rel="noopener">View image</a>` : "—"}</td>
      <td>${trip.fuel_receipt_url ? `<a href="${escapeHtml(trip.fuel_receipt_url)}" target="_blank" rel="noopener">View image</a>` : "—"}</td>
      <td><span class="completed-trip-actions">
        <button class="button button-secondary button-small" data-action="completed-trip-view" data-id="${escapeHtml(trip.id)}" type="button">View</button>
        ${canEdit ? `<button class="button button-secondary button-small" data-action="completed-trip-edit" data-id="${escapeHtml(trip.id)}" type="button">Edit</button>` : ""}
        <button class="icon-button delete-button" data-action="completed-trip-delete" data-id="${escapeHtml(trip.id)}" type="button" aria-label="Delete trip ${escapeHtml(trip.ism_no || "")}">×</button>
      </span></td>
    </tr>`).join("");
  return `
    <div class="page-heading">
      <div><p class="eyebrow">PRIVATE TRIP HISTORY</p><h1>Completed Trips</h1>
        <p class="page-description">Record and manage completed trips using the fleet trip record format.</p>
      </div>
      <div class="page-heading-actions">
        <button class="button button-secondary" data-action="completed-trip-move-all" type="button" ${state.completedTrips.movingAll ? "disabled" : ""}>${state.completedTrips.movingAll ? "Moving trips…" : "Move all to Public Trips"}</button>
        <button class="button button-primary" data-action="completed-trip-add" type="button">Add a Completed Trip</button>
      </div>
    </div>
    ${state.completedTrips.formOpen ? completedTripFormMarkup() : ""}
    ${state.completedTrips.transferResults.length ? `<section class="panel completed-trip-transfer-results" role="status"><strong>Transfer results</strong><ul>${state.completedTrips.transferResults.map((result) => {
      const source = trips.find((trip) => String(trip.id) === String(result.completed_trip_id));
      const label = result.ism_no || source?.ism_no || `completed trip #${result.completed_trip_id}`;
      const reopened = (result.reopened_payroll_periods || []).map(
        (period) => `${period.start_date}–${period.end_date}`,
      );
      return `<li>${result.status === "moved"
        ? `Moved ${escapeHtml(label)} to Public Trip #${escapeHtml(result.public_trip_id)}.${reopened.length ? ` Reopened payroll period${reopened.length > 1 ? "s" : ""} ${escapeHtml(reopened.join(", "))}; review and finalize payroll again.` : ""}`
        : `Could not move ${escapeHtml(label)}: ${escapeHtml(result.error || "Unknown error")}`}</li>`;
    }).join("")}</ul></section>` : ""}
    <section class="panel completed-trip-list-panel">
      <div class="panel-heading"><div><p class="eyebrow">YOUR RECORDS</p><h2>Saved completed trips</h2></div>
        <span class="record-count">${state.completedTrips.loading ? "Loading…" : `${formatNumber(trips.length)} trips`}</span>
      </div>
      <form class="completed-trip-filter-form dialog-fields" aria-label="Filter completed trips">
        <label class="form-field"><span>Origin</span><input name="origin" value="${escapeHtml(state.completedTrips.origin)}" placeholder="Search origin" /></label>
        <label class="form-field"><span>Destination</span><input name="destination" value="${escapeHtml(state.completedTrips.destination)}" placeholder="Search destination" /></label>
        <label class="form-field"><span>Departure from</span><input name="date_from" type="date" value="${escapeHtml(state.completedTrips.date_from)}" /></label>
        <label class="form-field"><span>Departure to</span><input name="date_to" type="date" value="${escapeHtml(state.completedTrips.date_to)}" /></label>
        <label class="form-field"><span>Sort by</span><select name="sort_by">
          ${[["shipment_date", "Shipment date"], ["destination", "Destination"], ["route_number", "Route No."]].map(([key, label]) => `<option value="${key}" ${state.completedTrips.sort_by === key ? "selected" : ""}>${label}</option>`).join("")}
        </select></label>
        <label class="form-field"><span>Direction</span><select name="sort_dir"><option value="desc" ${state.completedTrips.sort_dir === "desc" ? "selected" : ""}>Descending</option><option value="asc" ${state.completedTrips.sort_dir === "asc" ? "selected" : ""}>Ascending</option></select></label>
        <div class="form-field completed-trip-filter-action"><span aria-hidden="true">&nbsp;</span><button class="button button-secondary" type="submit">Apply filters</button></div>
      </form>
      ${state.completedTrips.error ? `<div class="error-card"><p>${escapeHtml(state.completedTrips.error)}</p><button class="button button-secondary button-small" data-action="completed-trip-retry" type="button">Retry</button></div>` : ""}
      ${state.completedTrips.loading ? `<div class="loading-card">Loading your completed trips…</div>` : ""}
      ${!state.completedTrips.loading && !state.completedTrips.error && !trips.length ? `<div class="empty-state"><strong>No completed trips yet</strong><small>Save a trip to start your private history.</small></div>` : ""}
      ${!state.completedTrips.loading && !state.completedTrips.error && trips.length ? `<div class="table-wrap completed-trip-table-wrap"><table class="data-table completed-trip-table"><thead><tr>${["ISM NO", "SHIPMENT DATE", "ORIGIN", "DESTINATION", "ROUTE NO.", "TRUCK PLATE", "TRAILER PLATE", "PALLET CAPACITY", "TRIP RATE", "FUEL ALLOCATION", "ACTUAL FUEL", "TIME IN", "TIME OUT", "LOAD", "DRIVER", "TRIP/FUEL", "MANIFEST", "FUEL RECEIPT", "Action"].map((heading) => `<th scope="col">${heading}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>` : ""}
    </section>
    <dialog class="record-dialog completed-trip-details-dialog" aria-labelledby="completed-trip-details-title">
      <div class="dialog-header"><div><p class="eyebrow">TRIP DETAILS</p><h2 id="completed-trip-details-title"></h2></div>
        <button class="icon-button" data-action="completed-trip-close-details" type="button" aria-label="Close trip details">×</button>
      </div>
      <dl class="trip-details-grid"></dl>
      <p class="completed-trip-details-attachment"></p>
      <div class="dialog-actions">
        <button class="button button-secondary" data-action="completed-trip-close-details" type="button">Close</button>
      </div>
    </dialog>`;
}

function completedTripFilterKey() {
  const { origin, destination, date_from, date_to, sort_by, sort_dir } =
    state.completedTrips;
  return JSON.stringify({
    origin, destination, date_from, date_to, sort_by, sort_dir,
  });
}

async function loadCompletedTrips(force = false) {
  const trips = state.completedTrips;
  const key = completedTripFilterKey();
  if (trips.loading) {
    if (force) trips.reloadAfterCurrent = true;
    return;
  }
  if (!force && trips.requestedKey === key) return;
  trips.requestedKey = key;
  trips.loading = true;
  trips.error = "";
  if (state.page === "completed-trips") render();
  try {
    const params = new URLSearchParams({
      origin: trips.origin,
      destination: trips.destination,
      date_from: trips.date_from,
      date_to: trips.date_to,
      sort_by: trips.sort_by,
      sort_dir: trips.sort_dir,
    });
    const response = await api(`/api/completed-trips?${params}`);
    trips.records = response.data || [];
    trips.loaded = true;
  } catch (error) {
    trips.error = error.message || "Could not load completed trips.";
  } finally {
    trips.loading = false;
    if (trips.reloadAfterCurrent) {
      trips.reloadAfterCurrent = false;
      trips.requestedKey = "";
      loadCompletedTrips(true);
      return;
    }
    if (state.page === "completed-trips") render();
  }
}

async function moveAllCompletedTripsToPublicTrips(button) {
  const completed = state.completedTrips;
  if (completed.movingAll) return;
  if (!window.confirm(
    "Move all saved completed trips to Public Trips? " +
    "Trips that transfer successfully will be removed from Completed Trips. " +
    "Trips that fail validation will remain here.",
  )) return;

  completed.movingAll = true;
  completed.transferResults = [];
  button.disabled = true;
  render();
  try {
    const response = await api("/api/completed-trips/move-to-trips", {
      method: "POST",
    });
    completed.transferResults = response.data?.results || [];
    completed.requestedKey = "";
    if (
      response.data?.moved_count
      || response.data?.reopened_payroll_periods?.length
    ) invalidatePayrollReport();
    await loadCompletedTrips(true);
    if (response.data?.failed_count) {
      showToast(
        `Moved ${response.data.moved_count} trip(s); ${response.data.failed_count} ` +
        "could not be moved. Review the transfer results.",
        "error",
      );
    } else {
      const reopenedCount = response.data?.reopened_payroll_periods?.length || 0;
      showToast(
        response.data?.moved_count
          ? `Moved ${response.data.moved_count} trip(s) to Public Trips.${
            reopenedCount
              ? ` Reopened ${reopenedCount} finalized payroll period(s); review and finalize payroll again.`
              : ""
          }`
          : reopenedCount
            ? `Reopened ${reopenedCount} finalized payroll period(s) for previously transferred trips; review and finalize payroll again.`
            : "There are no completed trips to move.",
      );
    }
  } catch (error) {
    const message = error.message === "Not found" || error.message?.includes("(404)")
      ? "The running Flask server does not have the trip-transfer endpoint yet. Restart app.py from this project folder, then refresh the page and retry."
      : error.message || "Could not move completed trips.";
    showToast(message, "error");
  } finally {
    completed.movingAll = false;
    render();
  }
}

async function submitCompletedTripForm(form) {
  if (!form.reportValidity()) return;
  const errorElement = form.querySelector(".completed-trip-form-error");
  const submitButton = form.querySelector('[type="submit"]');
  const tripState = state.completedTrips;
  const manifestImage = form.elements.namedItem("manifest_image").files[0];
  const fuelReceiptImage = form.elements.namedItem("fuel_receipt_image").files[0];
  const payload = Object.fromEntries(new FormData(form));
  delete payload.manifest_image;
  delete payload.fuel_receipt_image;
  const editing = tripState.editingId !== null;
  submitButton.disabled = true;
  errorElement.hidden = true;
  try {
    const loadType = String(form.elements.namedItem("load_type").value || "");
    const palletQuantity = loadType === "NO_LOAD"
      ? 0
      : Number(form.elements.namedItem("pallet_quantity").value);
    const trailerCapacity = Number(form.elements.namedItem("pallet_capacity").value);
    if (!["FULLS", "EMPTIES", "NO_LOAD"].includes(loadType)) {
      throw new Error("Select a load type.");
    }
    if (!Number.isInteger(palletQuantity) || palletQuantity < 0) {
      throw new Error("Enter a valid pallet quantity.");
    }
    if (loadType !== "NO_LOAD" && palletQuantity < 1) {
      throw new Error("Pallet quantity must be at least one.");
    }
    if (Number.isFinite(trailerCapacity) && trailerCapacity > 0
        && palletQuantity > trailerCapacity) {
      throw new Error(`Pallet quantity cannot exceed this trailer's capacity of ${trailerCapacity}.`);
    }
    const loadItems = loadType === "FULLS" ? tripState.loadItems : [];
    if (loadType === "FULLS" && !loadItems.length) {
      throw new Error("Select at least one product from the load catalog.");
    }
    payload.pallet_quantity = palletQuantity;
    payload.load = `CATALOG:${JSON.stringify({
      load_type: loadType,
      pallet_quantity: palletQuantity,
      items: loadItems,
    })}`;
    if (payload.load.length > 20_000) {
      throw new Error("The selected load is too large to save. Remove some catalog products.");
    }
    const originCode = form.elements.namedItem("origin").value;
    const destinationCode = form.elements.namedItem("destination").value;
    const selectedRoute = (state.data?.truck_routes || []).find((route) =>
      route.active !== false
        && route.origin_code === originCode
        && route.destination_code === destinationCode,
    );
    if (selectedRoute) {
      payload.origin = selectedRoute.origin_name;
      payload.destination = selectedRoute.destination_name;
      payload.route_number = selectedRoute.route_number ?? payload.route_number;
    } else {
      const currentTrip = tripState.records.find(
        (trip) => String(trip.id) === String(tripState.editingId),
      );
      payload.origin = currentTrip?.origin
        || form.elements.namedItem("origin").selectedOptions[0]?.textContent
        || originCode;
      payload.destination = currentTrip?.destination
        || form.elements.namedItem("destination").selectedOptions[0]?.textContent
        || destinationCode;
    }
    const response = await api(
      editing
        ? `/api/completed-trips/${encodeURIComponent(tripState.editingId)}`
        : "/api/completed-trips",
      { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) },
    );
    const savedTrip = response.data;
    const uploadErrors = [];
    for (const [kind, image] of [
      ["manifest", manifestImage],
      ["fuel-receipt", fuelReceiptImage],
    ]) {
      if (!image) continue;
      try {
        const upload = new FormData();
        upload.append("image", image);
        const uploaded = await api(
          `/api/completed-trips/${encodeURIComponent(savedTrip.id)}/${kind}`,
          { method: "POST", body: upload },
        );
        if (uploaded.warning) uploadErrors.push(uploaded.warning);
      } catch (error) {
        uploadErrors.push(
          `Trip saved, but its ${kind} image was not uploaded: ${error.message}`,
        );
      }
    }
    tripState.editingId = null;
    tripState.loadType = "";
    tripState.loadItems = [];
    tripState.formOpen = false;
    tripState.formError = "";
    tripState.requestedKey = "";
    await loadCompletedTrips(true);
    if (uploadErrors.length) showToast(uploadErrors.join(" "), "error");
    else showToast(editing ? "Completed trip updated." : "Completed trip saved.");
  } catch (error) {
    errorElement.textContent = error.message || "Could not save the completed trip.";
    errorElement.hidden = false;
  } finally {
    if (submitButton.isConnected) submitButton.disabled = false;
  }
}

function openCompletedTripDetails(tripId) {
  const trip = state.completedTrips.records.find(
    (record) => String(record.id) === String(tripId),
  );
  const dialog = view.querySelector(".completed-trip-details-dialog");
  if (!trip || !dialog) return;
  dialog.querySelector("#completed-trip-details-title").textContent = trip.title;
  dialog.querySelector(".trip-details-grid").innerHTML = completedTripDetailsMarkup(trip);
  const attachment = dialog.querySelector(".completed-trip-details-attachment");
  attachment.innerHTML = [
    trip.manifest_url
      ? `<a href="${escapeHtml(trip.manifest_url)}" target="_blank" rel="noopener">View manifest</a>`
      : "",
    trip.fuel_receipt_url
      ? `<a href="${escapeHtml(trip.fuel_receipt_url)}" target="_blank" rel="noopener">View fuel receipt</a>`
      : "",
  ].filter(Boolean).join(" · ");
  dialog.showModal();
}

function renderResource(page) {
  if (page === "trips") return renderDispatchWorkflow();
  if (page === "tires") return renderTireMonitoring();
  if (page === "vehicles") return renderVehicleManagement();
  const config = RESOURCE_CONFIG[page];
  const listKey = page === "fuel" ? "fuel_logs" : page;
  const rows = filterRows(state.data[listKey], config.columns);
  if (page === "trips") {
    const visibleTripIds = new Set(rows.map((trip) => String(trip.id)));
    state.selectedTripIds = new Set(
      [...state.selectedTripIds].filter((tripId) => visibleTripIds.has(tripId)),
    );
  }
  const hasOptions = config.fields.some((field) =>
    ["vehicle", "truck", "trailer", "driver"].includes(field.type),
  );
  if (page === "trips") {
    const needsReferences = config.fields.some(
      (field) =>
        (field.type === "truck" && !state.data.vehicles.some((item) => ["active", "available", "assigned"].includes(item.status))) ||
        (field.type === "trailer" && !(state.data.trailers || []).some((item) => item.status === "active")) ||
        (field.type === "driver" && !state.data.drivers.length),
    );
    return `
      ${header(
        "FLEET DATA",
        config.title,
        "Review trip details or view them independently by driver, truck, origin, or destination.",
        '<button class="button button-secondary" data-action="trip-export" type="button">Export Excel</button><button class="button button-primary" data-action="new-record" type="button"><span aria-hidden="true">＋</span> Add Trip</button>',
      )}
      <section class="panel records-panel trips-report">
        <div class="panel-heading records-heading">
          <div><p class="eyebrow">SHIPMENT MANIFEST</p><h2>${escapeHtml(config.title)}</h2></div>
          <label class="search-box"><span class="sr-only">Search trips</span><span aria-hidden="true">⌕</span><input type="search" id="record-search" placeholder="Search trips" value="${escapeHtml(state.search)}" /></label>
        </div>
        <nav class="trip-view-tabs" aria-label="Trip views">
          <button class="trip-view-tab ${state.tripsGroupBy ? "" : "trip-view-tab-active"}" type="button" data-action="trip-group" data-group-by="" aria-pressed="${!state.tripsGroupBy}">All trips</button>
          <button class="trip-view-tab ${state.tripsGroupBy === "driver_name" ? "trip-view-tab-active" : ""}" type="button" data-action="trip-group" data-group-by="driver_name" aria-pressed="${state.tripsGroupBy === "driver_name"}">By driver</button>
          <button class="trip-view-tab ${state.tripsGroupBy === "truck_plate_number" ? "trip-view-tab-active" : ""}" type="button" data-action="trip-group" data-group-by="truck_plate_number" aria-pressed="${state.tripsGroupBy === "truck_plate_number"}">By truck</button>
          <button class="trip-view-tab ${state.tripsGroupBy === "origin" ? "trip-view-tab-active" : ""}" type="button" data-action="trip-group" data-group-by="origin" aria-pressed="${state.tripsGroupBy === "origin"}">By origin</button>
          <button class="trip-view-tab ${state.tripsGroupBy === "destination" ? "trip-view-tab-active" : ""}" type="button" data-action="trip-group" data-group-by="destination" aria-pressed="${state.tripsGroupBy === "destination"}">By destination</button>
        </nav>
        ${state.data.user?.role !== "dispatcher" ? `
          <div class="trip-bulk-actions" aria-label="Bulk trip actions">
            <span class="record-count" aria-live="polite">${formatNumber(state.selectedTripIds.size)} selected</span>
            <button class="button button-secondary button-small" type="button" data-action="select-visible-trips" ${rows.length && !state.bulkDeletingTrips ? "" : "disabled"}>Select all ${formatNumber(rows.length)} visible</button>
            <button class="button button-secondary button-small" type="button" data-action="clear-trip-selection" ${state.selectedTripIds.size && !state.bulkDeletingTrips ? "" : "disabled"}>Clear selection</button>
            <button class="button button-secondary button-small trip-bulk-delete-button" type="button" data-action="bulk-delete-trips" ${state.selectedTripIds.size && !state.bulkDeletingTrips ? "" : "disabled"}>${state.bulkDeletingTrips ? "Deleting…" : "Delete selected"}</button>
          </div>` : ""}
        <p class="record-count trip-table-hint">${formatNumber(rows.length)} ${rows.length === 1 ? "record" : "records"} · Select a trip to view full details</p>
        <div class="trip-view-content">
          ${groupedTripMarkup(rows, config)}
        </div>
      </section>
      ${tripCreationWizardMarkup(config, needsReferences)}
      ${tripDetailsDialogMarkup()}`;
  }
  if (page === "fuel") {
    return `
      ${header(
        "FLEET DATA",
        config.title,
        "Review previously recorded fuel logs.",
        '<button class="button button-secondary" data-action="fuel-export" type="button">Export Excel</button>',
      )}
      <section class="panel records-panel">
        <div class="panel-heading records-heading">
          <div><p class="eyebrow">RECORDS</p><h2>${escapeHtml(config.title)}</h2></div>
          <label class="search-box"><span class="sr-only">Search ${escapeHtml(config.title.toLowerCase())}</span><span aria-hidden="true">⌕</span><input type="search" id="record-search" placeholder="Search records" value="${escapeHtml(state.search)}" /></label>
        </div>
        <p class="record-count">${formatNumber(rows.length)} ${rows.length === 1 ? "record" : "records"}</p>
        ${tableMarkup(rows, config.columns, state.data.user?.role === "dispatcher" ? null : config.api, { empty: `No ${config.singular} records` })}
      </section>`;
  }

  function renderVehicleManagement() {
    const isTrailer = state.vehicleSection === "trailers";
    const config = isTrailer ? RESOURCE_CONFIG.trailers : RESOURCE_CONFIG.vehicles;
    const records = isTrailer ? state.data.trailers || [] : state.data.vehicles || [];
    const rows = filterRows(records.map((record) => ({
      ...record,
      _asset_type: isTrailer ? "trailer" : "truck",
    })), config.columns);
    return `
      ${header("FLEET DATA", "Vehicles", "Manage trucks and trailers independently. Pallet capacity belongs to the trailer.")}
      <nav class="trip-view-tabs fleet-asset-tabs" aria-label="Vehicle types">
        <button class="trip-view-tab ${!isTrailer ? "trip-view-tab-active" : ""}" type="button" data-action="fleet-section" data-section="trucks" aria-pressed="${!isTrailer}">Trucks</button>
        <button class="trip-view-tab ${isTrailer ? "trip-view-tab-active" : ""}" type="button" data-action="fleet-section" data-section="trailers" aria-pressed="${isTrailer}">Trailers</button>
      </nav>
      <div class="resource-layout">
        <section class="panel form-panel">
          <div class="panel-heading"><div><p class="eyebrow">NEW ${isTrailer ? "TRAILER" : "TRUCK"}</p><h2>Add ${isTrailer ? "trailer" : "truck"}</h2></div></div>
          <form class="record-form" data-form="${isTrailer ? "trailers" : "vehicles"}">
            <div class="form-fields">${config.fields.map(fieldMarkup).join("")}</div>
            <p class="dialog-error" role="alert" hidden></p>
            <button class="button button-primary" type="submit">Save ${isTrailer ? "trailer" : "truck"}</button>
          </form>
        </section>
        <section class="panel records-panel">
          <div class="panel-heading records-heading">
            <div><p class="eyebrow">${isTrailer ? "TRAILER REGISTER" : "TRUCK REGISTER"}</p><h2>${escapeHtml(config.title)}</h2></div>
            <label class="search-box"><span class="sr-only">Search ${isTrailer ? "trailers" : "trucks"}</span><span aria-hidden="true">⌕</span><input type="search" id="record-search" placeholder="Search ${isTrailer ? "trailers" : "trucks"}" value="${escapeHtml(state.search)}" /></label>
          </div>
          <p class="record-count">${formatNumber(rows.length)} ${rows.length === 1 ? config.singular : `${config.singular}s`}</p>
          ${tableMarkup(rows, config.columns, null, {
            empty: `No ${config.singular} records`,
            rowAction: isTrailer ? "trailer-details" : undefined,
            rowLabel: isTrailer ? (row) => `View trailer ${row.plate_number || row.id} details` : undefined,
          })}
        </section>
      </div>
      ${isTrailer ? `
        <dialog class="record-dialog trailer-details-dialog" aria-labelledby="trailer-details-title">
          <div class="dialog-header">
            <div><p class="eyebrow">TRAILER DETAILS</p><h2 id="trailer-details-title">Trailer</h2></div>
            <button class="icon-button dialog-close" data-action="close-trailer-details" type="button" aria-label="Close trailer details">×</button>
          </div>
          <dl class="trip-details-grid trailer-details-content"></dl>
          <div class="dialog-actions">
            <button class="button button-secondary" data-action="delete-trailer-detail" type="button">Delete trailer</button>
            <button class="button button-primary" data-action="edit-trailer-detail" type="button">Edit trailer</button>
          </div>
        </dialog>` : ""}
      <dialog class="record-dialog fleet-edit-dialog" aria-labelledby="fleet-edit-title">
        <div class="dialog-header">
          <div><p class="eyebrow">FLEET ASSET</p><h2 id="fleet-edit-title">Edit record</h2></div>
          <button class="icon-button dialog-close" data-action="close-fleet-edit" type="button" aria-label="Close edit dialog">×</button>
        </div>
        <form class="dialog-form fleet-edit-form">
          <div class="dialog-fields"></div>
          <p class="dialog-error" role="alert" hidden></p>
          <div class="dialog-actions">
            <button class="button button-secondary" data-action="close-fleet-edit" type="button">Cancel</button>
            <button class="button button-primary" type="submit">Save changes</button>
          </div>
        </form>
      </dialog>`;
  }
  return `
    ${header("FLEET DATA", config.title, `Create and review ${config.singular} records.`)}
    <div class="resource-layout">
      <section class="panel form-panel">
        <div class="panel-heading"><div><p class="eyebrow">NEW RECORD</p><h2>Add ${escapeHtml(config.singular)}</h2></div></div>
        <form class="record-form" data-form="${page}">
          <div class="form-fields">${config.fields.map(fieldMarkup).join("")}</div>
          <button class="button button-primary" type="submit" ${hasOptions && config.fields.some((field) => (field.type === "vehicle" && !state.data.vehicles.length) || (field.type === "driver" && !state.data.drivers.length)) ? "disabled" : ""}>
            <span aria-hidden="true">＋</span> Save ${escapeHtml(config.singular)}
          </button>
        </form>
      </section>
      <section class="panel records-panel">
        <div class="panel-heading records-heading">
          <div><p class="eyebrow">RECORDS</p><h2>${escapeHtml(config.title)}</h2></div>
          <label class="search-box"><span class="sr-only">Search ${escapeHtml(config.title.toLowerCase())}</span><span aria-hidden="true">⌕</span><input type="search" id="record-search" placeholder="Search records" value="${escapeHtml(state.search)}" /></label>
        </div>
        <p class="record-count">${formatNumber(rows.length)} ${rows.length === 1 ? "record" : "records"}</p>
        ${tableMarkup(rows, config.columns, state.data.user?.role === "dispatcher" || page === "trips" ? null : config.api, { empty: `No ${config.singular} records` })}
      </section>
    </div>`;
}

function payrollOptionMarkup(records, selected, key, entityLabel, displayField) {
  return `<option value="">All ${entityLabel}s</option>${records.map((record) =>
    `<option value="${escapeHtml(record[key])}" ${String(record[key]) === String(selected) ? "selected" : ""}>${escapeHtml(record[displayField])}</option>`,
  ).join("")}`;
}

function payrollRows() {
  const report = state.payroll || { trips: [], drivers: [] };
  const filters = state.payrollFilters;
  const search = filters.ism_no.trim().toLocaleLowerCase();
  return report.trips.filter((trip) =>
    (!filters.driver_id || String(trip.driver_id) === filters.driver_id)
    && (!search || String(trip.ism_no || "").toLocaleLowerCase().includes(search))
    && (!filters.origin || trip.origin === filters.origin)
    && (!filters.destination || trip.destination === filters.destination),
  );
}

function invalidatePayrollReport() {
  state.payroll = null;
  state.payrollKey = "";
  state.payrollRequestedKey = "";
}

function sumCurrency(rows, field) {
  const cents = rows.reduce((total, row) => total + Math.round(Number(row[field] || 0) * 100), 0);
  return cents / 100;
}

function revenueDateOffset(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function revenueRangeForPreset(preset) {
  const end = dateInBusinessTimezone();
  const day = new Date(`${end}T00:00:00Z`);
  if (preset === "today") return { start_date: end, end_date: end };
  if (preset === "this_week") {
    const mondayOffset = (day.getUTCDay() + 6) % 7;
    return { start_date: revenueDateOffset(end, -mondayOffset), end_date: end };
  }
  if (preset === "this_year") return { start_date: `${end.slice(0, 4)}-01-01`, end_date: end };
  return { start_date: `${end.slice(0, 7)}-01`, end_date: end };
}

function revenueQueryParams() {
  const revenue = state.revenue;
  const params = new URLSearchParams({
    start_date: revenue.start_date,
    end_date: revenue.end_date,
    page: String(revenue.page),
    page_size: "25",
    sort_by: revenue.sort_by,
    sort_dir: revenue.sort_dir,
    bucket: revenue.bucket,
  });
  for (const key of [
    "origin", "destination", "route_number", "driver_id", "truck_id",
    "trailer_id", "pallet_capacity", "search",
  ]) {
    if (revenue[key]) params.set(key, revenue[key]);
  }
  return params;
}

function revenueQueryKey() {
  return revenueQueryParams().toString();
}

let revenueAbortController = null;
let revenueRequestId = 0;
let revenueSearchTimer = null;

async function loadRevenueReport() {
  if (state.page !== "revenue") return;
  const params = revenueQueryParams();
  const queryKey = params.toString();
  if (state.revenue.reportKey === queryKey || state.revenue.inflightKey === queryKey) return;
  revenueAbortController?.abort();
  const controller = new AbortController();
  revenueAbortController = controller;
  const requestId = ++revenueRequestId;
  state.revenue.inflightKey = queryKey;
  state.revenue.loading = true;
  state.revenue.error = "";
  state.revenue.report = null;
  render();
  try {
    const result = await api(`/api/revenue?${params}`, { signal: controller.signal });
    if (requestId !== revenueRequestId) return;
    state.revenue.report = result;
    state.revenue.reportKey = queryKey;
  } catch (error) {
    if (requestId !== revenueRequestId || error.name === "AbortError") return;
    state.revenue.error = error.message || "Could not load the Revenue dashboard.";
    state.revenue.reportKey = queryKey;
  } finally {
    if (requestId === revenueRequestId) {
      state.revenue.loading = false;
      state.revenue.inflightKey = "";
      if (state.page === "revenue") render();
    }
  }
}

function revenueOption(records, value, label) {
  return records.map((record) => {
    const selected = String(record.value) === String(value) ? "selected" : "";
    return `<option value="${escapeHtml(record.value)}" ${selected}>${escapeHtml(record.label)}</option>`;
  }).join("");
}

function revenueChartBars(items, labelField, valueField, countField, formatter = formatCurrency) {
  if (!items.length) return '<p class="revenue-empty-chart">No eligible trips in this selection.</p>';
  const max = Math.max(...items.map((item) => Number(item[valueField] || 0)), 0);
  return `<ol class="revenue-bars">${items.map((item) => {
    const value = Number(item[valueField] || 0);
    const width = max > 0 ? Math.max(2, (value / max) * 100) : 0;
    return `<li>
      <div class="revenue-bar-heading"><span>${escapeHtml(item[labelField] ?? "Unknown")}</span><strong>${escapeHtml(formatter(value))}</strong></div>
      <div class="revenue-bar-track" role="img" aria-label="${escapeHtml(item[labelField] ?? "Unknown")}: ${escapeHtml(formatter(value))}">
        <span style="width:${width.toFixed(2)}%"></span>
      </div>
      <small>${formatNumber(item[countField])} ${item[countField] === 1 ? "trip" : "trips"}</small>
    </li>`;
  }).join("")}</ol>`;
}

function revenueTrendMarkup(report) {
  const items = report.trend || [];
  if (!items.length) return '<p class="revenue-empty-chart">No eligible trips in this selection.</p>';
  const maxRevenue = Math.max(...items.map((item) => Number(item.revenue || 0)), 0);
  const maxTrips = Math.max(...items.map((item) => Number(item.trips || 0)), 0);
  return `<div class="revenue-trend" role="list" aria-label="Hauling revenue trend">
    ${items.map((item) => {
      const revenueHeight = maxRevenue ? Math.max(4, (Number(item.revenue || 0) / maxRevenue) * 100) : 0;
      const tripHeight = maxTrips ? Math.max(4, (Number(item.trips || 0) / maxTrips) * 100) : 0;
      return `<div class="revenue-trend-column" role="listitem" title="${escapeHtml(item.date)} · ${escapeHtml(formatCurrency(item.revenue))} · ${formatNumber(item.trips)} trips">
        <strong>${escapeHtml(formatCurrency(item.revenue))}</strong>
        <span class="revenue-trend-bars" aria-hidden="true">
          <i class="revenue-trend-bar" style="height:${revenueHeight.toFixed(2)}%"></i>
          <i class="revenue-trend-trip-bar" style="height:${tripHeight.toFixed(2)}%"></i>
        </span>
        <small>${escapeHtml(item.date)}</small>
        <span class="sr-only">${formatNumber(item.trips)} trips</span>
      </div>`;
    }).join("")}
  </div><p class="revenue-chart-note"><span class="revenue-legend-revenue">Revenue</span><span class="revenue-legend-trips">Trip volume</span> Bars use independent scales.</p>`;
}

function revenueExpensesMarkup(report) {
  const expenses = report.expenses || {};
  const rows = [
    ["Fuel costs", expenses.fuel_cost, `${formatNumber(expenses.fuel_log_count || 0)} records; ${formatNumber(expenses.fuel_missing_cost_count || 0)} without recorded cost`],
    ["Driver payroll expense", expenses.payroll_cost, `${formatNumber(expenses.payroll_recorded_trip_count || 0)} reviewed or finalized gross-pay items`],
    ["Maintenance", expenses.maintenance_cost, `${formatNumber(expenses.maintenance_record_count || 0)} service records`],
  ];
  const net = expenses.net_operating_revenue_available
    ? formatCurrency(expenses.net_operating_revenue)
    : "Unavailable";
  return `<article class="panel revenue-chart-panel revenue-expenses-panel">
    <div class="panel-heading"><div><p class="eyebrow">RECORDED COSTS</p><h2>Operating cost coverage</h2></div><span class="badge">Provisional</span></div>
    <dl class="revenue-expense-list">${rows.map(([label, amount, detail]) => `
      <div><dt>${escapeHtml(label)}<small>${escapeHtml(detail)}</small></dt><dd>${escapeHtml(formatCurrency(amount))}</dd></div>`).join("")}
      <div class="revenue-net-row"><dt>Net operating revenue<small>${escapeHtml(expenses.scope_note || "")}</small></dt><dd>${escapeHtml(net)}</dd></div>
    </dl>
    <p class="revenue-chart-note">Net subtracts recorded fuel, reviewed/finalized gross payroll, and maintenance costs. Payroll cash advances are not counted a second time. General operating expenses are not available in the current schema, so this is not a final profit figure.</p>
  </article>`;
}

function revenueRouteTableMarkup(report) {
  if (!(report.by_route || []).length) return "";
  const term = state.revenue.route_search.trim().toLocaleLowerCase();
  const direction = state.revenue.route_sort_dir === "asc" ? 1 : -1;
  const rows = (report.by_route || [])
    .filter((route) => !term || [
      route.route_label,
      route.route_number,
      route.origin,
      route.destination,
    ].some((value) => String(value ?? "").toLocaleLowerCase().includes(term)))
    .map((route) => ({
      ...route,
      average_revenue: route.trips ? Number(route.revenue) / Number(route.trips) : 0,
    }))
    .sort((left, right) => {
      const key = state.revenue.route_sort_by;
      const a = key === "label" ? String(left.route_label || "") : Number(left[key] || 0);
      const b = key === "label" ? String(right.route_label || "") : Number(right[key] || 0);
      const compared = typeof a === "string" ? a.localeCompare(b) : a - b;
      return compared === 0 ? String(left.route_label || "").localeCompare(String(right.route_label || "")) : compared * direction;
    });
  const columns = [
    ["route_number", "Route no."],
    ["route_label", "Route"],
    ["trips", "Trips", (value) => formatNumber(value)],
    ["revenue", "Recognized revenue", (value) => formatCurrency(value)],
    ["average_revenue", "Average per trip", (value) => formatCurrency(value)],
  ];
  return `<article class="panel revenue-chart-panel revenue-routes-panel">
    <div class="panel-heading"><div><p class="eyebrow">ROUTE PERFORMANCE</p><h2>Revenue by route</h2></div></div>
    <form class="revenue-route-tools" data-revenue-form="routes">
      <label class="search-box"><span aria-hidden="true">⌕</span><span class="sr-only">Filter routes</span><input name="route_search" type="search" placeholder="Filter routes" value="${escapeHtml(state.revenue.route_search)}" /></label>
      <label class="form-field"><span>Sort by</span><select name="route_sort_by">
        <option value="revenue" ${state.revenue.route_sort_by === "revenue" ? "selected" : ""}>Revenue</option>
        <option value="trips" ${state.revenue.route_sort_by === "trips" ? "selected" : ""}>Trip count</option>
        <option value="average_revenue" ${state.revenue.route_sort_by === "average_revenue" ? "selected" : ""}>Average revenue</option>
        <option value="label" ${state.revenue.route_sort_by === "label" ? "selected" : ""}>Route name</option>
      </select></label>
      <label class="form-field"><span>Direction</span><select name="route_sort_dir">
        <option value="desc" ${state.revenue.route_sort_dir === "desc" ? "selected" : ""}>Descending</option>
        <option value="asc" ${state.revenue.route_sort_dir === "asc" ? "selected" : ""}>Ascending</option>
      </select></label>
    </form>
    <div class="table-wrap revenue-route-table">${tableMarkup(rows, columns, null, { empty: "No routes match this filter" })}</div>
  </article>`;
}

function revenuePerformanceMarkup(report) {
  const panels = [];
  if ((report.trend || []).length) {
    panels.push(`<article class="panel revenue-chart-panel revenue-trend-panel"><div class="panel-heading"><div><p class="eyebrow">HAULING RATE REVENUE AND TRIP VOLUME</p><h2>Revenue trend</h2></div><span class="badge">${escapeHtml(state.revenue.bucket)}</span></div>${revenueTrendMarkup(report)}</article>`);
  }
  const breakdowns = [
    ["by_driver", "ASSOCIATED REVENUE", "Revenue by driver", "driver_name"],
    ["by_truck", "FLEET PERFORMANCE", "Revenue by truck", "truck_plate_number"],
    ["by_trailer", "TRAILER PERFORMANCE", "Revenue by trailer", "trailer_plate_number"],
  ];
  for (const [key, eyebrow, title, labelField] of breakdowns) {
    const rows = report[key] || [];
    if (!rows.length) continue;
    const note = key === "by_driver"
      ? '<p class="revenue-chart-note">Hauling revenue associated with assigned trips; not driver salary or profit.</p>'
      : "";
    panels.push(`<article class="panel revenue-chart-panel"><div class="panel-heading"><div><p class="eyebrow">${eyebrow}</p><h2>${title}</h2></div></div>${note}${revenueChartBars(rows, labelField, "revenue", "trips")}</article>`);
  }
  const combinations = (report.by_truck_trailer || []).map((row) => ({
    ...row,
    asset_label: `${row.truck_plate_number} + ${row.trailer_plate_number}`,
  }));
  if (combinations.length) {
    panels.push(`<article class="panel revenue-chart-panel"><div class="panel-heading"><div><p class="eyebrow">ASSET COMBINATIONS</p><h2>Revenue by truck + trailer</h2></div></div>${revenueChartBars(combinations, "asset_label", "revenue", "trips")}</article>`);
  }
  const capacities = (report.by_capacity || []).map((row) => ({
    ...row,
    capacity_label: row.pallet_capacity == null ? "Unknown capacity" : `${formatNumber(row.pallet_capacity)} pallets`,
  }));
  if (capacities.length) {
    panels.push(`<article class="panel revenue-chart-panel"><div class="panel-heading"><div><p class="eyebrow">TRAILER CONFIGURATION</p><h2>Revenue by pallet capacity</h2></div></div>${revenueChartBars(capacities, "capacity_label", "revenue", "trips")}</article>`);
  }
  const volume = (report.trip_volume || []).map((row) => ({ ...row, bucket_label: row.date }));
  if (volume.length) {
    panels.push(`<article class="panel revenue-chart-panel"><div class="panel-heading"><div><p class="eyebrow">VOLUME</p><h2>Rate-backed trip volume</h2></div></div>${revenueChartBars(volume, "bucket_label", "trips", "trips", formatNumber)}</article>`);
  }
  const routeTable = revenueRouteTableMarkup(report);
  if (routeTable) panels.push(routeTable);
  return panels.length ? `<section class="revenue-chart-grid">${panels.join("")}</section>` : "";
}

function revenueRecentTripsMarkup(report) {
  const columns = [
    ["trip_count", "Trip Count", tripCountCell],
    ["shipment_date", "Trip date"],
    ["id", "Trip ID"],
    ["ism_no", "ISM / reference"],
    ["route_pair", "Route", (_value, row) => escapeHtml(row.route_pair || `${row.origin || "Unknown"} → ${row.destination || "Unknown"}`)],
    ["driver_name", "Driver"],
    ["truck_plate_number", "Truck"],
    ["trailer_plate_number", "Trailer"],
    ["recognized_revenue", "Hauling rate revenue", (value) => formatCurrency(value)],
  ];
  return `<section class="panel revenue-ledger-panel">
    <div class="panel-heading"><div><p class="eyebrow">LATEST ACTIVITY</p><h2>Recent trips</h2><p class="page-description">Select a row to open its trip record. Rate revenue is zero only for cancelled trips or trips without a verified saved hauling-rate snapshot.</p></div></div>
    <div class="table-wrap revenue-recent-table">${tableMarkup(report.recent_trips || [], columns, null, { empty: "No trips in this date range", rowAction: "trip-details" })}</div>
  </section>`;
}

function revenueStatusBadge(status) {
  const labels = { pending: "Pending", eligible: "Eligible", cancelled: "Cancelled" };
  return `<span class="badge badge-revenue-${escapeHtml(status || "pending")}">${escapeHtml(labels[status] || "Pending")}</span>`;
}

function revenueLedgerMarkup(report) {
  const ledger = report.ledger || { items: [], page: 1, page_size: 25, total: 0 };
  const items = ledger.items || [];
  const columns = [
    ["trip_count", "Trip Count", tripCountCell],
    ["shipment_date", "Trip date"],
    ["id", "Trip ID", (value, row) => `<button class="text-button revenue-trip-link" type="button" data-action="revenue-trip-details" data-id="${escapeHtml(value)}">${escapeHtml(value)}</button>`],
    ["ism_no", "ISM / reference"],
    ["origin", "Origin"],
    ["destination", "Destination"],
    ["route_number", "Route"],
    ["driver_name", "Driver"],
    ["truck_plate_number", "Truck"],
    ["trailer_plate_number", "Trailer"],
    ["pallet_capacity", "Capacity", (value) => value == null ? "Unknown" : `${formatNumber(value)} pallets`],
    ["applied_rate", "Applied rate", (value) => value == null ? "Missing" : formatCurrency(value)],
    ["revenue_status", "Status", (value, row) =>
      `${revenueStatusBadge(value)}${value === "cancelled" ? '<small class="revenue-invalid-note">Excluded from rate revenue</small>' : !row.revenue_eligible ? '<small class="revenue-invalid-note">Rate snapshot requires review</small>' : ""}`],
    ["adjustments", "Adjustments", (value, row) => {
      const entries = row.adjustment_details || [];
      if (!entries.length) return formatCurrency(value);
      return `<details class="revenue-adjustment-list"><summary>${formatCurrency(value)} · ${entries.length}</summary><ul>${entries.map((entry) =>
        `<li>${escapeHtml(formatCurrency(entry.amount))} — ${escapeHtml(entry.reason)} <small>${escapeHtml(entry.created_at)}</small></li>`,
      ).join("")}</ul></details>`;
    }],
    ["recognized_revenue", "Hauling rate revenue", (value) => formatCurrency(value)],
    ["_manage", "Manage", (_value, row) => `<button class="button button-secondary button-small" type="button" data-action="revenue-manage-trip" data-id="${escapeHtml(row.id)}">Manage</button>`],
  ];
  const table = tableMarkup(items, columns, null, {
    empty: "No trips match these filters",
    rowAction: "trip-details",
    rowLabel: (row) => `View trip ${row.ism_no || row.id}`,
  });
  const first = ledger.total ? ((ledger.page - 1) * ledger.page_size) + 1 : 0;
  const last = Math.min(ledger.page * ledger.page_size, ledger.total);
  const pageCount = Math.max(1, Math.ceil(ledger.total / ledger.page_size));
  return `
    <div class="panel-heading revenue-ledger-heading">
      <div><p class="eyebrow">TRIP-LEVEL DETAIL</p><h2>Revenue Ledger</h2>
      <p class="page-description">Hauling rate total for these filters: <strong>${escapeHtml(formatCurrency(report.summary.total_revenue))}</strong></p></div>
      <span class="record-count">${formatNumber(ledger.total)} matching trips</span>
    </div>
    <form class="revenue-ledger-tools" data-revenue-form="ledger">
      <label class="search-box"><span aria-hidden="true">⌕</span><span class="sr-only">Search ledger</span><input name="search" type="search" maxlength="120" placeholder="Search trip, driver, or vehicle" value="${escapeHtml(state.revenue.search)}" /></label>
      <label class="form-field"><span>Sort ledger by</span><select name="sort_by">
        <option value="shipment_date" ${state.revenue.sort_by === "shipment_date" ? "selected" : ""}>Trip date</option>
        <option value="id" ${state.revenue.sort_by === "id" ? "selected" : ""}>Trip ID</option>
        <option value="route" ${state.revenue.sort_by === "route" ? "selected" : ""}>Route</option>
        <option value="revenue" ${state.revenue.sort_by === "revenue" ? "selected" : ""}>Hauling rate revenue</option>
      </select></label>
      <label class="form-field"><span>Direction</span><select name="sort_dir">
        <option value="desc" ${state.revenue.sort_dir === "desc" ? "selected" : ""}>Descending</option>
        <option value="asc" ${state.revenue.sort_dir === "asc" ? "selected" : ""}>Ascending</option>
      </select></label>
    </form>
    ${state.revenue.selectedTripId ? revenueManagePanel(items.find((item) => String(item.id) === String(state.revenue.selectedTripId))) : ""}
    <div class="table-wrap revenue-ledger-table">${table}</div>
    <div class="revenue-pagination">
      <span>Showing ${formatNumber(first)}–${formatNumber(last)} of ${formatNumber(ledger.total)}</span>
      <div><button class="button button-secondary button-small" data-action="revenue-page" data-page="${Math.max(1, ledger.page - 1)}" ${ledger.page <= 1 ? "disabled" : ""}>Previous</button>
      <span>Page ${formatNumber(ledger.page)} of ${formatNumber(pageCount)}</span>
      <button class="button button-secondary button-small" data-action="revenue-page" data-page="${Math.min(pageCount, ledger.page + 1)}" ${ledger.page >= pageCount ? "disabled" : ""}>Next</button></div>
    </div>`;
}

function revenueManagePanel(trip) {
  if (!trip) return "";
  return `<section class="panel revenue-manage-panel" aria-label="Manage trip revenue">
    <div class="panel-heading"><div><p class="eyebrow">MANAGEMENT ACTION</p><h2>Trip #${escapeHtml(trip.id)} · ${escapeHtml(trip.ism_no || "No ISM reference")}</h2></div>
      <button class="button button-secondary button-small" type="button" data-action="revenue-close-manage">Close</button></div>
    <p class="page-description">Revenue status changes require a reason and are audit-logged. Rate adjustments are append-only, auditable, and cannot reduce recognized revenue below zero.</p>
    <div class="revenue-management-forms">
      <form data-revenue-form="status" data-trip-id="${escapeHtml(trip.id)}">
        <label class="form-field"><span>Revenue status</span><select name="status">
          <option value="pending" ${trip.revenue_status === "pending" ? "selected" : ""}>Pending</option>
          <option value="eligible" ${trip.revenue_status === "eligible" ? "selected" : ""}>Eligible</option>
          <option value="cancelled" ${trip.revenue_status === "cancelled" ? "selected" : ""}>Cancelled</option>
        </select></label>
        <label class="form-field"><span>Reason</span><input name="reason" maxlength="1000" required /></label>
        <button class="button button-primary" type="submit">Save status</button>
      </form>
      <form data-revenue-form="adjustment" data-trip-id="${escapeHtml(trip.id)}">
        <label class="form-field"><span>Adjustment (₱; use negative to reverse)</span><input name="amount" type="number" step="0.01" required /></label>
        <label class="form-field"><span>Reason</span><input name="reason" maxlength="1000" required /></label>
        <button class="button button-secondary" type="submit">Add audited adjustment</button>
      </form>
    </div>
  </section>`;
}

function revenueDashboardMarkup(report) {
  const revenue = state.revenue;
  const routes = state.data.truck_routes || [];
  const drivers = state.data.drivers || [];
  const trucks = state.data.vehicles || [];
  const trailers = state.data.trailers || [];
  const routeNumbers = [...new Set(routes.map((route) => route.route_number).filter((value) => value != null))]
    .sort((left, right) => left - right);
  const capacities = [...new Set(trailers.map((trailer) => trailer.pallet_capacity).filter((value) => value != null))]
    .sort((left, right) => left - right);
  const start = revenue.start_date;
  const end = revenue.end_date;
  const isCurrentReport = report && revenue.reportKey === revenueQueryKey();
  const selectedReport = isCurrentReport ? report : null;
  const summary = selectedReport?.summary;
  const routeOptions = [...new Set(routes.map((route) => route.origin_code))].sort();
  const destinationOptions = [...new Set(routes.map((route) => route.destination_code))].sort();
  const options = selectedReport ? `
    <div class="stats-grid revenue-kpis">
      ${statCard("Total hauling rate revenue", formatCurrency(summary.total_revenue), "teal", "₱", "Verified saved trip rates and audited adjustments")}
      ${statCard("Rate-backed trips", formatNumber(summary.eligible_trips), "blue", "⌁", "Verified rate snapshot; cancelled trips excluded")}
      ${statCard("Average rate per trip", summary.average_revenue == null ? "—" : formatCurrency(summary.average_revenue), "green", "↗", "Hauling rate revenue divided by rate-backed trips")}
      ${statCard("Recorded fuel costs", formatCurrency(selectedReport.expenses?.fuel_cost), "orange", "⛽", `${formatNumber(selectedReport.expenses?.fuel_log_count || 0)} fuel logs`)}
      ${statCard("Payroll expenses", formatCurrency(selectedReport.expenses?.payroll_cost), "red", "₱", `${formatNumber(selectedReport.expenses?.payroll_recorded_trip_count || 0)} reviewed/finalized items; included in net`)}
      ${statCard("Net operating revenue", selectedReport.expenses?.net_operating_revenue_available ? formatCurrency(selectedReport.expenses.net_operating_revenue) : "Unavailable", "purple", "Δ", "Provisional; recorded expenses only")}
    </div>
    ${revenuePerformanceMarkup(selectedReport)}
    <section class="revenue-chart-grid">${revenueExpensesMarkup(selectedReport)}</section>
    ${revenueRecentTripsMarkup(selectedReport)}
    <section class="panel revenue-ledger-panel">${revenueLedgerMarkup(selectedReport)}</section>
    ${tripDetailsDialogMarkup()}` : `
      <div class="revenue-loading-grid" role="status" aria-live="polite"><span>Loading revenue report…</span>
        <div class="revenue-loading-cards"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <i class="revenue-loading-chart"></i><i class="revenue-loading-ledger"></i>
      </div>`;
  return `<div class="revenue-page">
    ${header("FINANCE", "Revenue & hauling performance", "Hauling rate totals use each trip's verified saved rate snapshot. Pending trips with a verified rate are included; cancelled or unverified trips are excluded.")}
    <details class="panel revenue-filter-panel" data-revenue-filters ${revenue.filters_open ? "open" : ""}>
      <summary class="revenue-filter-summary">
        <span><span class="eyebrow">REPORT FILTERS</span><strong>${escapeHtml(start)} through ${escapeHtml(end)}</strong></span>
        <span class="revenue-filter-toggle">${revenue.filters_open ? "Hide filters" : "Show filters"}</span>
      </summary>
      <form class="revenue-filters" data-revenue-form="filters">
        <label class="form-field"><span>Date range</span><select name="preset">
          <option value="today" ${revenue.preset === "today" ? "selected" : ""}>Today</option>
          <option value="this_week" ${revenue.preset === "this_week" ? "selected" : ""}>This week</option>
          <option value="this_month" ${revenue.preset === "this_month" ? "selected" : ""}>This month</option>
          <option value="this_year" ${revenue.preset === "this_year" ? "selected" : ""}>This year</option>
          <option value="custom" ${revenue.preset === "custom" ? "selected" : ""}>Custom range</option>
        </select></label>
        <label class="form-field"><span>Trend grouping</span><select name="bucket">
          <option value="day" ${revenue.bucket === "day" ? "selected" : ""}>Daily</option>
          <option value="week" ${revenue.bucket === "week" ? "selected" : ""}>Weekly</option>
          <option value="month" ${revenue.bucket === "month" ? "selected" : ""}>Monthly</option>
        </select></label>
        <label class="form-field"><span>From</span><input name="start_date" type="date" value="${escapeHtml(start)}" required /></label>
        <label class="form-field"><span>Through</span><input name="end_date" type="date" value="${escapeHtml(end)}" required /></label>
        <label class="form-field"><span>Origin</span><select name="origin"><option value="">All origins</option>${revenueOption(routeOptions.map((value) => ({ value, label: value })), revenue.origin)}</select></label>
        <label class="form-field"><span>Destination</span><select name="destination"><option value="">All destinations</option>${revenueOption(destinationOptions.map((value) => ({ value, label: value })), revenue.destination)}</select></label>
        <label class="form-field"><span>Route number</span><select name="route_number"><option value="">All routes</option>${revenueOption(routeNumbers.map((value) => ({ value, label: `Route ${value}` })), revenue.route_number)}</select></label>
        <label class="form-field"><span>Driver</span><select name="driver_id"><option value="">All drivers</option>${revenueOption(drivers.map((row) => ({ value: row.id, label: row.name })), revenue.driver_id)}</select></label>
        <label class="form-field"><span>Truck</span><select name="truck_id"><option value="">All trucks</option>${revenueOption(trucks.map((row) => ({ value: row.id, label: `${row.plate_number} · ${row.make || ""} ${row.model || ""}`.trim() })), revenue.truck_id)}</select></label>
        <label class="form-field"><span>Trailer</span><select name="trailer_id"><option value="">All trailers</option>${revenueOption(trailers.map((row) => ({ value: row.id, label: row.plate_number })), revenue.trailer_id)}</select></label>
        <label class="form-field"><span>Pallet capacity</span><select name="pallet_capacity"><option value="">All capacities</option>${revenueOption(capacities.map((value) => ({ value, label: `${formatNumber(value)} pallets` })), revenue.pallet_capacity)}</select></label>
        <button class="button button-secondary revenue-reset" type="button" data-action="revenue-reset">Reset filters</button>
      </form>
    </details>
    ${revenue.error ? `<section class="error-card revenue-error" role="alert"><p>${escapeHtml(revenue.error)}</p><button class="button button-primary" type="button" data-action="revenue-retry">Retry</button></section>` : ""}
    ${options}
  </div>`;
}

function renderPayroll() {
  const report = state.payroll;
  const [startDate, endDate] = [state.payrollPeriod.start_date, state.payrollPeriod.end_date];
  const key = `${startDate}:${endDate}`;
  if (state.payrollKey !== key && state.payrollRequestedKey !== key) {
    state.payrollRequestedKey = key;
    api(`/api/payroll?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`)
      .then((result) => {
        state.payroll = result;
        state.payrollKey = key;
        if (state.page === "payroll") render();
      })
      .catch((error) => {
        state.payrollRequestedKey = "";
        if (state.page === "payroll") {
          view.innerHTML = `${header("PAYROLL", "Payroll", "Driver earnings and payroll review.")}<div class="error-card"><p>${escapeHtml(error.message)}</p><button class="button button-primary" data-action="payroll-reload" type="button">Retry</button></div>`;
        }
      });
  }

  const drivers = report?.drivers || [];
  const allTrips = report?.trips || [];
  const qualifyingDriverKeys = new Set(drivers.map((driver) =>
    driver.driver_key || `id:${driver.driver_id}`,
  ));
  const visibleTrips = payrollRows().filter((trip) =>
    qualifyingDriverKeys.has(trip.driver_key || `id:${trip.driver_id}`),
  );
  const visibleIssues = (report?.issues || []).filter((trip) =>
    qualifyingDriverKeys.has(trip.driver_key || `id:${trip.driver_id}`),
  );
  const selectedDriver = state.payrollFilters.driver_id;
  const driverSummaries = drivers.filter((driver) =>
    !selectedDriver || String(driver.driver_id) === selectedDriver,
  );
  const payrollFilterDrivers = drivers
    .filter((driver) => driver.driver_id != null)
    .map((driver) => ({
      id: driver.driver_id,
      name: driver.driver_name,
    }));
  const totals = {
    gross: sumCurrency(driverSummaries, "gross_pay"),
    advances: sumCurrency(driverSummaries, "cash_advances"),
    overdraft: sumCurrency(driverSummaries.map((driver) => ({
      outstanding: driver.remaining_overdraft ?? driver.overdraft_balance,
    })), "outstanding"),
    net: sumCurrency(driverSummaries.map((driver) => ({
      payable: driver.final_net_pay ?? Math.max(Number(driver.net_before_overdraft || 0), 0),
    })), "payable"),
  };
  const visibleTripIds = new Set(
    visibleTrips.filter((trip) => trip.eligible).map((trip) => String(trip.id)),
  );
  const eligibleTripCounts = new Map();
  for (const trip of allTrips) {
    if (!trip.eligible || !visibleTripIds.has(String(trip.id))) continue;
    const key = trip.driver_key || `id:${trip.driver_id}`;
    eligibleTripCounts.set(key, (eligibleTripCounts.get(key) || 0) + 1);
  }
  const visibleTripsByDriver = new Map();
  for (const trip of visibleTrips) {
    const key = trip.driver_key || `id:${trip.driver_id}`;
    const driverTrips = visibleTripsByDriver.get(key) || [];
    driverTrips.push(trip);
    visibleTripsByDriver.set(key, driverTrips);
  }
  const advancesByDriver = new Map();
  for (const advance of report?.cash_advances || []) {
    const key = String(advance.driver_id);
    const driverAdvances = advancesByDriver.get(key) || [];
    driverAdvances.push(advance);
    advancesByDriver.set(key, driverAdvances);
  }
  const visibleSummary = driverSummaries.map((driver) => ({
    ...driver,
    total_trips: eligibleTripCounts.get(
      driver.driver_key || `id:${driver.driver_id}`,
    ) || 0,
  }));
  const status = report?.status || "draft";
  const isDraft = status === "draft";
  const tripColumns = [
    ["payroll_date", "Date"],
    ["driver_name", "Driver Name"],
    ["ism_no", "ISM Number"],
    ["origin", "Origin"],
    ["destination", "Destination"],
    ["pallet_capacity", "Trailer Capacity", (value) => value == null ? "Review required" : `${formatNumber(value)} pallets`],
    ["trip_classification", "Trip Type", (value) => value ? capitalize(value) : "Review required"],
    ["driver_allowance", "Driver Allowance", (value) => value == null ? "Not payable" : formatCurrency(value)],
    ["truck_route_rate", "Truck Hauling Rate", displayTruckRate],
    ["issue", "Review"],
  ];
  const origins = [...new Set(allTrips.map((trip) => trip.origin).filter(Boolean))].sort();
  const destinations = [...new Set(allTrips.map((trip) => trip.destination).filter(Boolean))].sort();
  const driverCards = visibleSummary.map((driver) => {
    const driverKey = driver.driver_key || `id:${driver.driver_id}`;
    const driverTrips = visibleTripsByDriver.get(driverKey) || [];
    const cashAdvances = advancesByDriver.get(String(driver.driver_id)) || [];
    return `
      <details class="payroll-driver-details">
        <summary>
          <span><strong>${escapeHtml(driver.driver_name)}</strong><small>${formatNumber(driver.total_trips)} eligible trips</small></span>
          <span class="payroll-summary-amount">${formatCurrency(driver.gross_pay)}</span>
          <span class="badge badge-${escapeHtml(status)}">${escapeHtml(status)}</span>
          <span class="button button-secondary button-small">View Details</span>
        </summary>
        <div class="payroll-driver-body">
          <section class="payroll-breakdown payroll-earnings">
            <div class="payroll-breakdown-heading"><p class="eyebrow">EARNINGS BREAKDOWN</p><span>${formatNumber(driverTrips.length)} trip line items</span></div>
            ${tableMarkup(driverTrips, tripColumns, null, { empty: "No trips for this driver in the selected filters" })}
          </section>
          <div class="payroll-breakdown-columns">
            <section class="payroll-breakdown payroll-deductions">
              <div class="payroll-breakdown-heading"><p class="eyebrow">DEDUCTIONS &amp; ADJUSTMENTS</p></div>
              <div class="table-wrap payroll-deductions-wrap">
                <table class="payroll-deductions-table">
                  <tbody>
                    <tr><th scope="row">Cash advances</th><td>${formatCurrency(driver.cash_advances)}</td></tr>
                    <tr><th scope="row">Claims</th><td>Coming Soon</td></tr>
                    <tr><th scope="row">Opening overdraft</th><td>${formatCurrency(driver.opening_overdraft)}</td></tr>
                    <tr><th scope="row">New overdraft</th><td>${formatCurrency(driver.new_overdraft)}</td></tr>
                    <tr><th scope="row">Overdraft deduction</th><td>${formatCurrency(driver.overdraft_deduction)}</td></tr>
                    <tr><th scope="row">Outstanding overdraft</th><td>${formatCurrency(driver.remaining_overdraft ?? driver.overdraft_balance)}</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section class="payroll-net-summary">
              <p class="eyebrow">NET PAY SUMMARY</p>
              <div><span>Gross earnings</span><strong>${formatCurrency(driver.gross_pay)}</strong></div>
              <div><span>Net before overdraft</span><strong>${formatCurrency(driver.net_before_overdraft)}</strong></div>
              <div class="payroll-net-pay"><span>Final net pay</span><strong>${formatCurrency(driver.final_net_pay ?? Math.max(Number(driver.net_before_overdraft || 0), 0))}</strong></div>
              <div><span>Remaining amount due</span><strong>${formatCurrency(driver.remaining_amount_due)}</strong></div>
            </section>
          </div>
          ${driver.overdraft_transactions?.length ? `<div><p class="eyebrow">OVERDRAFT TRANSACTION HISTORY</p>${tableMarkup(driver.overdraft_transactions, [
            ["effective_date", "Date"],
            ["transaction_type", "Transaction"],
            ["amount", "Amount", formatCurrency],
            ["remarks", "Remarks"],
          ], null, { empty: "No overdraft transactions" })}</div>` : ""}
          ${cashAdvances.length ? `<p class="record-count">Cash advances: ${cashAdvances.map((advance) => `${escapeHtml(advance.advance_date)} · ${formatCurrency(advance.amount)}${advance.remarks ? ` · ${escapeHtml(advance.remarks)}` : ""}`).join(" | ")}</p>` : ""}
        </div>
      </details>`;
  }).join("");
  return `
    <div class="payroll-page">
    ${header("FINANCE", "Payroll", "Review route-based earnings, advances, overdrafts, and driver payroll.", '<button class="button button-secondary" data-action="payroll-export" type="button">Export PDF</button>')}
    <section class="panel payroll-period-bar payroll-section payroll-period-details">
      <div class="panel-heading"><div><p class="eyebrow">PAY PERIOD</p><h2>Employee &amp; pay period details</h2></div><div class="page-heading-actions"><span class="badge badge-${escapeHtml(status)}">${escapeHtml(status)}</span>${status === "finalized" && report?.period?.id ? '<button class="button button-secondary" data-action="payroll-reopen" type="button">Reopen for regeneration</button>' : ""}</div></div>
      <form id="payroll-period-form" class="payroll-toolbar">
        <label class="form-field"><span>Period start</span><input name="start_date" type="date" value="${escapeHtml(startDate)}" required /></label>
        <label class="form-field"><span>Period end</span><input name="end_date" type="date" value="${escapeHtml(endDate)}" required /></label>
        <button class="button button-primary" type="submit">Generate Report</button>
      </form>
      <div class="payroll-filter-grid">
        <label class="form-field"><span>Driver</span><select id="payroll-driver-filter">${payrollOptionMarkup(payrollFilterDrivers, selectedDriver, "id", "driver", "name")}</select></label>
        <label class="form-field"><span>Search ISM number</span><input id="payroll-ism-filter" type="search" placeholder="Search ISM" value="${escapeHtml(state.payrollFilters.ism_no)}" /></label>
        <label class="form-field"><span>Origin</span><select id="payroll-origin-filter"><option value="">All origins</option>${origins.map((origin) => `<option ${origin === state.payrollFilters.origin ? "selected" : ""} value="${escapeHtml(origin)}">${escapeHtml(origin)}</option>`).join("")}</select></label>
        <label class="form-field"><span>Destination</span><select id="payroll-destination-filter"><option value="">All destinations</option>${destinations.map((destination) => `<option ${destination === state.payrollFilters.destination ? "selected" : ""} value="${escapeHtml(destination)}">${escapeHtml(destination)}</option>`).join("")}</select></label>
      </section>
    </div>
    <div class="stats-grid payroll-stats">
      ${statCard("Total Drivers", formatNumber(driverSummaries.length), "blue", "♙")}
      ${statCard("Total Trips", formatNumber(visibleTrips.filter((trip) => trip.eligible).length), "teal", "⌁")}
      ${statCard("Total Gross Payroll", formatCurrency(totals.gross), "green", "₱")}
      ${statCard("Total Cash Advances", formatCurrency(totals.advances), "orange", "↓")}
      ${statCard("Total Overdraft Balance", formatCurrency(totals.overdraft), "red", "↗")}
      ${statCard("Total Net Payable", formatCurrency(totals.net), "purple", "✓")}
    </div>
    <section class="panel payroll-workflow">
      <div><p class="eyebrow">PAYROLL WORKFLOW</p><h2>${escapeHtml(status === "finalized" ? "Payroll finalized" : status === "reviewed" ? "Ready for finalization" : "Draft payroll")}</h2><p class="page-description">Draft earnings use origin and destination only. A registered driver and ISM number are required when reviewing payroll. Claims are not deducted.</p></div>
      <div class="page-heading-actions">
        ${isDraft ? '<button class="button button-secondary" data-action="payroll-review" type="button">Review Payroll</button>' : ""}
        ${status === "reviewed" ? '<label class="settlement-toggle"><input id="settle-overdraft" type="checkbox" /> Settle overdraft from payable amount</label><button class="button button-primary" data-action="payroll-finalize" type="button">Finalize Payroll</button>' : ""}
      </div>
    </section>
    ${visibleIssues.length ? `<section class="panel payroll-issues"><div class="panel-heading"><div><p class="eyebrow">REQUIRES REVIEW</p><h2>${formatNumber(visibleIssues.length)} trips need attention</h2></div></div><p class="page-description">These trips are excluded from earnings. Resolve the origin, destination, route, or duplicate-payroll issue shown for each trip in the Trips data.</p>${tableMarkup(visibleIssues, tripColumns, null, { empty: "No review issues" })}</section>` : ""}
    <section class="panel payroll-advances">
      <div class="panel-heading"><div><p class="eyebrow">OVERDRAFT LEDGER</p><h2>Record an approved overdraft transaction</h2></div></div>
      <form id="overdraft-form" class="payroll-entry-form">
        <label class="form-field"><span>Driver</span><select name="driver_id" required><option value="">Select driver</option>${state.data.drivers.map((driver) => `<option value="${escapeHtml(driver.id)}">${escapeHtml(driver.name)}</option>`).join("")}</select></label>
        <label class="form-field"><span>Transaction</span><select name="transaction_type"><option value="opening">Opening balance</option><option value="new">New overdraft</option></select></label>
        <label class="form-field"><span>Effective date</span><input name="effective_date" type="date" value="${escapeHtml(endDate)}" required /></label>
        <label class="form-field"><span>Amount (₱)</span><input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label class="form-field"><span>Remarks</span><input name="remarks" type="text" maxlength="500" required /></label>
        <button class="button button-secondary" type="submit">Record Overdraft</button>
      </form>
      <p class="page-description">Overdraft entries require an explicit administrator action; negative payroll is never converted automatically.</p>
    </section>
    <section class="panel payroll-drivers">
      <div class="panel-heading"><div><p class="eyebrow">DRIVER STATEMENTS</p><h2>Payroll by driver</h2></div><span class="record-count">${formatNumber(visibleSummary.length)} drivers</span></div>
      ${driverCards || '<div class="empty-state"><span>₱</span><strong>No payroll results</strong><small>Select a period and generate the report.</small></div>'}
    </section>
    ${report?.audit_history?.length ? `<section class="panel payroll-issues"><div class="panel-heading"><div><p class="eyebrow">AUDIT HISTORY</p><h2>Payroll period activity</h2></div></div>${tableMarkup(report.audit_history.map((entry) => ({
      created_at: entry.created_at,
      action: entry.action,
      actor_id: entry.actor_id,
      details: JSON.stringify(entry.details || {}),
    })), [
      ["created_at", "Date"],
      ["action", "Action"],
      ["actor_id", "User"],
      ["details", "Details"],
    ], null, { empty: "No payroll changes recorded" })}</section>` : ""}
    <section class="panel records-panel trips-report payroll-trip-report">
      <div class="panel-heading"><div><p class="eyebrow">TRIP LINE ITEMS</p><h2>Payroll report detail</h2></div><span class="record-count">${formatNumber(visibleTrips.length)} trips</span></div>
      ${tableMarkup(visibleTrips, tripColumns, null, { empty: "No trips in this payroll period" })}
    </section>`;
}

function cashAdvanceRows() {
  const { driver_id: driverId, date_from: dateFrom, date_to: dateTo, search } =
    state.cashAdvances.filters;
  const query = search.trim().toLocaleLowerCase();
  return state.cashAdvances.records.filter((record) => {
    if (driverId && String(record.driver_id) !== driverId) return false;
    if (dateFrom && String(record.advance_date || "") < dateFrom) return false;
    if (dateTo && String(record.advance_date || "") > dateTo) return false;
    if (query && ![
      record.driver_name,
      record.reference,
      record.remarks,
      record.advance_date,
      record.amount,
    ].some((value) => String(value || "").toLocaleLowerCase().includes(query))) {
      return false;
    }
    return true;
  });
}

function renderCashAdvanceRecords() {
  const records = cashAdvanceRows();
  const filters = state.cashAdvances.filters;
  const startDate = state.payrollPeriod.start_date;
  const endDate = state.payrollPeriod.end_date;
  return `<div class="payroll-page">
    ${header("CASH ADVANCES", "Cash Advance Records", "Find and review cash advances recorded through payroll.")}
    <section class="panel payroll-advances cash-advance-panel">
      <div class="panel-heading"><div><p class="eyebrow">CASH ADVANCES</p><h2>Add cash advance</h2></div></div>
      <form id="cash-advance-form" class="payroll-entry-form cash-advance-form">
        <label class="form-field"><span>Payroll start date</span><input name="start_date" type="date" value="${escapeHtml(startDate)}" /></label>
        <label class="form-field"><span>Payroll end date</span><input name="end_date" type="date" value="${escapeHtml(endDate)}" /></label>
        <label class="form-field"><span>Driver</span><select name="driver_id" required><option value="">Select driver</option>${state.data.drivers.map((driver) => `<option value="${escapeHtml(driver.id)}">${escapeHtml(driver.name)}</option>`).join("")}</select></label>
        <label class="form-field"><span>Date</span><input name="advance_date" type="date" min="${escapeHtml(startDate)}" max="${escapeHtml(endDate)}" required /></label>
        <label class="form-field"><span>Amount (₱)</span><input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <button class="button button-primary cash-advance-submit" type="submit">Add advance</button>
        <details class="cash-advance-optional">
          <summary>Reference or note (optional)</summary>
          <div class="cash-advance-optional-fields">
            <label class="form-field"><span>Reference</span><input name="reference" type="text" maxlength="100" /></label>
            <label class="form-field"><span>Remarks</span><input name="remarks" type="text" maxlength="500" /></label>
          </div>
        </details>
      </form>
    </section>
    <section class="panel payroll-period-bar">
      <form class="payroll-toolbar" id="cash-advance-record-filter-form">
        <label class="form-field"><span>Driver</span><select name="driver_id">
          ${payrollOptionMarkup(state.data.drivers, filters.driver_id, "id", "driver", "name")}
        </select></label>
        <label class="form-field"><span>Date from</span><input name="date_from" type="date" value="${escapeHtml(filters.date_from)}" /></label>
        <label class="form-field"><span>Date to</span><input name="date_to" type="date" value="${escapeHtml(filters.date_to)}" /></label>
        <label class="form-field"><span>Search reference, note, driver, amount</span><input name="search" type="search" value="${escapeHtml(filters.search)}" placeholder="Enter search text" /></label>
        <button class="button button-primary" type="submit">Find records</button>
        <button class="button button-secondary" type="button" data-action="cash-advance-records-reset">Clear</button>
      </form>
    </section>
    ${state.cashAdvances.error ? `<section class="error-card" role="alert"><p>${escapeHtml(state.cashAdvances.error)}</p><button class="button button-primary" type="button" data-action="cash-advance-records-retry">Retry</button></section>` : ""}
    ${state.cashAdvances.loading ? '<p class="loading-card">Loading cash advance records…</p>' : ""}
    <section class="panel records-panel">
      <div class="panel-heading"><div><p class="eyebrow">CASH ADVANCE LEDGER</p><h2>Recorded advances</h2></div><span class="record-count">${formatNumber(records.length)} of ${formatNumber(state.cashAdvances.records.length)} records</span></div>
      ${tableMarkup(records, [
        ["advance_date", "Date"],
        ["driver_name", "Driver"],
        ["amount", "Amount (₱)", formatCurrency],
        ["reference", "Reference"],
        ["remarks", "Note"],
        ["payroll_period_id", "Payroll period"],
        ["created_at", "Entered"],
        ["_actions", "Action", (_value, row) => `<button class="icon-button delete-button" type="button" data-action="cash-advance-delete" data-id="${escapeHtml(row.id)}" aria-label="Delete cash advance">×</button>`],
      ], null, { empty: state.cashAdvances.records.length ? "No advances match these filters" : "No cash advance records have been entered" })}
    </section>
  </div>`;
}

async function loadCashAdvanceRecords(force = false) {
  const advances = state.cashAdvances;
  if (advances.loading || (advances.loaded && !force)) return;
  advances.loading = true;
  advances.error = "";
  if (state.page === "cash-advance-records") render();
  try {
    const result = await api("/api/payroll/cash-advances");
    advances.records = result.records || [];
    advances.loaded = true;
  } catch (error) {
    advances.error = error.message || "Could not load cash advance records.";
  } finally {
    advances.loading = false;
    if (state.page === "cash-advance-records") render();
  }
}

async function loadGeneratedPayroll() {
  const generated = state.generatedPayroll;
  generated.controller?.abort();
  const requestId = ++generated.requestId;
  const controller = new AbortController();
  generated.controller = controller;
  generated.loading = true;
  generated.error = "";
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);
  try {
    const result = await api(
      `/api/payroll/generated?page=${generated.page}`,
      { signal: controller.signal },
    );
    if (generated.requestId !== requestId) return;
    generated.reports = result.reports || [];
    generated.total = Number(result.total || 0);
    generated.pageSize = Number(result.page_size || generated.pageSize);
    generated.loaded = true;
  } catch (error) {
    if (generated.requestId !== requestId) return;
    generated.error = error.name === "AbortError"
      ? "Loading saved payroll reports timed out. Check your connection and try again."
      : error.message || "Could not load generated payroll.";
  } finally {
    window.clearTimeout(timeoutId);
    if (generated.requestId === requestId) {
      generated.loading = false;
      generated.controller = null;
      if (state.page === "generated-payroll") render();
    }
  }
}

function renderGeneratedPayroll() {
  const generated = state.generatedPayroll;
  if (!generated.loading && !generated.loaded && !generated.error) {
    loadGeneratedPayroll();
  }
  const reports = generated.reports;
  const pageCount = Math.max(1, Math.ceil(generated.total / generated.pageSize));
  const content = generated.loading && !generated.loaded
    ? '<section class="panel"><p>Loading saved payroll reports…</p></section>'
    : generated.error && !generated.loaded
      ? `<section class="error-card" role="alert"><p>${escapeHtml(generated.error)}</p><button class="button button-secondary" type="button" data-action="generated-payroll-retry">Retry</button></section>`
      : reports.length
        ? `<section class="panel records-panel">
            <p class="record-count">${formatNumber(generated.total)} saved reports · newest first</p>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>Pay period</th><th>Generated</th><th>Status</th><th>Drivers</th><th>Eligible trips</th><th>Gross payroll</th><th>Net payable</th><th>Filters</th><th>PDF</th></tr></thead>
              <tbody>${reports.map((report) => {
                const filters = Object.entries(report.filters || {})
                  .filter(([, value]) => value)
                  .map(([key, value]) => `${key.replace(/_/g, " ")}: ${value}`)
                  .join(" · ");
                return `<tr>
                  <td>${escapeHtml(report.start_date)} – ${escapeHtml(report.end_date)}</td>
                  <td>${escapeHtml(report.created_at ? new Date(report.created_at).toLocaleString() : "—")}</td>
                  <td>${statusBadge(report.status)}</td>
                  <td>${formatNumber(report.driver_count)}</td>
                  <td>${formatNumber(report.eligible_trip_count)}</td>
                  <td>${formatCurrency(report.gross_pay)}</td>
                  <td>${formatCurrency(report.net_payable)}</td>
                  <td>${escapeHtml(filters || "None")}</td>
                  <td><button class="button button-secondary button-small" type="button" data-action="generated-payroll-pdf" data-id="${escapeHtml(report.id)}">Download PDF</button></td>
                </tr>`;
              }).join("")}</tbody>
            </table></div>
            ${pageCount > 1 ? `<div class="page-heading-actions" aria-label="Generated payroll pages">
              <span class="record-count">Page ${formatNumber(generated.page)} of ${formatNumber(pageCount)}</span>
              <button class="button button-secondary button-small" type="button" data-action="generated-payroll-page" data-page="${generated.page - 1}" ${generated.page <= 1 ? "disabled" : ""}>Previous</button>
              <button class="button button-secondary button-small" type="button" data-action="generated-payroll-page" data-page="${generated.page + 1}" ${generated.page >= pageCount ? "disabled" : ""}>Next</button>
            </div>` : ""}
          </section>`
        : '<section class="panel empty-state"><span>₱</span><strong>No generated payroll reports yet</strong><small>Generate a payroll report from Payroll. Saved reports will appear here.</small></section>';
  return `<div class="payroll-page">
    ${header("FINANCE", "Generated Payroll", "Saved payroll snapshots for later review and printing.")}
    ${content}
  </div>`;
}

function settingsSectionNavigation() {
  const sections = [
    ["truck-rates", "Truck route rates"],
    ["financial", "Financial rates"],
    ["fleet", "Trucks & trailers"],
    ["drivers", "Drivers"],
    ["assignments", "Assignments"],
    ["dispatch", "Dispatch access"],
    ["duplicate-trips", "Duplicate trips"],
  ];
  return `<nav class="settings-section-tabs" aria-label="Settings sections">
    ${sections.map(([key, label]) => `
      <button class="trip-view-tab ${state.settings.section === key ? "trip-view-tab-active" : ""}"
        type="button" data-action="settings-section" data-section="${key}"
        aria-pressed="${state.settings.section === key}">${label}</button>`).join("")}
  </nav>`;
}

function renderFinancialSettings() {
  const settings = state.settings.data;
  const latestRateUpdate = settings.driver_pay_rate_history?.[0];
  const payRate = (capacity, routeClass) => settings.driver_pay_rates.find(
    (row) => Number(row.pallet_capacity) === capacity
      && row.route_class === routeClass,
  )?.allowance ?? "";
  const routes = settings.truck_routes;
  return `
    <section class="panel settings-group">
      <div class="panel-heading"><div><p class="eyebrow">DRIVER PAY</p><h2>Per-trip driver allowances</h2>
        <p class="page-description">These Philippine-peso allowances are selected by trailer capacity and trip length. Draft payroll recalculates with current settings; reviewed and finalized payroll snapshots remain unchanged. Each settings change is recorded with its user and effective date.</p></div></div>
      ${latestRateUpdate ? `<p class="page-description settings-rate-audit">Last changed by ${escapeHtml(latestRateUpdate.actor_email || latestRateUpdate.actor_id || "unknown user")} · effective ${escapeHtml(latestRateUpdate.effective_date || "date not recorded")}</p>` : ""}
      <form class="settings-payroll-rates-form settings-pay-form">
        <div class="table-wrap settings-table-wrap"><table class="settings-rate-table">
          <thead><tr><th>Trailer capacity</th><th>Short trip (₱)</th><th>Long trip (₱)</th></tr></thead>
          <tbody>${[50, 46, 36].map((capacity) => `<tr>
            <th scope="row">${capacity} pallets</th>
            ${["short", "long"].map((routeClass) => `<td><label class="sr-only" for="driver-allowance-${capacity}-${routeClass}">${capacity}-pallet ${routeClass}-trip allowance in Philippine pesos</label><input id="driver-allowance-${capacity}-${routeClass}" name="${capacity}_${routeClass}" type="number" min="0" step="0.01" value="${escapeHtml(payRate(capacity, routeClass))}" required /></td>`).join("")}
          </tr>`).join("")}</tbody>
        </table></div>
        <button class="button button-primary" type="submit">Save driver allowances</button>
      </form>
    </section>
    <section class="panel settings-group">
      <div class="panel-heading"><div><p class="eyebrow">FUEL PLANNING</p><h2>Route fuel-allocation defaults</h2>
        <p class="page-description">Optional route defaults are recorded in liters. They do not overwrite existing trip or fuel-log values.</p></div></div>
      <div class="table-wrap settings-table-wrap"><table class="settings-rate-table">
        <thead><tr><th>Route</th><th>Default allocation (L)</th><th>Active</th><th>Save</th></tr></thead>
        <tbody>${routes.map((route) => `<tr>
          <td>${escapeHtml(route.origin_name)} → ${escapeHtml(route.destination_name)}</td>
          <td><input form="settings-route-form-${escapeHtml(route.id)}" id="settings-fuel-${escapeHtml(route.id)}" name="fuel_allocation" type="number" min="0" step="0.01" value="${route.fuel_allocation == null ? "" : escapeHtml(route.fuel_allocation)}" placeholder="Not configured" />
            <label class="sr-only" for="settings-fuel-${escapeHtml(route.id)}">Fuel allocation for ${escapeHtml(route.origin_name)} to ${escapeHtml(route.destination_name)}</label></td>
          <td><label class="settings-active-control"><input form="settings-route-form-${escapeHtml(route.id)}" name="active" type="checkbox" ${route.active === false ? "" : "checked"} /> Active</label></td>
          <td><form id="settings-route-form-${escapeHtml(route.id)}" class="settings-route-form settings-inline-form" data-route-id="${escapeHtml(route.id)}"><button class="button button-secondary button-small" type="submit">Save route</button></form></td>
        </tr>`).join("") || '<tr><td colspan="4">No routes are configured.</td></tr>'}</tbody>
      </table></div>
    </section>`;
}

function renderTruckRouteRates() {
  const { truck_routes: routes, truck_route_rates: rates } = state.settings.data;
  const getRoute = (rate) => routes.find((row) => String(row.id) === String(rate.route_id))
    || routes.find((row) =>
      row.origin_code === rate.origin_code
        && row.destination_code === rate.destination_code,
    );
  return `<section class="panel settings-group">
    <div class="panel-heading"><div><p class="eyebrow">REVENUE</p><h2>Truck route rates</h2>
      <p class="page-description">Rates are selected by route direction and trailer pallet capacity. Changes apply to new trips; saved trip-rate snapshots are preserved.</p></div>
      <span class="record-count">${formatNumber(rates.length)} rates</span></div>
    <div class="table-wrap settings-table-wrap"><table class="settings-rate-table settings-route-rates-table">
      <thead><tr><th>Route No.</th><th>Origin</th><th>Destination</th><th>Capacity</th><th>Hauling rate (₱)</th><th>Active</th><th>Save</th></tr></thead>
      <tbody>${rates.map((rate) => {
        const route = getRoute(rate);
        const routeLabel = `Route ${route?.route_number ?? rate.route_id ?? "—"}: ${rate.origin_code} to ${rate.destination_code}, ${rate.pallet_capacity} pallets`;
        return `<tr>
          <td>${escapeHtml(route?.route_number ?? rate.route_id ?? "—")}</td>
          <td>${escapeHtml(rate.origin_code)}</td>
          <td>${escapeHtml(rate.destination_code)}</td>
          <td>${escapeHtml(rate.pallet_capacity)} pallets</td>
          <td><input form="settings-rate-form-${escapeHtml(rate.id)}" id="settings-rate-${escapeHtml(rate.id)}" name="hauling_rate" type="number" min="0" step="0.01" value="${rate.hauling_rate == null ? "" : escapeHtml(rate.hauling_rate)}" placeholder="Not configured" />
            <label class="sr-only" for="settings-rate-${escapeHtml(rate.id)}">Hauling rate for ${escapeHtml(routeLabel)}</label></td>
          <td><label class="settings-active-control"><input form="settings-rate-form-${escapeHtml(rate.id)}" name="active" type="checkbox" ${rate.active === false ? "" : "checked"} /> Active</label></td>
          <td><form id="settings-rate-form-${escapeHtml(rate.id)}" class="settings-route-rate-form settings-inline-form" data-rate-id="${escapeHtml(rate.id)}">
            <button class="button button-secondary button-small" type="submit">Save rate</button></form></td>
        </tr>`;
      }).join("") || '<tr><td colspan="7">No truck route rates are configured.</td></tr>'}</tbody>
    </table></div>
  </section>`;
}

async function loadSettings(force = false) {
  if (state.settings.loading || (state.settings.data && !force)) return;
  state.settings.loading = true;
  state.settings.error = "";
  try {
    state.settings.data = await api("/api/settings");
  } catch (error) {
    state.settings.error = error.message || "Could not load system settings.";
  } finally {
    state.settings.loading = false;
    if (state.page === "settings") render();
  }
}

function renderSettings() {
  if (state.data.user?.role !== "administrator") return "";
  if (!state.settings.data && !state.settings.loading && !state.settings.error) {
    loadSettings();
  }
  let content = "";
  if (state.settings.section === "financial") {
    content = state.settings.loading && !state.settings.data
      ? '<section class="panel"><p>Loading financial settings…</p></section>'
      : state.settings.error && !state.settings.data
        ? `<section class="error-card"><p>${escapeHtml(state.settings.error)}</p><button class="button button-secondary" type="button" data-action="settings-retry">Retry</button></section>`
        : state.settings.data ? renderFinancialSettings() : "";
  } else if (state.settings.section === "truck-rates") {
    content = state.settings.loading && !state.settings.data
        ? '<section class="panel"><p>Loading truck route rates…</p></section>'
        : state.settings.error && !state.settings.data
          ? `<section class="error-card"><p>${escapeHtml(state.settings.error)}</p><button class="button button-secondary" type="button" data-action="settings-retry">Retry</button></section>`
          : state.settings.data ? renderTruckRouteRates() : "";
  } else if (state.settings.section === "fleet") {
    content = renderResource("vehicles");
  } else if (state.settings.section === "drivers") {
    content = renderResource("drivers");
  } else if (state.settings.section === "assignments") {
    content = renderResource("assignments");
  } else if (state.settings.section === "dispatch") {
    if (
      !state.dispatch.loaded
      && !state.dispatch.loading
      && !state.dispatch.error
    ) {
      loadDispatchWorkflow();
    }
    content = state.dispatch.error && !state.dispatch.loaded
      ? `<section class="error-card"><p>${escapeHtml(state.dispatch.error)}</p><button class="button button-secondary" type="button" data-action="dispatch-reload">Retry dispatch configuration</button></section>`
      : state.dispatch.loaded
        ? dispatchAdminSetup()
        : '<section class="panel"><p>Loading dispatch configuration…</p></section>';
  } else if (state.settings.section === "duplicate-trips") {
    content = renderDuplicateTripSettings();
  }
  return `
    ${header("ADMINISTRATION", "Settings", "Manage fleet operations, configuration, and data cleanup.")}
    ${settingsSectionNavigation()}
    <div class="settings-content">${content}</div>`;
}

async function submitSettingsForm(form) {
  const formType = form.classList.contains("settings-payroll-rates-form")
    ? "driver-pay-rates"
    : form.classList.contains("settings-route-rate-form")
      ? "truck-rate"
      : "route";
  const formData = new FormData(form);
  const active = formType === "driver-pay-rates"
    ? null
    : form.elements.namedItem("active").checked;
  const payload = formType === "driver-pay-rates"
    ? Object.fromEntries(
      [50, 46, 36].flatMap((capacity) =>
        ["short", "long"].map((routeClass) => [
          `${capacity}_${routeClass}`,
          formData.get(`${capacity}_${routeClass}`),
        ]),
      ),
    )
    : formType === "truck-rate"
      ? {
      hauling_rate: formData.get("hauling_rate"),
        active,
      }
      : {
      fuel_allocation: formData.get("fuel_allocation"),
        active,
      };
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const url = formType === "driver-pay-rates"
      ? "/api/settings/driver-pay-rates"
      : formType === "truck-rate"
        ? `/api/settings/truck-rates/${encodeURIComponent(form.dataset.rateId)}`
        : `/api/settings/routes/${encodeURIComponent(form.dataset.routeId)}`;
    await api(url, { method: "PUT", body: payload });
    await loadSettings(true);
    showToast("Settings saved.");
  } catch (error) {
    showToast(error.message || "Could not save settings.", "error");
    if (submit.isConnected) submit.disabled = false;
  }
}

function render() {
  if (!state.data) return;
  for (const url of Object.values(state.dispatch.previewUrls)) {
    URL.revokeObjectURL(url);
  }
  state.dispatch.previewUrls = {};
  navigation.hidden = false;
  const isDedicatedAddTripPage =
    window.location.pathname === "/dispatcher/add-trip" && !window.location.hash;
  const isDispatcher = state.data.user?.role === "dispatcher";
  const isAdministrator = state.data.user?.role === "administrator";
  const legacySettingsSections = {
    vehicles: "fleet",
    drivers: "drivers",
    assignments: "assignments",
  };
  const requestedPage = location.hash.slice(1);
  if (legacySettingsSections[requestedPage]) {
    if (isAdministrator) {
      state.settings.section = legacySettingsSections[requestedPage];
      location.hash = "settings";
    } else {
      location.hash = "dashboard";
      showToast("You are not authorized to access this page.", "error");
    }
  }
  if (isDedicatedAddTripPage) {
    state.page = "trips";
  } else {
    state.page = location.hash.slice(1) in TITLES ? location.hash.slice(1) : "dashboard";
  }
  if (
    state.page === "completed-trips"
    && state.data.user?.can_add_completed_trip !== true
  ) {
    state.page = "dashboard";
    location.hash = "dashboard";
    showToast("You are not authorized to access this page.", "error");
  }
  if (state.page === "settings" && !isAdministrator) {
    state.page = "dashboard";
    location.hash = "dashboard";
    showToast("Settings are only available to administrators.", "error");
  }
  const dispatcherPages = new Set(["dashboard", "trips", "fuel", "maintenance", "tires"]);
  if (state.data.user?.can_add_completed_trip === true) {
    dispatcherPages.add("completed-trips");
  }
  if (state.page !== "trips" && isDispatcher) {
    state.dispatch.tab = "departures";
  }
  if (isDispatcher && !dispatcherPages.has(state.page)) {
    location.hash = "dashboard";
    state.page = "dashboard";
  }
  if (state.page === "trip-records" && !isAdministrator) {
    location.hash = "dashboard";
    state.page = "dashboard";
  }
  if (state.page === "trip-reports" && !isAdministrator) {
    location.hash = "dashboard";
    state.page = "dashboard";
    showToast("Trip reports are only available to administrators.", "error");
  }
  if (state.page === "generated-payroll" && !isAdministrator) {
    location.hash = "dashboard";
    state.page = "dashboard";
    showToast("Generated payroll is only available to administrators.", "error");
  }
  syncCompletedTripsNavigation();
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.hidden = (isDispatcher && link.dataset.page && !dispatcherPages.has(link.dataset.page))
      || (link.dataset.role === "administrator" && !isAdministrator);
  });
  document.querySelectorAll(".nav-group").forEach((group) => {
    group.hidden = !group.querySelector(".nav-link:not([hidden])");
  });
  document.title = `${TITLES[state.page]} · Good Luck Forwarding Systems Inc.`;
  const isAddTripRoute =
    window.location.pathname === "/dispatcher/add-trip" && !window.location.hash;
  document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
    const active = link.dataset.dispatchTab
      ? state.page === "trips" && state.dispatch.tab === link.dataset.dispatchTab && !isAddTripRoute
      : link.dataset.navRoute === "add-trip"
      ? isAddTripRoute
      : !link.dataset.navRoute && link.dataset.page === state.page && !isAddTripRoute;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-nav-category]").forEach((group) => {
    group.classList.toggle("has-active-page", Boolean(group.querySelector(".nav-link.active")));
  });
  if (isDedicatedAddTripPage && !isDispatcher) {
    const config = RESOURCE_CONFIG.trips;
    const needsReferences = config.fields.some(
      (field) =>
        (field.type === "truck" && !state.data.vehicles.some((item) => ["active", "available", "assigned"].includes(item.status))) ||
        (field.type === "trailer" && !(state.data.trailers || []).some((item) => item.status === "active")) ||
        (field.type === "driver" && !state.data.drivers.length),
    );
    view.innerHTML = tripCreationWizardMarkup(config, needsReferences, true);
  } else {
    view.innerHTML = state.page === "dashboard"
      ? renderDashboard()
      : state.page === "payroll" ? renderPayroll()
        : state.page === "cash-advance-records" ? renderCashAdvanceRecords()
        : state.page === "generated-payroll" ? renderGeneratedPayroll()
        : state.page === "revenue" ? revenueDashboardMarkup(state.revenue.report)
            : state.page === "trip-reports" ? renderTripReports()
            : state.page === "trip-records" ? renderTripRecords()
                : state.page === "completed-trips" ? renderCompletedTrips()
                    : state.page === "settings" ? renderSettings()
                : renderResource(state.page);
  }
  const dispatchDepartureForm = view.querySelector(".dispatch-departure-form");
  if (dispatchDepartureForm) {
    setDispatchWizardStep(dispatchDepartureForm, state.dispatch.departureWizardStep);
    validateDispatchPalletQuantity(dispatchDepartureForm);
    updateDispatchDepartureAvailability(dispatchDepartureForm);
  }
  if (state.page === "revenue" && !state.revenue.loading
      && state.revenue.reportKey !== revenueQueryKey()) {
    loadRevenueReport();
  }
  if (state.page === "tires" && (
    state.tires.requestedKey !== tireQueryKey()
    || (!state.tires.loading && !state.tires.summary && !state.tires.error)
  )) {
    loadTireMonitoring();
  }
  if (
    state.page === "completed-trips"
    && state.data.user?.can_add_completed_trip === true
    && !state.completedTrips.loading
    && state.completedTrips.requestedKey !== completedTripFilterKey()
  ) {
    loadCompletedTrips();
  }
  if (
    state.page === "cash-advance-records"
    && !state.cashAdvances.loading
    && !state.cashAdvances.loaded
  ) {
    loadCashAdvanceRecords();
  }
  view.querySelectorAll('form[data-form="trips"]:not(.trip-wizard-form), .trip-edit-form').forEach((form) => {
    refreshTripDestinationOptions(form);
  });
  const wizardForm = tripWizardForm();
  if (wizardForm) {
    if (!wizardForm.elements.namedItem("shipment_date").value) {
      wizardForm.elements.namedItem("shipment_date").value = isoDate(new Date());
    }
    refreshTripDestinationOptions(wizardForm);
    updateTripWizard(wizardForm);
    if (!window.location.pathname.endsWith("/dispatcher/add-trip")) {
      wizardForm.closest(".trip-wizard-dialog").addEventListener("close", () => {
        resetTripWizard(wizardForm);
      });
    }
  }
  if (state.notificationTarget?.module === state.page) {
    const recordRow = [...view.querySelectorAll("[data-record-id]")].find(
      (row) => row.dataset.recordId === String(state.notificationTarget.recordId),
    );
    state.notificationTarget = null;
    if (recordRow) {
      recordRow.classList.add("notification-highlight");
      recordRow.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => recordRow.classList.remove("notification-highlight"), 4000);
    }
  }
}

function tripFuelRecords(tripId) {
  return (state.data?.fuel_logs || []).filter(
    (record) => String(record.trip_id) === String(tripId),
  );
}

function tripConfiguredFuelAllocation(trip) {
  const routes = state.data?.truck_routes || [];
  const route = routes.find((record) => String(record.id) === String(trip.route_id))
    || routes.find((record) =>
      [record.origin_code, record.origin_name].some(
        (location) => String(location || "").toUpperCase() === String(trip.origin || "").toUpperCase(),
      )
        && [record.destination_code, record.destination_name].some(
          (location) => String(location || "").toUpperCase() === String(trip.destination || "").toUpperCase(),
        ),
    );
  if (route?.fuel_allocation === null || route?.fuel_allocation === undefined) return null;
  const amount = Number(route.fuel_allocation);
  return Number.isFinite(amount) ? amount : null;
}

function fuelRecordStatus(record) {
  const statuses = {
    pending: "Pending",
    submitted: "Submitted",
    verified: "Verified",
    missing: "Missing",
  };
  const status = String(record.status || record.record_status || "").trim().toLowerCase();
  return statuses[status] || "Submitted";
}

function fuelStatusBadge(status) {
  const className = status.toLowerCase().replaceAll(" ", "_");
  return `<span class="badge badge-${escapeHtml(className)}">${escapeHtml(status)}</span>`;
}

function fuelSubmissionDetails(record) {
  const createdAt = record.created_at ? new Date(record.created_at) : null;
  const hasTimestamp = createdAt && !Number.isNaN(createdAt.getTime());
  const date = hasTimestamp
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(createdAt)
    : record.logged_on || "Not recorded";
  const time = hasTimestamp
    ? new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(createdAt)
    : "Not recorded";
  const currentUser = state.data?.user || {};
  const submitter = record.created_by
    ? (String(record.created_by) === String(currentUser.id)
      ? currentUser.full_name || currentUser.email || "Current dispatcher"
      : `Dispatcher ID ${record.created_by}`)
    : "Not recorded";
  return {
    date,
    dateLabel: hasTimestamp || !record.logged_on ? "Submission date" : "Record date",
    time,
    submitter,
  };
}

function fuelInvoiceMarkup(record, tripTitle) {
  if (!record.invoice_image_url) {
    return `<p class="fuel-invoice-empty">No invoice image uploaded for this record.</p>`;
  }
  const imageUrl = escapeHtml(record.invoice_image_url);
  const recordId = escapeHtml(record.id);
  return `
    <div class="fuel-invoice-media">
      <button class="fuel-invoice-image-button" type="button" data-action="preview-image"
        data-image-title="Fuel invoice"
        data-image-url="${imageUrl}" data-image-alt="Fuel invoice for ${escapeHtml(tripTitle)} (record #${recordId})"
        aria-label="Enlarge fuel invoice for record ${recordId}" disabled>
        <img class="fuel-invoice-thumbnail" src="${imageUrl}" alt="Fuel invoice thumbnail for ${escapeHtml(tripTitle)}"
          loading="lazy" />
      </button>
      <p class="fuel-invoice-image-loading" role="status">Loading invoice image…</p>
      <p class="fuel-invoice-image-error" role="alert" hidden>Invoice image is unavailable.</p>
    </div>`;
}

function updateFuelInvoiceImageState(container) {
  container.querySelectorAll(".fuel-invoice-thumbnail").forEach((image) => {
    const media = image.closest(".fuel-invoice-media");
    const button = media.querySelector(".fuel-invoice-image-button");
    const loading = media.querySelector(".fuel-invoice-image-loading");
    const error = media.querySelector(".fuel-invoice-image-error");
    const markLoaded = () => {
      media.classList.add("is-loaded");
      button.disabled = false;
      loading.hidden = true;
    };
    const markUnavailable = () => {
      media.classList.add("is-error");
      button.disabled = true;
      image.hidden = true;
      loading.hidden = true;
      error.hidden = false;
    };
    image.addEventListener("load", markLoaded, { once: true });
    image.addEventListener("error", markUnavailable, { once: true });
    if (image.complete) {
      if (image.naturalWidth > 0) markLoaded();
      else markUnavailable();
    }
  });
}

function openImagePreview(button) {
  const previewDialog = document.querySelector(".image-preview-dialog");
  const previewImage = previewDialog?.querySelector("img");
  const loading = previewDialog?.querySelector(".fuel-invoice-image-loading");
  const error = previewDialog?.querySelector(".fuel-invoice-image-error");
  if (!previewDialog || !previewImage || !loading || !error) return;

  previewDialog.querySelector("#image-preview-title").textContent =
    `${button.dataset.imageTitle || "Image"} preview`;
  previewImage.hidden = true;
  loading.hidden = false;
  error.hidden = true;
  previewImage.alt = button.dataset.imageAlt || button.dataset.imageTitle || "Image preview";
  previewImage.onload = () => {
    previewImage.hidden = false;
    loading.hidden = true;
  };
  previewImage.onerror = () => {
    previewImage.hidden = true;
    loading.hidden = true;
    error.hidden = false;
  };
  previewImage.src = button.dataset.imageUrl;
  if (previewImage.complete) {
    if (previewImage.naturalWidth > 0) {
      previewImage.hidden = false;
      loading.hidden = true;
    } else {
      loading.hidden = true;
      error.hidden = false;
    }
  }
  if (!previewDialog.open) previewDialog.showModal();
}

function tripFuelDetailsMarkup(trip, tripTitle) {
  const records = tripFuelRecords(trip.id);
  const savedAllocations = records
    .map((record) => record.fuel_allocation)
    .filter((amount) => amount !== null && amount !== undefined && Number.isFinite(Number(amount)))
    .map(Number);
  const configuredAllocation = tripConfiguredFuelAllocation(trip);
  const allocationTotal = savedAllocations.length
    ? savedAllocations.reduce((total, amount) => total + amount, 0)
    : configuredAllocation;
  const allocationSource = savedAllocations.length
    ? "Saved fuel record allocation"
    : configuredAllocation !== null ? "Configured route allocation" : "Not recorded";
  const costs = records
    .map((record) => record.total_cost ?? record.actual_expense)
    .filter((amount) => amount !== null && amount !== undefined && Number.isFinite(Number(amount)))
    .map(Number);
  const totalCost = costs.length ? costs.reduce((total, amount) => total + amount, 0) : null;
  const invoiceCount = records.filter((record) => record.invoice_image_url).length;
  const statuses = [...new Set(records.map(fuelRecordStatus))];
  const overallStatus = statuses.length === 0
    ? "Missing"
    : statuses.length === 1 ? statuses[0] : "Multiple statuses";
  const recordsMarkup = records.map((record) => {
    const submission = fuelSubmissionDetails(record);
    const status = fuelRecordStatus(record);
    const quantity = record.quantity === null || record.quantity === undefined
      ? ""
      : `<div class="trip-detail-item"><dt>Fuel quantity</dt><dd>${escapeHtml(formatNumber(record.quantity))} L</dd></div>`;
    return `
      <article class="fuel-record-card">
        <div class="fuel-record-heading">
          <h4>Fuel record #${escapeHtml(record.id)}</h4>
          ${fuelStatusBadge(status)}
        </div>
        <dl class="trip-details-grid fuel-record-details">
          <div class="trip-detail-item"><dt>Fuel allocation amount</dt><dd>${record.fuel_allocation == null ? "Not recorded" : escapeHtml(formatCurrency(record.fuel_allocation))}</dd></div>
          <div class="trip-detail-item"><dt>Fuel cost / allocated value</dt><dd>${record.total_cost == null && record.actual_expense == null ? "Not recorded" : escapeHtml(formatCurrency(record.total_cost ?? record.actual_expense))}</dd></div>
          ${quantity}
          <div class="trip-detail-item"><dt>${escapeHtml(submission.dateLabel)}</dt><dd>${escapeHtml(submission.date)}</dd></div>
          <div class="trip-detail-item"><dt>Submission time</dt><dd>${escapeHtml(submission.time)}</dd></div>
          <div class="trip-detail-item"><dt>Submitting dispatcher</dt><dd>${escapeHtml(submission.submitter)}</dd></div>
        </dl>
        <div class="fuel-record-invoice">
          <h5>Fuel invoice / receipt</h5>
          ${fuelInvoiceMarkup(record, tripTitle)}
        </div>
      </article>`;
  }).join("");

  return `
    <section class="fuel-allocation-section" aria-labelledby="fuel-allocation-title">
      <div class="fuel-allocation-heading">
        <div><p class="eyebrow">TRIP FUEL</p><h3 id="fuel-allocation-title">Fuel Allocation Details</h3></div>
        ${fuelStatusBadge(overallStatus)}
      </div>
      <dl class="fuel-allocation-summary">
        <div class="trip-detail-item">
          <dt>Total Fuel Allocation</dt>
          <dd>${allocationTotal === null ? "Not configured" : escapeHtml(formatCurrency(allocationTotal))}</dd>
          <small>${escapeHtml(allocationSource)}</small>
        </div>
        <div class="trip-detail-item">
          <dt>Total Fuel Cost / Allocated Value</dt>
          <dd>${totalCost === null ? "Not recorded" : escapeHtml(formatCurrency(totalCost))}</dd>
        </div>
        <div class="trip-detail-item"><dt>Number of Fuel Records</dt><dd>${formatNumber(records.length)}</dd></div>
        <div class="trip-detail-item"><dt>Invoice Image Preview</dt><dd>${formatNumber(invoiceCount)} ${invoiceCount === 1 ? "image" : "images"}</dd></div>
      </dl>
      ${records.length
        ? `<div class="fuel-record-list">${recordsMarkup}</div>`
        : `<p class="fuel-record-empty">No fuel record submitted for this trip.</p>`}
    </section>`;
}

function openTripDetails(tripId, tripOverride = null) {
  const trip = tripOverride
    || state.data?.trips?.find((record) => String(record.id) === String(tripId));
  const dialog = view.querySelector(".trip-details-dialog");
  if (!trip || !dialog) return false;

  const trailer = (state.data.trailers || []).find(
    (record) => String(record.id) === String(trip.trailer_id),
  );
  const trailerLabel = trip.trailer_plate_number
    || trailer?.plate_number
    || (trip.trailer_id ? `Trailer #${trip.trailer_id}` : "Not assigned");
  const title = trip.ism_no ? `Trip ${trip.ism_no}` : `Trip #${trip.id}`;
  dialog.querySelector("#trip-details-title").textContent = title;
  state.editingTrip = trip;
  const detailFields = [
    ["Trip Count", trip.trip_count == null ? "—" : formatNumber(trip.trip_count)],
    ["Shipment date", trip.shipment_date],
    ["Time in", trip.time_in],
    ["Time out", trip.time_out],
    ["Origin", trip.origin],
    ["Destination", trip.destination],
    ["Truck", [trip.truck_plate_number || trip.plate_number, trip.make, trip.model].filter(Boolean).join(" · ")],
    ["Trailer", trailerLabel],
    ["Driver", trip.driver_name],
    ["Route No.", trip.route_number],
    ["Route Pair", trip.route_pair],
    ["Pallet Capacity", trip.pallet_capacity ? `${trip.pallet_capacity} pallets` : "Review required"],
    ["Trip Type", trip.trip_classification ? capitalize(trip.trip_classification) : "Review required"],
    ["Driver Allowance", trip.driver_allowance == null ? "Review required" : formatCurrency(trip.driver_allowance)],
    ["Truck Hauling Rate", trip.truck_route_rate == null ? "Rate not configured" : formatCurrency(trip.truck_route_rate)],
    ["Rate review", trip.trip_rate_review_required ? "Required" : "Not required"],
    ["Load", trip.load_details],
    ["Trip/Fuel", trip.trip_fuel],
    ["Route", trip.route],
    ["Notes", trip.notes],
  ];
  const detailsMarkup = detailFields
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim())
    .map(([label, value]) => `
      <div class="trip-detail-item">
        <dt>${escapeHtml(label)}</dt>
        <dd>${escapeHtml(value)}</dd>
      </div>`)
    .join("");
  const departureIsSet = Boolean(trip.time_out);
  const arrivalIsSet = Boolean(trip.time_in);
  const tripTimeControlsMarkup = `
    <div class="trip-detail-actions trip-time-actions">
      <button class="button button-secondary" data-action="record-trip-time-out" type="button" ${departureIsSet ? "disabled" : ""}>
        ${departureIsSet ? "Departure recorded" : "Record departure"}
      </button>
      <button class="button button-secondary" data-action="record-trip-time-in" type="button" ${arrivalIsSet ? "disabled" : ""}>
        ${arrivalIsSet ? "Arrival recorded" : "Record arrival"}
      </button>
    </div>
    <form class="trip-time-record-form" data-trip-id="${escapeHtml(trip.id)}" data-time-kind="out" hidden>
      <div class="dialog-fields">
        <label class="form-field">
          <span>Departure time</span>
          <input name="time_value" type="time" required value="${trip.time_out || ""}" />
        </label>
        <label class="form-field">
          <span>Departure location</span>
          <select name="location" required>
            ${(state.data?.warehouses || []).map((warehouse) => `<option value="${escapeHtml(warehouse.name || warehouse.code || warehouse)}" ${warehouse.name === trip.origin || warehouse.code === trip.origin ? "selected" : ""}>${escapeHtml(warehouse.name || warehouse.code || warehouse)}</option>`).join("") || `<option value="${escapeHtml(trip.origin || "")}">${escapeHtml(trip.origin || "Choose origin")}</option>`}
          </select>
        </label>
      </div>
      <p class="dialog-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button class="button button-secondary" data-action="cancel-trip-time-record" type="button">Cancel</button>
        <button class="button button-primary" type="submit">Save departure</button>
      </div>
    </form>
    <form class="trip-time-record-form" data-trip-id="${escapeHtml(trip.id)}" data-time-kind="in" hidden>
      <div class="dialog-fields">
        <label class="form-field">
          <span>Arrival time</span>
          <input name="time_value" type="time" required value="${trip.time_in || ""}" />
        </label>
        <label class="form-field">
          <span>Arrival location</span>
          <select name="location" required>
            ${(state.data?.warehouses || []).map((warehouse) => `<option value="${escapeHtml(warehouse.name || warehouse.code || warehouse)}" ${warehouse.name === trip.destination || warehouse.code === trip.destination ? "selected" : ""}>${escapeHtml(warehouse.name || warehouse.code || warehouse)}</option>`).join("") || `<option value="${escapeHtml(trip.destination || "")}">${escapeHtml(trip.destination || "Choose destination")}</option>`}
          </select>
        </label>
      </div>
      <p class="dialog-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button class="button button-secondary" data-action="cancel-trip-time-record" type="button">Cancel</button>
        <button class="button button-primary" type="submit">Save arrival</button>
      </div>
    </form>`;
  const imageMarkup = trip.manifest_image_url
    ? `<section class="trip-manifest-preview">
        <h3>Load manifest</h3>
        <button class="image-preview-button" type="button" data-action="preview-image"
          data-image-url="${escapeHtml(trip.manifest_image_url)}" data-image-title="Load manifest"
          data-image-alt="Load manifest for ${escapeHtml(title)}">
          <img src="${escapeHtml(trip.manifest_image_url)}" alt="Load manifest for ${escapeHtml(title)}" />
        </button>
      </section>`
    : `<section class="trip-manifest-preview"><h3>Load manifest</h3><p>No manifest image uploaded yet.</p></section>`;
  const editFields = RESOURCE_CONFIG.trips.fields
    .filter((field) => field.type !== "file")
    .map((field) => ["truck_id", "trailer_id", "driver_id"].includes(field.name)
      ? { ...field, required: false }
      : field);
  dialog.querySelector(".trip-details-content").innerHTML = `
    <dl class="trip-details-grid">${detailsMarkup || "<p>No trip details available.</p>"}</dl>
    ${tripTimeControlsMarkup}
    <div class="trip-detail-actions">
      <button class="button button-secondary" data-action="edit-trip" type="button">Edit trip details</button>
    </div>
    <form class="trip-edit-form" data-trip-id="${escapeHtml(trip.id)}" hidden>
      <div class="dialog-fields">${editFields.map((field) => fieldMarkup(field, "trip-edit-field")).join("")}</div>
      <section class="trip-route-summary" aria-live="polite" aria-label="Resolved route information"></section>
      <p class="dialog-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button class="button button-secondary" data-action="cancel-trip-edit" type="button">Cancel</button>
        <button class="button button-primary" type="submit">Save changes</button>
      </div>
    </form>
    ${tripFuelDetailsMarkup(trip, title)}
    ${imageMarkup}
    <form class="trip-manifest-upload" data-trip-id="${escapeHtml(trip.id)}">
      <label class="form-field">
        <span>${trip.manifest_image_url ? "Replace load manifest image" : "Upload load manifest image"}</span>
        <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required />
        <small class="field-hint">JPG, PNG, or WEBP image, up to 10 MB.</small>
      </label>
      <p class="dialog-error" role="alert" hidden></p>
      <button class="button button-secondary" type="submit">${trip.manifest_image_url ? "Replace image" : "Upload image"}</button>
    </form>
    <section class="trip-edit-history">
      <h3>Edit history</h3>
      <div class="trip-history-content" aria-live="polite"><p>Loading edit history…</p></div>
    </section>`;
  updateFuelInvoiceImageState(dialog.querySelector(".trip-details-content"));
  const editForm = dialog.querySelector(".trip-edit-form");
  editForm.dataset.originalOrigin = String(trip.origin || "");
  editForm.dataset.originalDestination = String(trip.destination || "");
  editForm.dataset.originalTruckId = String(trip.truck_id || trip.vehicle_id || "");
  editForm.dataset.originalTrailerId = String(trip.trailer_id || "");
  editForm.dataset.savedRouteNumber = String(trip.route_number ?? "");
  editForm.dataset.savedRoutePair = String(trip.route_pair || "");
  editForm.dataset.savedPalletCapacity = String(trip.pallet_capacity ?? "");
  editForm.dataset.savedTruckRate = trip.truck_route_rate == null ? "" : String(trip.truck_route_rate);
  const originControl = editForm.elements.namedItem("origin");
  if (trip.origin && ![...originControl.options].some((option) => option.value === trip.origin)) {
    originControl.insertAdjacentHTML(
      "beforeend",
      `<option value="${escapeHtml(trip.origin)}">${escapeHtml(trip.origin)} (saved, route not configured)</option>`,
    );
  }
  const destinationControl = editForm.elements.namedItem("destination");
  if (trip.destination && ![...destinationControl.options].some((option) => option.value === trip.destination)) {
    destinationControl.insertAdjacentHTML(
      "beforeend",
      `<option value="${escapeHtml(trip.destination)}">${escapeHtml(trip.destination)} (saved, route not configured)</option>`,
    );
  }
  for (const field of editFields) {
    const control = editForm.elements.namedItem(field.name);
    if (!control) continue;
    const value = field.name === "truck_id" ? trip.truck_id || trip.vehicle_id : trip[field.name];
    control.value = field.type === "time" && value ? String(value).slice(0, 5) : value ?? "";
  }
  refreshTripDestinationOptions(editForm);
  loadTripEditHistory(tripId, dialog.querySelector(".trip-history-content"));
  if (!dialog.open) dialog.showModal();
  return true;
}

async function updateTripRecord(form) {
  if (!form.reportValidity()) return;
  const tripId = form.dataset.tripId;
  const payload = Object.fromEntries(new FormData(form).entries());
  for (const field of RESOURCE_CONFIG.trips.fields) {
    if (field.type === "file") continue;
    if (["vehicle", "truck", "trailer", "driver"].includes(field.type) && payload[field.name] === "") {
      payload[field.name] = null;
    } else if (field.type === "number" || ["vehicle", "truck", "trailer", "driver"].includes(field.type)) {
      payload[field.name] = Number(payload[field.name]);
    } else if (payload[field.name] === "") {
      payload[field.name] = null;
    }
  }
  const submit = form.querySelector('button[type="submit"]');
  const errorMessage = form.querySelector(".dialog-error");
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    const result = await api(`/api/trips/${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    const record = result?.data || { ...state.data.trips.find((item) => String(item.id) === String(tripId)), ...payload, id: tripId };
    upsertResourceRecord("trips", record);
    showToast("Trip details updated.");
    render();
    openTripDetails(tripId);
  } catch (error) {
    errorMessage.textContent = error.message || "Could not update this trip.";
    errorMessage.hidden = false;
    submit.disabled = false;
  }
}

async function recordTripTime(form, endpoint) {
  if (!form || !form.reportValidity()) return;
  const tripId = form.dataset.tripId;
  const timeValue = form.elements.time_value?.value || "";
  const locationValue = form.elements.location?.value || "";
  const button = form.querySelector('button[type="submit"]');
  const errorMessage = form.querySelector(".dialog-error");
  button.disabled = true;
  errorMessage.hidden = true;
  try {
    const result = await api(`/api/trips/${encodeURIComponent(tripId)}${endpoint}`, {
      method: "POST",
      body: JSON.stringify({
        time_value: timeValue,
        location: locationValue,
      }),
    });
    const record = result?.data || { ...state.data.trips.find((item) => String(item.id) === String(tripId)), id: tripId };
    upsertResourceRecord("trips", record);
    showToast(endpoint.includes("time-out") ? "Departure recorded." : "Arrival recorded.");
    render();
    openTripDetails(tripId);
  } catch (error) {
    errorMessage.textContent = error.message || "Could not record this trip time.";
    errorMessage.hidden = false;
    button.disabled = false;
  }
}

async function uploadTripManifest(form) {
  if (!form.reportValidity()) return;
  const tripId = form.dataset.tripId;
  const image = form.elements.image.files[0];
  const button = form.querySelector('button[type="submit"]');
  const errorMessage = form.querySelector(".dialog-error");
  const body = new FormData();
  body.append("image", image);
  button.disabled = true;
  errorMessage.hidden = true;
  try {
    await api(`/api/trips/${encodeURIComponent(tripId)}/manifest`, {
      method: "POST",
      body,
    });
    const trip = state.data.trips.find((record) => String(record.id) === String(tripId));
    if (trip) trip.manifest_image_url = `/api/trips/${encodeURIComponent(tripId)}/manifest`;
    openTripDetails(tripId);
    showToast("Load manifest image uploaded.");
  } catch (error) {
    errorMessage.textContent = error.message || "Could not upload the manifest image.";
    errorMessage.hidden = false;
    button.disabled = false;
  }
}

async function submitTripWizard(form) {
  if (state.tripWizard.submitting) return;
  for (let step = 0; step < TRIP_WIZARD_STEPS.length - 1; step += 1) {
    if (!tripWizardStepValid(form, step)) {
      state.tripWizard.step = step;
      updateTripWizard(form);
      form.querySelector(`.trip-wizard-step[data-step="${step}"]`)?.scrollIntoView({ block: "start" });
      return;
    }
  }
  const saveButton = form.querySelector(".trip-wizard-submit");
  const saveError = form.querySelector(".trip-wizard-save-error");
  const dialog = form.closest(".trip-wizard-dialog");
  saveError.hidden = true;
  saveError.textContent = "";
  state.tripWizard.submitting = true;
  saveButton.disabled = true;
  saveButton.textContent = state.tripWizard.createdTripId ? "Retrying uploads…" : "Saving trip…";
  if (dialog) dialog.setAttribute("aria-busy", "true");
  try {
    let tripId = state.tripWizard.createdTripId;
    if (!tripId) {
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());
      const manifestImage = formData.get("manifest_image");
      const invoiceImage = formData.get("invoice_image");
      delete payload.manifest_image;
      delete payload.invoice_image;
      const loadType = String(payload.load_type || "").trim();
      delete payload.load_type;
      if (loadType) {
        const loadDetails = String(payload.load_details || "").trim();
        payload.load_details = loadDetails ? `${loadType} — ${loadDetails}` : loadType;
      }
      for (const name of ["driver_id", "truck_id", "trailer_id"]) {
        payload[name] = Number(payload[name]);
      }
      for (const name of ["fuel_allocation", "actual_fuel_expense"]) {
        payload[name] = payload[name] === "" ? null : Number(payload[name]);
      }
      for (const name of ["ism_no", "shipment_date", "origin", "destination", "load_details", "trip_fuel", "notes", "fuel_remarks"]) {
        if (payload[name] === "") payload[name] = null;
      }
      const result = await api("/api/trips", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!result?.data?.id) throw new Error("Trip was saved without a trip ID. Refresh the trip list before retrying.");
      tripId = result.data.id;
      state.tripWizard.createdTripId = tripId;
      upsertResourceRecord("trips", result.data);
      if (result.data.fuel_log) upsertResourceRecord("fuel", result.data.fuel_log);
      state.tripWizard.manifestUploaded = !manifestImage || manifestImage.size === 0;
      state.tripWizard.invoiceUploaded = !invoiceImage || invoiceImage.size === 0;
      lockTripWizardForm(form);
    }

    const uploads = [
      {
        field: "manifest_image",
        uploaded: "manifestUploaded",
        endpoint: `/api/trips/${encodeURIComponent(tripId)}/manifest`,
        imageField: "manifest_image_url",
      },
      {
        field: "invoice_image",
        uploaded: "invoiceUploaded",
        endpoint: `/api/trips/${encodeURIComponent(tripId)}/fuel-invoice`,
        imageField: "fuel_invoice_image_url",
      },
    ];
    for (const upload of uploads) {
      const image = form.elements.namedItem(upload.field).files?.[0];
      if (!image || image.size === 0 || state.tripWizard[upload.uploaded]) continue;
      const body = new FormData();
      body.append("image", image);
      await api(upload.endpoint, { method: "POST", body });
      state.tripWizard[upload.uploaded] = true;
      lockTripWizardForm(form);
      const trip = state.data.trips.find((record) => String(record.id) === String(tripId));
      if (trip) trip[upload.imageField] = upload.endpoint;
    }

    try {
      const refreshed = await api("/api/bootstrap");
      state.data = refreshed;
      state.csrfToken = refreshed.csrf_token || state.csrfToken;
    } catch (refreshError) {
      showToast(`Trip saved, but the trip list could not be refreshed: ${refreshError.message}`, "error");
    }
    const dialog = form.closest(".trip-wizard-dialog");
    if (dialog && typeof dialog.close === "function") dialog.close();
    render();
    if (window.location.pathname === "/dispatcher/add-trip") {
      window.location.href = "/#trips";
      return;
    }
    showToast("Trip saved successfully.");
  } catch (error) {
    saveError.textContent = state.tripWizard.createdTripId
      ? `Trip #${state.tripWizard.createdTripId} was saved, but an upload did not finish. Your entries are retained; confirm again to retry the remaining upload. ${error.message}`
      : error.message || "Could not save this trip.";
    saveError.hidden = false;
  } finally {
    state.tripWizard.submitting = false;
    const dialog = form.closest(".trip-wizard-dialog");
    if (dialog) dialog.removeAttribute("aria-busy");
    if (saveButton.isConnected) {
      saveButton.disabled = false;
      saveButton.textContent = "Confirm and Save Trip";
    }
  }
}

async function submitForm(form) {
  const page = form.dataset.form;
  const config = RESOURCE_CONFIG[page];
  const formData = new FormData(form);
  const manifestImage = formData.get("manifest_image");
  const invoiceImage = formData.get("invoice_image");
  const payload = Object.fromEntries(formData.entries());
  delete payload.manifest_image;
  delete payload.invoice_image;
  for (const field of config.fields) {
    if (field.type === "number" && payload[field.name] !== "") {
      payload[field.name] = Number(payload[field.name]);
    } else if (["vehicle", "truck", "trailer", "driver"].includes(field.type)) {
      payload[field.name] = Number(payload[field.name]);
    } else if (payload[field.name] === "") {
      payload[field.name] = null;
    }
  }
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const result = await api(`/api/${config.api}`, { method: "POST", body: JSON.stringify(payload) });
    const image = page === "trips" ? manifestImage : page === "fuel" ? invoiceImage : null;
    if (result?.data) {
      upsertResourceRecord(page, result.data);
    }
    if (image instanceof File && image.size > 0) {
      const uploadBody = new FormData();
      uploadBody.append("image", image);
      const imageEndpoint = page === "trips"
        ? `/api/trips/${encodeURIComponent(result.data.id)}/manifest`
        : `/api/fuel/${encodeURIComponent(result.data.id)}/invoice`;
      try {
        await api(imageEndpoint, { method: "POST", body: uploadBody });
        const imageField = page === "trips" ? "manifest_image_url" : "invoice_image_url";
        upsertResourceRecord(page, { ...result.data, [imageField]: imageEndpoint });
      } catch (error) {
        showToast(`${capitalize(config.singular)} saved, but its image was not uploaded: ${error.message}`, "error");
        state.search = "";
        render();
        return;
      }
      const revenueRoutes = event.target.closest('form[data-revenue-form="routes"]');
      if (revenueRoutes && event.target.name !== "route_search") {
        state.revenue.route_sort_by = revenueRoutes.elements.namedItem("route_sort_by").value;
        state.revenue.route_sort_dir = revenueRoutes.elements.namedItem("route_sort_dir").value;
        render();
        return;
      }
    }
    showToast(`${capitalize(config.singular)} saved successfully.`);
    state.search = "";
    const dialog = form.closest("dialog");
    if (dialog?.open) dialog.close();
    render();
  } catch (error) {
    const errorMessage = form.querySelector(".dialog-error");
    if (errorMessage) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    } else {
      showToast(error.message, "error");
    }
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

async function deleteRecord(button) {
  const config = Object.values(RESOURCE_CONFIG).find((item) => item.api === button.dataset.resource);
  const confirmation = config?.api === "trips"
    ? "Delete this trip? This cannot be undone. Trips referenced by payroll or completed dispatch history cannot be deleted."
    : `Delete this ${config?.singular}? Related history may also be removed.`;
  if (!config || !window.confirm(confirmation)) return;
  button.disabled = true;
  try {
    await api(`/api/${config.api}/${encodeURIComponent(button.dataset.id)}`, { method: "DELETE" });
    removeResourceRecord(config.api, button.dataset.id);
    showToast(`${capitalize(config.singular)} deleted.`);
    render();
  } catch (error) {
    showToast(error.message, "error");
    button.disabled = false;
  }
}

async function deleteSelectedTrips(button) {
  const selectedIds = [...state.selectedTripIds];
  if (!selectedIds.length || state.bulkDeletingTrips) return;
  const count = selectedIds.length;
  if (!window.confirm(
    `Delete ${count} selected ${count === 1 ? "trip" : "trips"}? This cannot be undone. Trips referenced by payroll or completed dispatch history cannot be deleted.`,
  )) return;

  state.bulkDeletingTrips = true;
  button.disabled = true;
  const failures = [];
  let deletedCount = 0;
  for (const tripId of selectedIds) {
    try {
      await api(`/api/trips/${encodeURIComponent(tripId)}`, { method: "DELETE" });
      removeResourceRecord("trips", tripId);
      state.selectedTripIds.delete(tripId);
      deletedCount += 1;
    } catch (error) {
      failures.push({ tripId, message: error.message });
    }
  }
  state.bulkDeletingTrips = false;
  render();
  if (failures.length) {
    const failureDetails = failures
      .map(({ tripId, message }) => `#${tripId}: ${message}`)
      .join("; ");
    showToast(
      `Deleted ${deletedCount} of ${count} trips. Could not delete ${failureDetails}`,
      "error",
    );
  } else {
    showToast(`${deletedCount} ${deletedCount === 1 ? "trip" : "trips"} deleted.`);
  }
}

async function submitPayrollForm(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    if (form.id === "payroll-period-form") {
      if (values.start_date > values.end_date) {
        throw new Error("Period start must be on or before period end.");
      }
      state.payrollPeriod = { start_date: values.start_date, end_date: values.end_date };
      const generated = await api("/api/payroll/generated", {
        method: "POST",
        body: JSON.stringify({
          ...state.payrollPeriod,
          filters: state.payrollFilters,
        }),
      });
      state.payroll = generated.report;
      state.payrollKey = `${values.start_date}:${values.end_date}`;
      state.payrollRequestedKey = state.payrollKey;
      state.generatedPayroll.page = 1;
      state.generatedPayroll.loaded = false;
      state.generatedPayroll.error = "";
      render();
      showToast("Payroll report generated and saved to Generated Payroll.");
      return;
    }
    if (form.id === "cash-advance-form") {
      values.driver_id = Number(values.driver_id);
      values.amount = Number(values.amount);
      state.payrollPeriod.start_date = values.start_date;
      state.payrollPeriod.end_date = values.end_date;
      await api("/api/payroll/cash-advances", { method: "POST", body: JSON.stringify(values) });
      state.cashAdvances.loaded = false;
      state.cashAdvances.records = [];
      state.cashAdvances.error = "";
      showToast("Cash advance recorded.");
    } else if (form.id === "overdraft-form") {
      values.driver_id = Number(values.driver_id);
      values.amount = Number(values.amount);
      await api("/api/payroll/overdrafts", { method: "POST", body: JSON.stringify(values) });
      showToast("Overdraft transaction recorded.");
    }
    await reloadPayroll();
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

async function reloadPayroll() {
  const { start_date: startDate, end_date: endDate } = state.payrollPeriod;
  state.payroll = await api(
    `/api/payroll?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
  );
  state.payrollKey = `${startDate}:${endDate}`;
  state.payrollRequestedKey = state.payrollKey;
  if (state.page === "payroll") render();
}

async function submitRevenueManagementForm(form) {
  if (!form.reportValidity()) return;
  const action = form.dataset.revenueForm;
  const tripId = form.dataset.tripId;
  const values = Object.fromEntries(new FormData(form).entries());
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    if (action === "status") {
      const result = await api(`/api/revenue/trips/${encodeURIComponent(tripId)}/status`, {
        method: "POST",
        body: JSON.stringify(values),
      });
      const saved = state.data.trips.find((trip) => String(trip.id) === String(tripId));
      if (saved && result.trip) Object.assign(saved, result.trip);
      showToast("Trip revenue status saved and audit-logged.");
    } else if (action === "adjustment") {
      form.dataset.idempotencyKey ||= crypto.randomUUID();
      await api(`/api/revenue/trips/${encodeURIComponent(tripId)}/adjustments`, {
        method: "POST",
        body: JSON.stringify({
          amount: values.amount,
          reason: values.reason,
          idempotency_key: form.dataset.idempotencyKey,
        }),
      });
      form.dataset.idempotencyKey = "";
      form.reset();
      showToast("Audited revenue adjustment recorded.");
    } else {
      throw new Error("Unknown revenue management action.");
    }
    state.revenue.reportKey = "";
    state.revenue.report = null;
    state.revenue.page = 1;
    await loadRevenueReport();
  } catch (error) {
    showToast(error.message || "Could not save the revenue change.", "error");
    if (submit.isConnected) submit.disabled = false;
  }
}

async function payrollWorkflowAction(action) {
  const { start_date: startDate, end_date: endDate } = state.payrollPeriod;
  const button = view.querySelector(`[data-action="${action}"]`);
  if (button) button.disabled = true;
  try {
    if (action === "payroll-reopen") {
      const periodId = state.payroll?.period?.id;
      if (!periodId) {
        throw new Error("The finalized payroll period could not be identified.");
      }
      if (!window.confirm(
        "Reopen this finalized payroll period for regeneration? " +
        "This removes its saved payroll snapshot and generated overdraft settlements. " +
        "Cash advances and other overdraft entries are kept.",
      )) {
        if (button?.isConnected) button.disabled = false;
        return;
      }
      await api("/api/payroll/reopen", {
        method: "POST",
        body: JSON.stringify({ period_id: periodId }),
      });
      invalidatePayrollReport();
      await reloadPayroll();
      showToast("Payroll reopened. Review the refreshed trips, then review and finalize payroll again.");
      return;
    } else if (action === "payroll-review") {
      state.payroll = await api("/api/payroll/review", {
        method: "POST",
        body: JSON.stringify({ start_date: startDate, end_date: endDate }),
      });
      showToast("Payroll reviewed. Verify the details before finalizing.");
    } else if (action === "payroll-finalize") {
      const settleOverdraft = Boolean(view.querySelector("#settle-overdraft")?.checked);
      if (!window.confirm("Finalize and lock this payroll period?")) {
        if (button?.isConnected) button.disabled = false;
        return;
      }
      state.payroll = await api("/api/payroll/finalize", {
        method: "POST",
        body: JSON.stringify({
          start_date: startDate,
          end_date: endDate,
          settle_overdraft: settleOverdraft,
        }),
      });
      showToast("Payroll finalized and locked.");
    }
    state.payrollKey = `${startDate}:${endDate}`;
    state.payrollRequestedKey = state.payrollKey;
    render();
  } catch (error) {
    showToast(error.message, "error");
    if (button?.isConnected) button.disabled = false;
  }
}

async function readPayrollPdf(response) {
  const blob = await response.blob();
  const contentType = response.headers.get("content-type")
    ?.split(";", 1)[0].trim().toLowerCase();
  const signature = await blob.slice(0, 5).text();
  if (contentType !== "application/pdf" || signature !== "%PDF-") {
    throw new Error(
      "The server returned a non-PDF payroll export. Restart the Flask app or redeploy the latest code, then try again.",
    );
  }
  return blob;
}

async function exportPayrollReport() {
  const button = view.querySelector('[data-action="payroll-export"]');
  if (button) button.disabled = true;
  try {
    const params = new URLSearchParams({
      start_date: state.payrollPeriod.start_date,
      end_date: state.payrollPeriod.end_date,
    });
    for (const [key, value] of Object.entries(state.payrollFilters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    const response = await fetch(`/api/payroll/export?${params}`, { cache: "no-store" });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
      }
      if (response.status === 404) {
        throw new Error(
          "The payroll PDF export endpoint is unavailable. Restart the Flask server or redeploy the latest app, then refresh this page.",
        );
      }
      throw new Error(payload.error || `Payroll export failed (${response.status}).`);
    }
    const blob = await readPayrollPdf(response);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `payroll-${state.payrollPeriod.start_date}-to-${state.payrollPeriod.end_date}.pdf`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showToast(error.message || "Could not export the payroll report.", "error");
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

async function downloadGeneratedPayrollPdf(button) {
  const reportId = button.dataset.id;
  button.disabled = true;
  try {
    const response = await fetch(
      `/api/payroll/generated/${encodeURIComponent(reportId)}/pdf`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
      }
      throw new Error(payload.error || `Payroll PDF download failed (${response.status}).`);
    }
    const report = state.generatedPayroll.reports.find(
      (item) => String(item.id) === String(reportId),
    );
    const blob = await readPayrollPdf(response);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `payroll-${report?.start_date || "report"}-to-${report?.end_date || reportId}.pdf`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showToast(error.message || "Could not download the saved payroll PDF.", "error");
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function exportTripHistory() {
  const button = view.querySelector('[data-action="trip-export"]');
  button.disabled = true;
  try {
    const params = new URLSearchParams();
    if (state.tripsGroupBy) params.set("group_by", state.tripsGroupBy);
    if (state.search.trim()) params.set("search", state.search.trim());
    const query = params.toString();
    const response = await fetch(`/api/export/trips${query ? `?${query}` : ""}`, { cache: "no-store" });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
      }
      throw new Error(payload.error || `Trip export failed (${response.status}).`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `trip_history${state.tripsGroupBy ? `-by-${state.tripsGroupBy.replace("_name", "")}` : ""}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    showToast(error.message || "Could not export trip history.", "error");
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function exportFuelLogs() {
  const button = view.querySelector('[data-action="fuel-export"]');
  if (button) button.disabled = true;
  try {
    const params = new URLSearchParams();
    if (state.search.trim()) params.set("search", state.search.trim());
    const query = params.toString();
    const response = await fetch(`/api/export/fuel${query ? `?${query}` : ""}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401) {
        returnToSignIn(payload.error?.toLowerCase().includes("inactivity"));
      }
      throw new Error(payload.error || `Fuel log export failed (${response.status}).`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "fuel_logs.xlsx";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showToast(error.message || "Could not export fuel logs.", "error");
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

view.addEventListener("submit", (event) => {
  const cashAdvanceFilters = event.target.closest(
    "#cash-advance-record-filter-form",
  );
  if (cashAdvanceFilters) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(cashAdvanceFilters).entries());
    state.cashAdvances.filters = {
      driver_id: String(values.driver_id || ""),
      date_from: String(values.date_from || ""),
      date_to: String(values.date_to || ""),
      search: String(values.search || "").trim(),
    };
    if (
      state.cashAdvances.filters.date_from
      && state.cashAdvances.filters.date_to
      && state.cashAdvances.filters.date_from > state.cashAdvances.filters.date_to
    ) {
      showToast("Date from must be on or before date to.", "error");
      return;
    }
    render();
    return;
  }
  const settingsForm = event.target.closest(
    ".settings-payroll-rates-form, .settings-route-rate-form, .settings-route-form",
  );
  if (settingsForm) {
    event.preventDefault();
    submitSettingsForm(settingsForm);
    return;
  }
  const departureDocumentForm = event.target.closest(
    ".dispatch-departure-document-form",
  );
  if (departureDocumentForm) {
    event.preventDefault();
    if (departureDocumentForm.reportValidity()) {
      submitDispatchDepartureDocument(departureDocumentForm);
    }
    return;
  }
  const completedTripForm = event.target.closest(".completed-trip-form");
  if (completedTripForm) {
    event.preventDefault();
    submitCompletedTripForm(completedTripForm);
    return;
  }
  const completedTripFilter = event.target.closest(".completed-trip-filter-form");
  if (completedTripFilter) {
    event.preventDefault();
    const formData = new FormData(completedTripFilter);
    for (const key of [
      "origin", "destination", "date_from", "date_to", "sort_by", "sort_dir",
    ]) {
      state.completedTrips[key] = String(formData.get(key) || "").trim();
    }
    state.completedTrips.requestedKey = "";
    loadCompletedTrips(true);
    return;
  }
  const dispatchDeparture = event.target.closest(".dispatch-departure-form");
  if (dispatchDeparture) {
    event.preventDefault();
    if (dispatchDeparture.dataset.movementId) {
      submitDispatchDeparture(dispatchDeparture);
      return;
    }
    for (let step = 0; step < 6; step += 1) {
      if (validateDispatchWizardStep(dispatchDeparture, step)) continue;
      setDispatchWizardStep(dispatchDeparture, step, { focus: true });
      return;
    }
    setDispatchWizardStep(dispatchDeparture, 6);
    submitDispatchDeparture(dispatchDeparture);
    return;
  }
  const dispatchVerify = event.target.closest(".dispatch-verify-form");
  if (dispatchVerify) {
    event.preventDefault();
    if (dispatchVerify.reportValidity()) submitDispatchVerification(dispatchVerify);
    return;
  }
  const dispatchArrival = event.target.closest(".dispatch-arrival-form");
  if (dispatchArrival) {
    event.preventDefault();
    if (dispatchArrival.reportValidity()) submitDispatchArrival(dispatchArrival);
    return;
  }
  const dispatchAssignment = event.target.closest(".dispatch-assignment-form");
  if (dispatchAssignment) {
    event.preventDefault();
    if (dispatchAssignment.reportValidity()) submitDispatchAssignment(dispatchAssignment);
    return;
  }
  const dispatchLocation = event.target.closest(".dispatch-location-form");
  if (dispatchLocation) {
    event.preventDefault();
    if (dispatchLocation.reportValidity()) submitDispatchLocation(dispatchLocation);
    return;
  }
  const dispatchCorrection = event.target.closest(".dispatch-correction-form");
  if (dispatchCorrection) {
    event.preventDefault();
    if (dispatchCorrection.reportValidity()) submitDispatchCorrection(dispatchCorrection);
    return;
  }
  const tireForm = event.target.closest(".tire-record-form");
  if (tireForm) {
    event.preventDefault();
    if (tireForm.reportValidity()) submitTireForm(tireForm);
    return;
  }
  const revenueForm = event.target.closest("form[data-revenue-form]");
  if (revenueForm && ["status", "adjustment"].includes(revenueForm.dataset.revenueForm)) {
    event.preventDefault();
    submitRevenueManagementForm(revenueForm);
    return;
  }
  const tripWizard = event.target.closest(".trip-wizard-form");
  if (tripWizard) {
    event.preventDefault();
    if (state.tripWizard.step === TRIP_WIZARD_STEPS.length - 1) submitTripWizard(tripWizard);
    else tripWizardAdvance(tripWizard);
    return;
  }
  const fleetEditForm = event.target.closest(".fleet-edit-form");
  if (fleetEditForm) {
    event.preventDefault();
    updateFleetAsset(fleetEditForm);
    return;
  }
  const tripEditForm = event.target.closest(".trip-edit-form");
  if (tripEditForm) {
    event.preventDefault();
    updateTripRecord(tripEditForm);
    return;
  }
  const manifestForm = event.target.closest(".trip-manifest-upload");
  if (manifestForm) {
    event.preventDefault();
    uploadTripManifest(manifestForm);
    return;
  }
  const payrollForm = event.target.closest("#payroll-period-form, #cash-advance-form, #overdraft-form");
  if (payrollForm) {
    event.preventDefault();
    if (payrollForm.reportValidity()) submitPayrollForm(payrollForm);
    return;
  }
  const form = event.target.closest(".record-form");
  if (!form) return;
  event.preventDefault();
  if (form.reportValidity()) submitForm(form);
});

view.addEventListener("input", (event) => {
  const completedTripForm = event.target.closest(".completed-trip-form");
  if (completedTripForm && event.target.name === "completed_trip_load_catalog_search") {
    const position = event.target.selectionStart;
    state.completedTrips.loadCatalogSearch = event.target.value;
    refreshCompletedTripCatalog(completedTripForm);
    const searchInput = completedTripForm.querySelector(
      '[name="completed_trip_load_catalog_search"]',
    );
    searchInput?.focus();
    searchInput?.setSelectionRange(position, position);
    return;
  }
  const dispatchForm = event.target.closest(".dispatch-departure-form");
  if (dispatchForm) {
    const stateFields = {
      ism_no: "departureIsm",
      trip_date: "departureDate",
      departure_at: "departureAt",
      fuel_allocation: "departureFuelAllocation",
      actual_fuel_expense: "departureFuelExpense",
      fuel_remarks: "departureFuelRemarks",
      pallet_quantity: "departurePalletQuantity",
    };
    const stateField = stateFields[event.target.name];
    if (stateField) state.dispatch[stateField] = event.target.value;
    if (event.target.name === "destination_location_id") {
      updateDispatchFuelAllocationDefault(dispatchForm);
    }
    if (event.target.name === "pallet_quantity") validateDispatchPalletQuantity(dispatchForm);
    if (event.target.name === "load_catalog_search") {
      const position = event.target.selectionStart;
      state.dispatch.loadCatalogSearch = event.target.value;
      const catalog = dispatchForm.querySelector(".dispatch-product-catalog");
      if (catalog) {
        catalog.innerHTML = dispatchProductCatalogMarkup();
        const searchInput = catalog.querySelector('[name="load_catalog_search"]');
        searchInput?.focus();
        searchInput?.setSelectionRange(position, position);
      }
      return;
    }
    if (state.dispatch.departureWizardStep === 6) {
      dispatchForm.querySelector(".dispatch-wizard-review").innerHTML =
        dispatchWizardReviewMarkup(dispatchForm);
    }
  }
  const wizardForm = event.target.closest(".trip-wizard-form");
  if (wizardForm) {
    state.tripWizard.dirty = true;
    if (state.tripWizard.step === 4) {
      wizardForm.querySelector(".trip-wizard-review").innerHTML =
        tripWizardReviewMarkup(wizardForm);
    }
    return;
  }
  if (event.target.id === "payroll-ism-filter") {
    const position = event.target.selectionStart;
    state.payrollFilters.ism_no = event.target.value;
    render();
    const nextInput = document.querySelector("#payroll-ism-filter");
    nextInput?.focus();
    nextInput?.setSelectionRange(position, position);
    return;
  }
  if (event.target.matches('form[data-revenue-form="ledger"] input[name="search"]')) {
    state.revenue.search = event.target.value.trim();
    state.revenue.page = 1;
    window.clearTimeout(revenueSearchTimer);
    revenueSearchTimer = window.setTimeout(() => {
      state.revenue.reportKey = "";
      loadRevenueReport();
    }, 220);
    return;
  }
  if (event.target.matches('form[data-revenue-form="routes"] input[name="route_search"]')) {
    const position = event.target.selectionStart;
    state.revenue.route_search = event.target.value;
    render();
    const nextInput = view.querySelector('form[data-revenue-form="routes"] input[name="route_search"]');
    nextInput?.focus();
    nextInput?.setSelectionRange(position, position);
    return;
  }
  if (event.target.id === "tire-search") {
    state.tires.search = event.target.value;
    state.tires.page = 1;
    window.clearTimeout(searchRenderTimer);
    searchRenderTimer = window.setTimeout(() => {
      state.tires.requestedKey = "";
      render();
    }, 220);
    return;
  }
  if (event.target.id === "dispatch-search") {
    const position = event.target.selectionStart;
    const restoreFocus = document.activeElement === event.target;
    state.dispatch.search = event.target.value.trim();
    state.dispatch.page = 1;
    window.clearTimeout(searchRenderTimer);
    searchRenderTimer = window.setTimeout(() => {
      state.dispatch.loaded = false;
      loadDispatchWorkflow({ force: true }).then(() => {
        if (!restoreFocus) return;
        const nextInput = document.querySelector("#dispatch-search");
        nextInput?.focus();
        nextInput?.setSelectionRange(position, position);
      });
    }, 140);
    return;
  }
  if (event.target.id === "trip-record-search") {
    const position = event.target.selectionStart;
    const restoreFocus = document.activeElement === event.target;
    state.tripRecords.search = event.target.value;
    state.tripRecords.page = 1;
    window.clearTimeout(searchRenderTimer);
    searchRenderTimer = window.setTimeout(() => {
      state.tripRecords.requestedKey = "";
      render();
      if (!restoreFocus) return;
      const nextInput = document.querySelector("#trip-record-search");
      nextInput?.focus();
      nextInput?.setSelectionRange(position, position);
    }, 180);
    return;
  }
  const reportSearch = event.target.closest('[data-trip-report-filter="search"]');
  if (reportSearch) {
    const report = state.tripReport;
    report.search = reportSearch.value;
    markTripReportDirty();
    return;
  }
  if (event.target.id !== "record-search") return;
  const position = event.target.selectionStart;
  const restoreFocus = document.activeElement === event.target;
  state.search = event.target.value;
  window.clearTimeout(searchRenderTimer);
  searchRenderTimer = window.setTimeout(() => {
    render();
    if (!restoreFocus) return;
    const nextInput = document.querySelector("#record-search");
    nextInput?.focus();
    nextInput?.setSelectionRange(position, position);
  }, 140);
});

view.addEventListener("click", async (event) => {
  const openedReportDropdown = event.target.closest(".trip-report-dropdown[open]");
  if (openedReportDropdown?.querySelector("summary") === event.target.closest("summary")) {
    view.querySelectorAll(".trip-report-dropdown[open]").forEach((dropdown) => {
      if (dropdown !== openedReportDropdown) dropdown.open = false;
    });
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "settings-section") {
    if (state.data?.user?.role !== "administrator") return;
    state.settings.section = button.dataset.section;
    state.search = "";
    if (state.settings.section === "fleet") state.vehicleSection = "trucks";
    render();
    return;
  }
  if (button.dataset.action === "settings-retry") {
    state.settings.error = "";
    loadSettings(true);
    return;
  }
  if (button.dataset.action === "cash-advance-records-reset") {
    state.cashAdvances.filters = {
      driver_id: "",
      date_from: "",
      date_to: "",
      search: "",
    };
    render();
    return;
  }
  if (button.dataset.action === "cash-advance-records-retry") {
    loadCashAdvanceRecords(true);
    return;
  }
  if (button.dataset.action === "cash-advance-delete") {
    const advanceId = button.dataset.id;
    if (!window.confirm("Delete this cash advance? This cannot be undone.")) return;
    button.disabled = true;
    try {
      await api(`/api/payroll/cash-advances/${encodeURIComponent(advanceId)}`, { method: "DELETE" });
      state.cashAdvances.records = state.cashAdvances.records.filter(
        (record) => String(record.id) !== String(advanceId),
      );
      showToast("Cash advance deleted.");
      render();
    } catch (error) {
      showToast(error.message, "error");
      button.disabled = false;
    }
    return;
  }
  if (button.dataset.action === "completed-trip-add") {
    state.completedTrips.editingId = null;
    state.completedTrips.loadType = "";
    state.completedTrips.loadItems = [];
    state.completedTrips.loadCatalogSearch = "";
    state.completedTrips.loadCatalogSection = "";
    state.completedTrips.formError = "";
    state.completedTrips.formOpen = true;
    render();
    view.querySelector(".completed-trip-form input[name='ism_no']")?.focus();
    return;
  }
  if (button.dataset.action === "completed-trip-cancel") {
    state.completedTrips.editingId = null;
    state.completedTrips.loadType = "";
    state.completedTrips.loadItems = [];
    state.completedTrips.formError = "";
    state.completedTrips.formOpen = false;
    render();
    return;
  }
  if (button.dataset.action === "completed-trip-view") {
    openCompletedTripDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "completed-trip-close-details") {
    button.closest("dialog")?.close();
    return;
  }
  if (button.dataset.action === "completed-trip-edit") {
    if (state.data?.user?.role !== "administrator") {
      showToast("Only administrators can edit completed trips.", "error");
      return;
    }
    state.completedTrips.editingId = button.dataset.id;
    const trip = state.completedTrips.records.find(
      (record) => String(record.id) === String(button.dataset.id),
    );
    const savedLoad = parseCompletedTripLoad(trip?.load);
    state.completedTrips.loadType = savedLoad.load_type || "";
    state.completedTrips.loadItems = savedLoad.items;
    state.completedTrips.loadCatalogSearch = "";
    state.completedTrips.loadCatalogSection = "";
    state.completedTrips.formError = "";
    state.completedTrips.formOpen = true;
    render();
    view.querySelector(".completed-trip-form input[name='ism_no']")?.focus();
    return;
  }
  if (button.dataset.action === "completed-trip-delete") {
    if (!window.confirm("Delete this completed trip? This cannot be undone.")) return;
    button.disabled = true;
    try {
      const response = await api(
        `/api/completed-trips/${encodeURIComponent(button.dataset.id)}`,
        { method: "DELETE" },
      );
      state.completedTrips.records = state.completedTrips.records.filter(
        (trip) => String(trip.id) !== String(button.dataset.id),
      );
      render();
      showToast(response.warning || "Completed trip deleted.", response.warning ? "error" : "success");
    } catch (error) {
      showToast(error.message || "Could not delete the completed trip.", "error");
      button.disabled = false;
    }
    return;
  }
  if (button.dataset.action === "completed-trip-retry") {
    state.completedTrips.requestedKey = "";
    loadCompletedTrips(true);
    return;
  }
  if (button.dataset.action === "completed-trip-move-all") {
    await moveAllCompletedTripsToPublicTrips(button);
    return;
  }
  if (button.dataset.action === "completed-trip-load-section") {
    state.completedTrips.loadCatalogSection = button.dataset.section || "";
    refreshCompletedTripCatalog(button.closest(".completed-trip-form"));
    return;
  }
  if (button.dataset.action === "completed-trip-select-load-product"
      || button.dataset.action === "completed-trip-adjust-load-product"
      || button.dataset.action === "completed-trip-remove-load-product") {
    const form = button.closest(".completed-trip-form");
    const completed = state.completedTrips;
    const productId = Number(button.dataset.productId);
    const existingIndex = completed.loadItems.findIndex(
      (item) => Number(item.product_id) === productId,
    );
    if (button.dataset.action === "completed-trip-remove-load-product") {
      if (existingIndex >= 0) completed.loadItems.splice(existingIndex, 1);
    } else if (button.dataset.action === "completed-trip-adjust-load-product") {
      if (existingIndex >= 0) {
        const nextQuantity = completed.loadItems[existingIndex].pallet_quantity
          + Number(button.dataset.delta || 0);
        if (nextQuantity > 0) {
          completed.loadItems[existingIndex].pallet_quantity = nextQuantity;
        }
      }
    } else if (existingIndex < 0) {
      completed.loadItems.push({ product_id: productId, pallet_quantity: 1 });
    } else {
      completed.loadItems.splice(existingIndex, 1);
    }
    refreshCompletedTripCatalog(form);
    return;
  }
  if (button.dataset.action === "dispatch-load-catalog-retry") {
    state.dispatch.loadCatalogLoaded = false;
    state.dispatch.loadCatalogError = "";
    loadDispatchLoadCatalog({ force: true });
    const dispatchForm = button.closest(".dispatch-departure-form");
    if (dispatchForm) refreshDispatchCatalogStage(dispatchForm);
    const completedForm = button.closest(".completed-trip-form");
    if (completedForm) refreshCompletedTripCatalog(completedForm);
    return;
  }
  if (button.dataset.action === "trip-record-page") {
    state.tripRecords.page = Number(button.dataset.page) || 1;
    state.tripRecords.requestedKey = "";
    render();
    return;
  }
  if (button.dataset.action === "trip-report-apply") {
    state.tripReport.page = 1;
    state.tripReport.requestKey = "";
    loadTripReportPreview({ force: true });
    return;
  }
  if (button.dataset.action === "trip-report-clear") {
    const report = state.tripReport;
    report.report_type = "all";
    report.date_from = "";
    report.date_to = "";
    report.driver_ids = [];
    report.truck_ids = [];
    report.trailer_ids = [];
    report.origins = [];
    report.destinations = [];
    report.routes = [];
    report.statuses = [];
    report.search = "";
    report.page = 1;
    report.requestKey = "";
    report.filtersDirty = true;
    report.total = 0;
    report.records = [];
    report.summary = null;
    releaseTripReportPdf();
    loadTripReportPreview({ force: true });
    return;
  }
  if (button.dataset.action === "trip-report-page") {
    state.tripReport.page = Number(button.dataset.page) || 1;
    state.tripReport.requestKey = "";
    loadTripReportPreview({ force: true });
    return;
  }
  if (button.dataset.action === "trip-report-generate-pdf") {
    await downloadTripReport("pdf");
    return;
  }
  if (button.dataset.action === "trip-report-excel") {
    await downloadTripReport("excel");
    return;
  }
  if (button.dataset.action === "trip-report-print") {
    const report = state.tripReport;
    const printWindow = report.generatedPdfUrl ? window.open(report.generatedPdfUrl, "_blank") : null;
    if (!printWindow) {
      showToast("Allow pop-ups to open the generated PDF for printing.", "error");
    } else {
      window.setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 700);
    }
    return;
  }
  if (button.dataset.action === "trip-report-options-retry") {
    state.tripReport.options = null;
    state.tripReport.optionsAttempted = false;
    loadTripReportOptions({ force: true });
    return;
  }
  if (button.dataset.action === "trip-record-sort") {
    const sort = button.dataset.sort;
    if (!["recorded_at", "trip_id", "origin", "destination", "driver", "status", "rate"].includes(sort)) return;
    if (state.tripRecords.sort === sort) {
      state.tripRecords.sort_dir = state.tripRecords.sort_dir === "asc" ? "desc" : "asc";
    } else {
      state.tripRecords.sort = sort;
      state.tripRecords.sort_dir = sort === "recorded_at" ? "desc" : "asc";
    }
    state.tripRecords.page = 1;
    state.tripRecords.requestedKey = "";
    render();
    return;
  }
  if (button.dataset.action === "trip-record-retry") {
    state.tripRecords.requestedKey = "";
    loadTripRecords({ force: true });
    return;
  }
  if (button.dataset.action === "trip-duplicates-scan") {
    scanTripDuplicates();
    return;
  }
  if (button.dataset.action === "trip-duplicate-delete") {
    const scan = state.tripRecords.duplicateScan;
    const group = scan.groups.find((item) => item.key === button.dataset.groupKey);
    const trip = group?.trips.find((item) => String(item.id) === button.dataset.tripId);
    const keeperId = scan.keepers[button.dataset.groupKey];
    if (!group || !trip || !keeperId || String(keeperId) === String(trip.id)) return;
    if (!window.confirm(
      `Delete trip #${trip.id} with ISM ${group.ism_no}? The selected trip #${keeperId} will be kept.`,
    )) return;
    button.disabled = true;
    try {
      await api(`/api/trips/${encodeURIComponent(trip.id)}`, { method: "DELETE" });
      showToast(`Trip #${trip.id} deleted; trip #${keeperId} was kept.`, "success");
      state.tripRecords.requestedKey = "";
      loadTripRecords({ force: true });
      scanTripDuplicates();
    } catch (error) {
      showToast(error.message || `Could not delete trip #${trip.id}.`, "error");
      button.disabled = false;
    }
    return;
  }
  if (button.dataset.action === "close-trip-record-detail") {
    button.closest("dialog")?.close();
    return;
  }
  if (button.dataset.action === "trip-record-detail") {
    openTripRecordDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "dispatcher-open-queue") {
    state.dispatch.tab = button.dataset.tab === "departures" ? "departures" : "arrivals";
    state.dispatch.page = 1;
    state.dispatch.loaded = false;
    if (location.hash === "#trips" && state.page === "trips") {
      loadDispatchWorkflow({ force: true });
    } else {
      location.hash = "trips";
    }
    return;
  }
  if (button.dataset.action === "dispatcher-dashboard-retry") {
    loadDispatcherDashboard({ force: true });
    return;
  }
  if (button.dataset.action === "dispatch-tab") {
    state.dispatch.tab = button.dataset.tab;
    state.dispatch.page = 1;
    state.dispatch.loaded = false;
    loadDispatchWorkflow({ force: true });
    return;
  }
  if (button.dataset.action === "dispatch-wizard-continue"
      || button.dataset.action === "dispatch-wizard-back") {
    const form = button.closest(".dispatch-departure-form");
    if (!form) return;
    const currentStep = state.dispatch.departureWizardStep;
    if (button.dataset.action === "dispatch-wizard-back") {
      setDispatchWizardStep(form, currentStep - 1, { focus: true });
      return;
    }
    if (validateDispatchWizardStep(form, currentStep)) {
      setDispatchWizardStep(form, currentStep + 1, { focus: true });
    }
    return;
  }
  if (button.dataset.action === "dispatch-select-load-product"
      || button.dataset.action === "dispatch-adjust-load-product") {
    const form = button.closest(".dispatch-departure-form");
    if (!form) return;
    const productId = Number(button.dataset.productId);
    const existing = state.dispatch.departureLoadItems.find(
      (item) => Number(item.product_id) === productId,
    );
    if (button.dataset.action === "dispatch-select-load-product") {
      if (existing) {
        state.dispatch.departureLoadItems = state.dispatch.departureLoadItems.filter(
          (item) => Number(item.product_id) !== productId,
        );
      } else if (state.dispatch.loadCatalog.some((item) => Number(item.id) === productId)) {
        state.dispatch.departureLoadItems.push({ product_id: productId, pallet_quantity: 1 });
      }
    } else if (existing) {
      const nextQuantity = existing.pallet_quantity + Number(button.dataset.delta || 0);
      if (nextQuantity < 1) {
        state.dispatch.departureLoadItems = state.dispatch.departureLoadItems.filter(
          (item) => Number(item.product_id) !== productId,
        );
      } else {
        existing.pallet_quantity = nextQuantity;
      }
    }
    renderDispatchLoadSelection(form);
    form.querySelector(".dispatch-form-error").hidden = true;
    return;
  }
  if (button.dataset.action === "dispatch-load-section") {
    const form = button.closest(".dispatch-departure-form");
    if (!form) return;
    state.dispatch.loadCatalogSection = button.dataset.section || "";
    const catalog = form.querySelector(".dispatch-product-catalog");
    if (catalog) catalog.innerHTML = dispatchProductCatalogMarkup();
    return;
  }
  if (button.dataset.action === "dispatch-remove-load-item") {
    const form = button.closest(".dispatch-departure-form");
    state.dispatch.departureLoadItems = state.dispatch.departureLoadItems.filter(
      (item) => Number(item.product_id) !== Number(button.dataset.productId),
    );
    if (form) renderDispatchLoadSelection(form);
    return;
  }
  if (button.dataset.action === "dispatch-page") {
    state.dispatch.page = Number(button.dataset.page) || 1;
    state.dispatch.loaded = false;
    loadDispatchWorkflow({ force: true });
    return;
  }
  if (button.dataset.action === "dispatch-reload") {
    state.dispatch.loaded = false;
    state.dispatch.error = "";
    loadDispatchWorkflow({ force: true });
    return;
  }
  if (button.dataset.action === "dispatch-delete-movement") {
    deleteDispatchMovement(button);
    return;
  }
  if (button.dataset.action === "dispatch-correction-toggle") {
    const form = button.closest(".dispatch-movement-card")?.querySelector(".dispatch-correction-form");
    if (form) {
      form.hidden = false;
      form.querySelector("textarea")?.focus();
    }
    return;
  }
  if (button.dataset.action === "dispatch-history") {
    loadDispatchHistory(button);
    return;
  }
  if (button.dataset.action === "tire-add") {
    const dialog = tireDialogContent(tireRecordFormMarkup("create"));
    if (dialog) updateTireAssetOptions(dialog.querySelector("#tire-record-form"));
    return;
  }
  if (button.dataset.action === "tire-view") {
    openTireDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "tire-edit") {
    openTireEdit(button.dataset.id);
    return;
  }
  if (button.dataset.action === "tire-replace") {
    const row = state.tires.items.find((item) => String(item.id) === String(button.dataset.id));
    if (row) tireDialogContent(tireRecordFormMarkup("replace", row));
    return;
  }
  if (button.dataset.action === "tire-remove") {
    openTireRemove(button.dataset.id);
    return;
  }
  if (button.dataset.action === "tire-export") {
    exportTireMonitoring(button);
    return;
  }
  if (button.dataset.action === "close-tire-dialog") {
    button.closest("dialog")?.close();
    return;
  }
  if (button.dataset.action === "tire-page") {
    state.tires.page = Math.max(1, Number(button.dataset.page) || 1);
    state.tires.requestedKey = "";
    render();
    return;
  }
  if (button.dataset.action === "tire-reset") {
    Object.assign(state.tires, {
      page: 1, search: "", asset_type: "", asset_id: "", status: "",
      date_from: "", date_to: "", lifespan_min: "", lifespan_max: "",
      condition: "", sort_by: "date_installed", sort_dir: "desc",
      requestedKey: "",
    });
    render();
    return;
  }
  if (button.dataset.action === "dashboard-range") {
    const range = String(button.dataset.range || "month");
    state.dashboard.range = range;
    if (range !== "custom") {
      state.dashboard.customStart = "";
      state.dashboard.customEnd = "";
    }
    render();
    return;
  }
  if (button.dataset.action === "dashboard-custom-range-apply") {
    const form = button.closest(".page-heading-actions");
    const inputs = form?.parentElement?.querySelectorAll("[data-dashboard-date]");
    const start = inputs ? inputs[0]?.value || "" : "";
    const end = inputs ? inputs[1]?.value || "" : "";
    state.dashboard.customStart = start;
    state.dashboard.customEnd = end;
    if (start && end) {
      state.dashboard.range = "custom";
      render();
    }
    return;
  }
  if (button.dataset.action === "dashboard-status-card") {
    const target = String(button.dataset.target || "");
    const navigations = {
      "operating-vehicles": "vehicles",
      "available-vehicles": "vehicles",
      "under-maintenance": "maintenance",
      "pending-dispatches": "trips",
      "completed-trips": "completed-trips",
      "overdue-maintenance": "maintenance",
    };
    const page = navigations[target] || "dashboard";
    if (page === "dashboard") return;
    location.hash = page;
    state.page = page;
    render();
    return;
  }
  if (button.dataset.action === "dashboard-quick-action") {
    const target = String(button.dataset.target || "");
    const destinations = {
      "completed-trips": "completed-trips",
      "trips": "trips",
      "vehicles": "vehicles",
      "trip-reports": "trip-reports",
    };
    const hash = destinations[target] || "dashboard";
    location.hash = hash;
    state.page = hash;
    render();
    return;
  }
  if (button.dataset.action === "tire-retry" || button.dataset.action === "refresh") {
    if (state.page === "tires") {
      state.tires.requestedKey = "";
      render();
    } else {
      loadData({ force: true });
    }
    return;
  }
  if (button.dataset.action === "fleet-section") {
    state.vehicleSection = button.dataset.section === "trailers" ? "trailers" : "trucks";
    render();
    return;
  }
  if (button.dataset.action === "edit-fleet-asset") {
    openFleetAssetEditor(button.dataset.assetType, button.dataset.id);
    return;
  }
  if (button.dataset.action === "trailer-details") {
    if (event.target.closest("a, button")) return;
    openFleetAssetDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "trip-wizard-go-step") {
    const form = button.closest(".trip-wizard-form");
    const step = Number(button.dataset.step);
    if (form && Number.isInteger(step) && step >= 0 && step < state.tripWizard.step) {
      state.tripWizard.step = step;
      updateTripWizard(form);
      form.querySelector(`.trip-wizard-step[data-step="${step}"] h3`)?.focus();
    }
    return;
  }
  if (button.dataset.action === "trip-wizard-continue") {
    const form = button.closest(".trip-wizard-form");
    if (form) tripWizardAdvance(form);
    return;
  }
  if (button.dataset.action === "trip-wizard-back") {
    const form = button.closest(".trip-wizard-form");
    if (form && state.tripWizard.step > 0) {
      state.tripWizard.step -= 1;
      updateTripWizard(form);
      form.querySelector(`.trip-wizard-step[data-step="${state.tripWizard.step}"] h3`)?.focus();
    }
    return;
  }
  if (button.dataset.action === "trip-wizard-cancel") {
    const form = button.closest(".trip-wizard-form");
    if (form) cancelTripWizard(form);
    return;
  }
  if (button.dataset.action === "trip-wizard-submit") {
    const form = button.closest(".trip-wizard-form");
    if (form) submitTripWizard(form);
    return;
  }
  if (button.dataset.action === "edit-trailer-detail") {
    editTrailerFromDetails();
    return;
  }
  if (button.dataset.action === "delete-trailer-detail") {
    deleteTrailerFromDetails();
    return;
  }
  if (button.dataset.action === "edit-trip-record") {
    if (state.data?.user?.role !== "administrator") {
      showToast("Only administrators can edit trip records.", "error");
      return;
    }
    const tripRecord = state.tripRecords.records.find(
      (record) => String(record.id) === String(button.dataset.id),
    );
    const trip = state.data?.trips?.find(
      (record) => String(record.id) === String(button.dataset.id),
    ) || (
      tripRecord?.details
        ? { ...tripRecord.details, id: tripRecord.id }
        : null
    );
    if (!trip) {
      showToast("Could not load this trip for editing. Refresh Trip Records and try again.", "error");
      return;
    }
    button.closest(".trip-record-detail-dialog")?.close();
    if (!openTripDetails(button.dataset.id, trip)) {
      showToast("Could not open the trip editor. Refresh Trip Records and try again.", "error");
      return;
    }
    const content = view.querySelector(".trip-details-content");
    const form = content?.querySelector(".trip-edit-form");
    if (!form || !content) {
      showToast("The trip editor could not be initialized. Refresh and try again.", "error");
      return;
    }
    form.hidden = false;
    content.querySelector('[data-action="edit-trip"]').hidden = true;
    form.querySelector("input, select, textarea")?.focus();
    return;
  }
  if (button.dataset.action === "trip-details") {
    if (event.target.closest("a, button, input")) return;
    openTripDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "revenue-trip-details") {
    openTripDetails(button.dataset.id);
    return;
  }
  if (button.dataset.action === "revenue-manage-trip") {
    state.revenue.selectedTripId = button.dataset.id;
    render();
    view.querySelector(".revenue-manage-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (button.dataset.action === "revenue-close-manage") {
    state.revenue.selectedTripId = "";
    render();
    return;
  }
  if (button.dataset.action === "revenue-page") {
    state.revenue.page = Number(button.dataset.page) || 1;
    state.revenue.reportKey = "";
    loadRevenueReport();
    return;
  }
  if (button.dataset.action === "revenue-retry") {
    state.revenue.reportKey = "";
    state.revenue.error = "";
    loadRevenueReport();
    return;
  }
  if (button.dataset.action === "revenue-reset") {
    Object.assign(state.revenue, revenueRangeForPreset("this_month"), {
      preset: "this_month",
      bucket: "day",
      origin: "",
      destination: "",
      route_number: "",
      driver_id: "",
      truck_id: "",
      trailer_id: "",
      pallet_capacity: "",
      search: "",
      page: 1,
      sort_by: "shipment_date",
      sort_dir: "desc",
      reportKey: "",
    });
    render();
    return;
  }
  if (button.dataset.action === "retry" || button.dataset.action === "refresh") {
    if (button.dataset.action === "refresh" && state.page === "payroll") {
      invalidatePayrollReport();
      render();
      loadData({ force: true });
    } else if (button.dataset.action === "refresh" && state.page === "generated-payroll") {
      state.generatedPayroll.loaded = false;
      loadGeneratedPayroll();
      render();
    } else {
      loadData();
    }
  }
  if (button.dataset.action === "payroll-reload") {
    state.payrollRequestedKey = "";
    render();
  }
  if (
    button.dataset.action === "payroll-review"
    || button.dataset.action === "payroll-finalize"
    || button.dataset.action === "payroll-reopen"
  ) {
    payrollWorkflowAction(button.dataset.action);
  }
  if (button.dataset.action === "payroll-export") exportPayrollReport();
  if (button.dataset.action === "generated-payroll-retry") {
    state.generatedPayroll.loaded = false;
    loadGeneratedPayroll();
    render();
  }
  if (button.dataset.action === "generated-payroll-page") {
    const page = Number(button.dataset.page);
    if (Number.isInteger(page) && page >= 1 && page <= Math.ceil(
      state.generatedPayroll.total / state.generatedPayroll.pageSize,
    )) {
      state.generatedPayroll.page = page;
      state.generatedPayroll.loaded = false;
      render();
    }
  }
  if (button.dataset.action === "generated-payroll-pdf") {
    downloadGeneratedPayrollPdf(button);
  }
  if (button.dataset.action === "trip-export") exportTripHistory();
  if (button.dataset.action === "fuel-export") exportFuelLogs();
  if (button.dataset.action === "trip-group") {
    state.tripsGroupBy = button.dataset.groupBy || "";
    render();
  }
  if (button.dataset.action === "select-visible-trips") {
    for (const trip of filterRows(state.data.trips, RESOURCE_CONFIG.trips.columns)) {
      state.selectedTripIds.add(String(trip.id));
    }
    render();
  }
  if (button.dataset.action === "clear-trip-selection") {
    state.selectedTripIds.clear();
    render();
  }
  if (button.dataset.action === "bulk-delete-trips") {
    deleteSelectedTrips(button);
  }
  if (button.dataset.action === "new-record") {
    const isTrips = state.page === "trips";
    const dialog = isTrips
      ? view.querySelector(".trip-wizard-dialog")
      : view.querySelector(".record-dialog");
    if (dialog && !dialog.open) {
      if (isTrips) resetTripWizard(dialog.querySelector(".trip-wizard-form"));
      dialog.showModal();
      dialog.querySelector("input, select, textarea")?.focus();
    }
  }
  if (button.dataset.action === "close-record") {
    button.closest("dialog")?.close();
  }
  if (button.dataset.action === "close-trip-details") {
    button.closest("dialog")?.close();
  }
  if (button.dataset.action === "close-fleet-edit") {
    button.closest("dialog")?.close();
  }
  if (button.dataset.action === "close-trailer-details") {
    button.closest("dialog")?.close();
  }
  if (button.dataset.action === "edit-trip") {
    const form = button.closest(".trip-details-content").querySelector(".trip-edit-form");
    form.hidden = false;
    button.hidden = true;
    form.querySelector("input, select, textarea")?.focus();
  }
  if (button.dataset.action === "cancel-trip-edit") {
    const form = button.closest(".trip-edit-form");
    form.hidden = true;
    form.closest(".trip-details-content").querySelector('[data-action="edit-trip"]').hidden = false;
  }
  if (button.dataset.action === "record-trip-time-out") {
    const content = button.closest(".trip-details-content");
    const form = content?.querySelector('.trip-time-record-form[data-time-kind="out"]');
    if (!form) return;
    form.hidden = false;
    form.querySelector("input, select")?.focus();
    return;
  }
  if (button.dataset.action === "record-trip-time-in") {
    const content = button.closest(".trip-details-content");
    const form = content?.querySelector('.trip-time-record-form[data-time-kind="in"]');
    if (!form) return;
    form.hidden = false;
    form.querySelector("input, select")?.focus();
    return;
  }
  if (button.dataset.action === "cancel-trip-time-record") {
    const form = button.closest(".trip-time-record-form");
    if (!form) return;
    form.hidden = true;
    return;
  }
  if (button.dataset.action === "delete") deleteRecord(button);
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button?.dataset.action === "preview-image") {
    openImagePreview(button);
    return;
  }
  if (button?.dataset.action === "close-image-preview") {
    button.closest("dialog")?.close();
    return;
  }
  const previewDialog = event.target.closest(".image-preview-dialog");
  if (previewDialog && event.target === previewDialog) previewDialog.close();
});

function cancelTripWizard(form) {
  if (state.tripWizard.submitting) return;
  if (state.tripWizard.dirty) {
    const message = state.tripWizard.createdTripId
      ? `Trip #${state.tripWizard.createdTripId} is already saved. Leave this page and discard any remaining image retry?`
      : "Discard the trip information entered so far?";
    if (!window.confirm(message)) return;
  }
  if (window.location.pathname === "/dispatcher/add-trip") {
    window.location.href = "/#trips";
    return;
  }
  const dialog = form.closest(".trip-wizard-dialog");
  if (dialog) dialog.close();
}

view.addEventListener("cancel", (event) => {
  const dialog = event.target;
  if (!dialog.classList?.contains("trip-wizard-dialog")) return;
  if (state.tripWizard.submitting) {
    event.preventDefault();
    return;
  }
  if (state.tripWizard.dirty) {
    event.preventDefault();
    cancelTripWizard(dialog.querySelector(".trip-wizard-form"));
  }
}, true);

view.addEventListener("change", (event) => {
  if (event.target.matches("input[type='file'][data-dispatch-preview]")) {
    const name = event.target.name;
    const prior = state.dispatch.previewUrls[name];
    if (prior) URL.revokeObjectURL(prior);
    const file = event.target.files?.[0];
    const preview = event.target.form?.querySelector(`img[data-dispatch-preview="${name}"]`);
    if (file && preview) {
      const url = URL.createObjectURL(file);
      state.dispatch.previewUrls[name] = url;
      preview.src = url;
      preview.hidden = false;
    } else if (preview) {
      delete state.dispatch.previewUrls[name];
      preview.removeAttribute("src");
      preview.hidden = true;
    }
  }
  if (event.target.matches("#tire-record-asset-type")) {
    updateTireAssetOptions(event.target.form);
  }
  const completedTripForm = event.target.closest(".completed-trip-form");
  if (completedTripForm) {
    const completed = state.completedTrips;
    if (event.target.name === "origin") {
      refreshCompletedTripDestinations(completedTripForm);
    } else if (event.target.name === "destination") {
      updateCompletedTripRouteValues(completedTripForm);
    } else if (event.target.name === "trailer_plate") {
      updateCompletedTripRouteValues(completedTripForm);
    } else if (event.target.name === "load_type") {
      completed.loadType = event.target.value;
      const quantity = completedTripForm.elements.namedItem("pallet_quantity");
      if (quantity) {
        const noLoad = event.target.value === "NO_LOAD";
        quantity.value = noLoad ? "0" : quantity.value === "0" ? "" : quantity.value;
        quantity.min = noLoad ? "0" : "1";
        quantity.readOnly = noLoad;
      }
      const loadField = completedTripForm.querySelector(".completed-trip-selected-load");
      if (loadField) loadField.innerHTML = completedTripSelectedLoadMarkup();
      refreshCompletedTripCatalog(completedTripForm);
    }
    return;
  }
  if (event.target.matches("[data-dispatch-origin]")) {
    state.dispatch.departureOrigin = event.target.value;
    state.dispatch.departureDestination = "";
    state.dispatch.departureFuelAllocation = "";
    refreshDispatchDestinations(event.target.form);
  }
  const dispatchForm = event.target.form?.matches(".dispatch-departure-form")
    ? event.target.form
    : null;
  if (dispatchForm) {
    const stateFields = {
      driver_id: "departureDriver",
      truck_id: "departureTruck",
      trailer_id: "departureTrailer",
      destination_location_id: "departureDestination",
      load_type: "departureLoadType",
    };
    const stateField = stateFields[event.target.name];
    if (stateField) state.dispatch[stateField] = event.target.value;
    if (event.target.name === "load_type") {
      const palletQuantity = dispatchForm.elements.namedItem("pallet_quantity");
      if (event.target.value === "NO_LOAD") {
        palletQuantity.value = "0";
        palletQuantity.min = "0";
        palletQuantity.readOnly = true;
        state.dispatch.departurePalletQuantity = "0";
      } else {
        palletQuantity.readOnly = false;
        palletQuantity.min = "1";
        if (palletQuantity.value === "0") {
          palletQuantity.value = "";
          state.dispatch.departurePalletQuantity = "";
        }
      }
      const emptySummary = dispatchForm.querySelector(
        '.dispatch-wizard-step[data-step="4"] .dispatch-selected-load',
      );
      if (emptySummary) {
        emptySummary.innerHTML = event.target.value === "NO_LOAD"
          ? '<p class="dispatch-load-empty">No load or pallets are recorded for this movement.</p>'
          : event.target.value === "EMPTIES"
            ? '<p class="dispatch-load-empty">Product selection is not required for empty-container movements.</p>'
            : dispatchLoadItemsMarkup();
      }
      renderDispatchLoadSelection(dispatchForm);
      dispatchForm.querySelector(".dispatch-form-error").hidden = true;
    }
    if (["trailer_id", "pallet_quantity"].includes(event.target.name)) {
      validateDispatchPalletQuantity(dispatchForm);
    }
    if (event.target.name === "trailer_id") {
      const trailer = (state.data.trailers || []).find(
        (item) => String(item.id) === String(event.target.value),
      );
      dispatchForm.querySelectorAll("[data-dispatch-trailer-capacity]").forEach((element) => {
        element.innerHTML = trailer
          ? `Trailer capacity: <strong>${formatNumber(trailer.pallet_capacity)} pallets</strong>`
          : "Select a trailer to see its pallet capacity.";
      });

    }
    if (state.dispatch.departureWizardStep === 6) {
      dispatchForm.querySelector(".dispatch-wizard-review").innerHTML =
        dispatchWizardReviewMarkup(dispatchForm);
    }
  }
  const form = event.target.closest(".trip-wizard-form");
  if (!form) return;
  state.tripWizard.dirty = true;
  if (event.target.type === "file") {
    event.target.setCustomValidity("");
    const prior = state.tripWizard.objectUrls[event.target.name];
    if (prior) URL.revokeObjectURL(prior);
    const file = event.target.files?.[0];
    const preview = form.querySelector(`[data-image-preview="${event.target.name}"]`);
    if (file && preview) {
      const url = URL.createObjectURL(file);
      state.tripWizard.objectUrls[event.target.name] = url;
      preview.querySelector("img").src = url;
      preview.hidden = false;
    } else if (preview) {
      delete state.tripWizard.objectUrls[event.target.name];
      preview.hidden = true;
    }
    if (state.tripWizard.step === 4) {
      form.querySelector(".trip-wizard-review").innerHTML = tripWizardReviewMarkup(form);
    }
    return;
  }
  if (["origin", "destination", "driver_id", "truck_id", "trailer_id"].includes(event.target.name)) {
    if (event.target.name === "origin") refreshTripDestinationOptions(form);
    updateTripWizard(form);
  }
});

view.addEventListener("keydown", (event) => {
  const trailerRow = event.target.closest('tr[data-action="trailer-details"]');
  if (trailerRow && ["Enter", " "].includes(event.key)) {
    event.preventDefault();
    openFleetAssetDetails(trailerRow.dataset.id);
    return;
  }
  const row = event.target.closest('tr[data-action="trip-details"]');
  const tripRecordRow = event.target.closest('tr[data-action="trip-record-detail"]');
  if (
    tripRecordRow
    && !event.target.closest("button, a, input, select, textarea")
    && ["Enter", " "].includes(event.key)
  ) {
    event.preventDefault();
    openTripRecordDetails(tripRecordRow.dataset.id);
    return;
  }
  if (!row || event.target.matches("input") || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  openTripDetails(row.dataset.id);
});

view.addEventListener("change", (event) => {
  const duplicateKeep = event.target.closest("[data-trip-duplicate-keep]");
  if (duplicateKeep) {
    state.tripRecords.duplicateScan.keepers[duplicateKeep.dataset.tripDuplicateKeep] =
      duplicateKeep.value;
    render();
    return;
  }
  const tripReportFilter = event.target.closest("[data-trip-report-filter]");
  if (tripReportFilter) {
    const report = state.tripReport;
    const key = tripReportFilter.dataset.tripReportFilter;
    const multiKeys = new Set([
      "driver_ids", "truck_ids", "trailer_ids", "origins", "destinations", "routes", "statuses",
    ]);
    if (multiKeys.has(key)) {
      report[key] = Array.from(
        view.querySelectorAll(`[data-trip-report-filter="${key}"]:checked`),
        (checkbox) => checkbox.value,
      );
      const dropdown = tripReportFilter.closest(".trip-report-dropdown");
      const summaryValue = dropdown?.querySelector(`[data-trip-report-dropdown-value="${key}"]`);
      if (summaryValue) {
        summaryValue.textContent = report[key].length
          ? `${report[key].length} selected`
          : `All ${dropdown.querySelector(".trip-report-dropdown-summary > span").textContent.toLowerCase()}`;
      }
    } else if (key === "page_size") {
      report.page_size = Number(tripReportFilter.value);
      report.page = 1;
    } else if (key in report) {
      report[key] = tripReportFilter.value;
    }
    markTripReportDirty();
    return;
  }
  const tripRecordFilter = event.target.closest("[data-trip-record-filter]");
  if (tripRecordFilter) {
    const key = tripRecordFilter.dataset.tripRecordFilter;
    if (key in state.tripRecords) {
      state.tripRecords[key] = key === "page_size"
        ? Number(tripRecordFilter.value)
        : tripRecordFilter.value;
      state.tripRecords.page = 1;
      state.tripRecords.requestedKey = "";
      render();
    }
    return;
  }
  const tireFilters = event.target.closest("#tire-filter-form");
  if (tireFilters && event.target.matches("[data-tire-filter]")) {
    const values = Object.fromEntries(new FormData(tireFilters).entries());
    if (event.target.name === "asset_type") values.asset_id = "";
    for (const [key, value] of Object.entries(values)) {
      if (key in state.tires) state.tires[key] = value;
    }
    state.tires.page = 1;
    state.tires.requestedKey = "";
    render();
    return;
  }
  if (event.target.matches("[data-trip-select]")) {
    const tripId = String(event.target.dataset.tripSelect);
    if (event.target.checked) state.selectedTripIds.add(tripId);
    else state.selectedTripIds.delete(tripId);
    render();
    return;
  }
  const wizardForm = event.target.closest(".trip-wizard-form");
  if (wizardForm) return;
  const tripForm = event.target.closest('form[data-form="trips"], .trip-edit-form');
  if (tripForm && ["origin", "destination", "truck_id", "trailer_id"].includes(event.target.name)) {
    if (event.target.name === "origin") refreshTripDestinationOptions(tripForm);
    else refreshTripRouteSummary(tripForm);
    return;
  }
  const revenueFilters = event.target.closest('form[data-revenue-form="filters"]');
  if (revenueFilters) {
    const values = Object.fromEntries(new FormData(revenueFilters).entries());
    const targetName = event.target.name;
    if (targetName === "preset") {
      state.revenue.preset = values.preset;
      if (values.preset !== "custom") Object.assign(state.revenue, revenueRangeForPreset(values.preset));
    } else {
      Object.assign(state.revenue, {
        bucket: values.bucket,
        origin: values.origin,
        destination: values.destination,
        route_number: values.route_number,
        driver_id: values.driver_id,
        truck_id: values.truck_id,
        trailer_id: values.trailer_id,
        pallet_capacity: values.pallet_capacity,
      });
      if (targetName === "start_date" || targetName === "end_date") {
        state.revenue.start_date = values.start_date;
        state.revenue.end_date = values.end_date;
        state.revenue.preset = "custom";
      }
    }
    state.revenue.page = 1;
    state.revenue.reportKey = "";
    render();
    return;
  }
  const revenueLedger = event.target.closest('form[data-revenue-form="ledger"]');
  if (revenueLedger && event.target.name !== "search") {
    state.revenue.sort_by = revenueLedger.elements.namedItem("sort_by").value;
    state.revenue.sort_dir = revenueLedger.elements.namedItem("sort_dir").value;
    state.revenue.page = 1;
    state.revenue.reportKey = "";
    render();
    return;
  }
  const filterMap = {
    "payroll-driver-filter": "driver_id",
    "payroll-origin-filter": "origin",
    "payroll-destination-filter": "destination",
  };
  const key = filterMap[event.target.id];
  if (!key) return;
  state.payrollFilters[key] = event.target.value;
  render();
});

document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    state.search = "";
    window.clearTimeout(searchRenderTimer);
  });
});

const notificationMenu = document.querySelector("#notification-center");
const notificationMenuWrap = document.querySelector("#notification-menu-wrap");
const notificationToggle = document.querySelector("#notification-toggle");

notificationToggle.addEventListener("click", async () => {
  notificationMenu.hidden = !notificationMenu.hidden;
  notificationToggle.setAttribute("aria-expanded", String(!notificationMenu.hidden));
  if (!notificationMenu.hidden) await refreshNotifications(true);
});

document.querySelector("#notification-dispatcher-filter").addEventListener("input", renderNotificationItems);
for (const filterId of [
  "notification-type-filter",
  "notification-date-filter",
  "notification-status-filter",
]) {
  document.querySelector(`#${filterId}`).addEventListener("change", renderNotificationItems);
}

document.querySelector("#notifications-read-all").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api("/api/notifications/read-all", { method: "PATCH" });
    await refreshNotifications(true);
  } catch (error) {
    const errorMessage = document.querySelector("#notification-error");
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#notification-list").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-notification-id]");
  if (!button) return;
  const notification = state.notifications.find(
    (item) => String(item.id) === button.dataset.notificationId,
  );
  if (!notification) return;
  button.disabled = true;
  try {
    await api(`/api/notifications/${encodeURIComponent(notification.id)}/read`, {
      method: "PATCH",
    });
    await refreshNotifications(true);
    notificationMenu.hidden = true;
    notificationToggle.setAttribute("aria-expanded", "false");
    const destination = notification.module;
    if (!["trips", "fuel", "maintenance"].includes(destination)) {
      throw new Error("This notification does not have a supported destination.");
    }
    state.search = "";
    const nextHash = `#${destination}`;
    if (window.location.hash !== nextHash) {
      const hashChanged = new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, { once: true });
      });
      window.location.hash = destination;
      await hashChanged;
    }
    state.notificationTarget = {
      module: destination,
      recordId: notification.record_id,
    };
    const loadedData = await loadData();
    if (!loadedData) return;
    if (destination === "trips") openTripDetails(notification.record_id);
  } catch (error) {
    const errorMessage = document.querySelector("#notification-error");
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  }
});

document.addEventListener("click", (event) => {
  if (!notificationMenuWrap.contains(event.target)) {
    notificationMenu.hidden = true;
    notificationToggle.setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !notificationMenu.hidden) {
    notificationMenu.hidden = true;
    notificationToggle.setAttribute("aria-expanded", "false");
    notificationToggle.focus();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (state.data) {
    lastActivityPing = 0;
    registerSessionActivity();
  }
  refreshNotifications();
});

document.querySelector("#sign-out").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "X-CSRF-Token": state.csrfToken },
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `Sign out failed (${response.status}).`);
    }
    returnToSignIn();
  } catch (error) {
    showToast(error.message, "error");
    button.disabled = false;
  }
});

window.addEventListener("hashchange", () => {
  state.search = "";
  window.clearTimeout(searchRenderTimer);
  closeMegaMenu();
  setMobileNavigationOpen(false);
  render();
});

if (!location.hash && window.location.pathname !== "/dispatcher/add-trip") {
  location.hash = "dashboard";
}
loadData();
