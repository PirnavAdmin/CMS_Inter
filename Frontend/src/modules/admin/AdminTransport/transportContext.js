// Transport resources are campus-wide; only student membership is board/year-specific.
import {
  validateAssignmentForm as validateBaseAssignmentForm,
  validateMaintenanceForm as validateBaseMaintenanceForm,
  validateVehicleForm as validateBaseVehicleForm,
} from "@/modules/transport-manager/utils/transportManagerValidation.js";

export const transportValue = (row, ...keys) => keys.flatMap((key) => [key, key[0].toUpperCase() + key.slice(1)])
  .map((key) => row?.[key]).find((value) => value != null && value !== '');

const text = (value) => String(value ?? "").trim();
const same = (left, right) => text(left).toLowerCase() === text(right).toLowerCase();
const recordId = (row) => transportValue(row, "id", "vehicleId", "routeId", "pickupPointId", "assignmentId", "maintenanceId", "studentTransportAssignmentId");
const driverIdentityKeys = ["staffId", "driverId", "transportDriverId", "driverApiId", "id"];
const driverIdentifiers = (row) => driverIdentityKeys.map((key) => transportValue(row, key)).filter((value) => value != null && text(value));
const findDriver = (rows, value) => (rows || []).find((row) => driverIdentifiers(row).some((identifier) => same(identifier, value)));
const assignmentHasDriver = (assignment, driver) => {
  const assignmentDriver = transportValue(assignment, "driverId", "driverStaffId", "staffId")
    ?? transportValue(assignment?.driver, "driverId", "staffId", "id");
  return driverIdentifiers(driver).some((identifier) => same(identifier, assignmentDriver));
};
const isActive = (row) => {
  const status = transportValue(row, "status", "isActive");
  return status === true || status === 1 || ["active", "assigned", "in progress", "scheduled", "running"].includes(text(status).toLowerCase());
};
const dateValue = (value) => {
  if (!text(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const dateOverlaps = (fromA, toA, fromB, toB) => {
  const startA = dateValue(fromA)?.getTime() ?? -Infinity;
  const endA = dateValue(toA)?.getTime() ?? Infinity;
  const startB = dateValue(fromB)?.getTime() ?? -Infinity;
  const endB = dateValue(toB)?.getTime() ?? Infinity;
  return startA <= endB && startB <= endA;
};

/** One validation entry point for every Admin Transport create/edit form. */
export function validateTransportForm(key, values = {}, context = {}, onlyField = null) {
  const errors = {};
  const records = context.records || {};
  const currentId = context.currentId ?? values.id;
  const add = (field, message) => {
    if ((!onlyField || onlyField === field) && !errors[field]) errors[field] = message;
  };
  const checkText = (field, label, max, required = false) => {
    const value = text(values[field]);
    if (required && !value) add(field, `${label} is required.`);
    else if (max != null && value.length > max) add(field, `${label} cannot exceed ${max} characters.`);
  };
  const checkDuplicate = (field, rows, keys, message) => {
    const value = text(values[field]);
    if (!value) return;
    if ((rows || []).some((row) => !same(recordId(row), currentId) && keys.some((key) => same(transportValue(row, key), value)))) add(field, message);
  };
  const checkDate = (field, label, required = false) => {
    if (required && !text(values[field])) add(field, `${label} is required.`);
    else if (text(values[field]) && !dateValue(values[field])) add(field, `Enter a valid ${label.toLowerCase()} date.`);
  };
  const number = (field) => values[field] === "" || values[field] == null ? NaN : Number(values[field]);

  if (key === "routes") {
    checkText("routeCode", "Route code", 50, true);
    checkText("routeName", "Route name", 150, true);
    checkText("routeStart", "Start location", 150, true);
    checkText("routeEnd", "End location", 150, true);
    checkText("description", "Description", 500);
    if (text(values.routeStart) && text(values.routeEnd) && same(values.routeStart, values.routeEnd)) add("routeEnd", "Start location and end location cannot be the same.");
    checkDuplicate("routeCode", records.routes, ["routeCode"], "Route code already exists in this campus.");
    if (text(values.routeName) && (records.routes || []).some((row) => !same(recordId(row), currentId)
      && same(transportValue(row, "routeName"), values.routeName)
      && same(transportValue(row, "startLocation", "routeStart"), values.routeStart)
      && same(transportValue(row, "endLocation", "routeEnd"), values.routeEnd))) add("routeName", "This route already exists.");
    const distance = number("totalDistanceKm"), duration = number("estimatedTimeMinutes");
    if (!Number.isFinite(distance) || distance <= 0) add("totalDistanceKm", "Distance must be greater than zero.");
    if (!Number.isInteger(duration) || duration <= 0) add("estimatedTimeMinutes", "Estimated duration must be a positive whole number of minutes.");
    for (const field of ["minDistanceKm", "minBaseFare", "ratePerKm", "acMinBaseFare", "acRatePerKm"]) {
      if (text(values[field]) && (!Number.isFinite(number(field)) || number(field) < 0)) add(field, "Value cannot be negative.");
    }
    for (const [field, min, max] of [["startLatitude", -90, 90], ["endLatitude", -90, 90], ["startLongitude", -180, 180], ["endLongitude", -180, 180]]) {
      if (text(values[field]) && (!Number.isFinite(number(field)) || number(field) < min || number(field) > max)) add(field, `${field.includes("Latitude") ? "Latitude" : "Longitude"} must be between ${min} and ${max}.`);
    }
  }

  if (key === "pickupPoints") {
    const route = (records.routes || []).find((row) => same(recordId(row), values.routeId));
    checkText("pickupName", "Pickup point name", 150, true);
    if (!route || !isActive(route)) add("routeId", "Select an active route.");
    const pointRows = records.pickupPoints || records.pickups || [];
    const duplicate = (rows, field, keys) => text(values[field]) && rows.some((row) =>
      !same(recordId(row), currentId) && same(transportValue(row, "routeId"), values.routeId)
      && keys.some((fieldKey) => same(transportValue(row, fieldKey), values[field])));
    if (duplicate(pointRows, "pickupName", ["pickupPointName", "pickupName"])) add("pickupName", "Pickup point already exists for this route.");
    const sequence = number("sequenceNumber");
    if (!Number.isInteger(sequence) || sequence <= 0) add("sequenceNumber", "Sequence number must be a positive whole number.");
    if (Number.isInteger(sequence) && duplicate(pointRows, "sequenceNumber", ["sequenceNo", "sequenceNumber"])) add("sequenceNumber", "Pickup point sequence number already exists for this route.");
    const distance = number("distanceKm"), routeDistance = Number(transportValue(route, "distanceKm", "totalDistanceKm"));
    if (!Number.isFinite(distance) || distance <= 0) add("distanceKm", "Distance from start must be greater than zero.");
    else if (routeDistance > 0 && distance > routeDistance) add("distanceKm", "Pickup distance cannot exceed the route distance.");
    if (text(values.monthlyFee) && (!Number.isFinite(number("monthlyFee")) || number("monthlyFee") < 0)) add("monthlyFee", "Monthly fare cannot be negative.");
    const pickupTime = text(values.pickupTime), dropTime = text(values.dropTime);
    if (pickupTime && dropTime && pickupTime >= dropTime) add("dropTime", "Drop time must be later than pickup time.");
  }

  if (key === "vehicles") {
    checkText("vehicleNumber", "Vehicle number", 50, true);
    checkText("registrationNumber", "Registration number", 50, true);
    checkDuplicate("vehicleNumber", records.vehicles, ["vehicleNumber"], "Vehicle number already exists.");
    checkDuplicate("registrationNumber", records.vehicles, ["registrationNumber", "regNumber"], "Vehicle registration number is already registered.");
    const plate = text(values.registrationNumber).toUpperCase().replace(/[\s-]/g, "");
    const stateCodes = "AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TG TN TS TR UK UP WB".split(" ");
    const standardPlate = /^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/.exec(plate);
    const bharatPlate = /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(plate);
    const specialPlate = /^(?:TEMP|TR|CD|CC|UN|BH)[A-Z0-9]{4,14}$/.test(plate);
    if (text(values.registrationNumber) && !(bharatPlate || specialPlate || (standardPlate && stateCodes.includes(standardPlate[1])))) add("registrationNumber", "Enter a valid Indian vehicle registration number (for example TG09AB1234 or 22BH1234AA).");
    const capacity = number("capacity");
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 120) add("capacity", "Valid seating capacity between 1 and 120 is required.");
    if (!["Bus", "Mini Bus", "Van"].includes(text(values.vehicleType))) add("vehicleType", "Select a valid vehicle type.");
    for (const field of ["chassisNumber", "engineNumber", "gpsDeviceId"]) {
      checkDuplicate(field, records.vehicles, [field], `${field === "gpsDeviceId" ? "GPS device ID" : field === "chassisNumber" ? "Chassis number" : "Engine number"} already exists.`);
    }
    for (const field of ["insuranceExpiry", "fitnessExpiry", "pollutionExpiry"]) checkDate(field, field.replace("Expiry", " expiry"));
    const base = validateBaseVehicleForm(values, records.vehicles || [], Boolean(currentId), currentId);
    Object.entries(base.errors).forEach(([field, message]) => { if (!errors[field]) add(field, message); });
  }

  if (key === "drivers" || key === "attendants") {
    checkText(key === "drivers" ? "driverName" : "attendantName", key === "drivers" ? "Driver name" : "Attendant name", null, true);
    checkText("employeeId", "Employee ID", 50, true);
    checkText("mobileNumber", "Mobile number", 15, true);
    if (text(values.mobileNumber) && !/^(?:\+91[- ]?)?[6-9]\d{9}$/.test(text(values.mobileNumber))) add("mobileNumber", "Enter a valid Indian mobile number.");
    checkText("email", "Email", 150);
    if (text(values.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(values.email))) add("email", "Enter a valid email address.");
    if (key === "drivers") {
      checkText("licenseNumber", "Driving licence number", null, true);
      if (text(values.licenseNumber) && !/^(?:[A-Z]{2}\s?\d{2}\s?\d{4}\s?\d{7}|[A-Z]{2}\d{13})$/i.test(text(values.licenseNumber))) add("licenseNumber", "Enter a valid Indian driving licence number.");
      checkDate("licenseExpiryDate", "Licence expiry", true);
    }
  }

  if (key === "vehicleAssignments") {
    const base = validateBaseAssignmentForm({
      ...values, existingAssignments: [],
      vehicles: records.vehicles || [], drivers: records.drivers || [], isEdit: Boolean(currentId), currentAssignmentId: currentId,
    });
    Object.entries(base.errors).forEach(([field, message]) => { if (!errors[field]) add(field, message); });
    const route = (records.routes || []).find((row) => same(recordId(row), values.routeId));
    const vehicle = (records.vehicles || []).find((row) => same(recordId(row), values.vehicleId));
    const driver = findDriver(records.drivers, values.driverId);
    if (!route || !isActive(route)) add("routeId", "The selected route does not exist or is inactive.");
    if (!vehicle || !isActive(vehicle)) add("vehicleId", "The selected vehicle does not exist or is inactive.");
    if (vehicle && ["maintenance", "under maintenance", "out of service", "inactive"].includes(text(transportValue(vehicle, "condition", "status")).toLowerCase())) add("vehicleId", `Selected vehicle is currently ${transportValue(vehicle, "condition", "status")} and cannot be assigned.`);
    if (!driver || !isActive(driver)) add("driverId", "The selected driver does not exist or is inactive.");
    if (driver && dateValue(transportValue(driver, "licenseExpiry", "licenceExpiry", "licenseExpiryDate"))
      && dateValue(transportValue(driver, "licenseExpiry", "licenceExpiry", "licenseExpiryDate")) < dateValue(values.effectiveFrom)) add("driverId", "The selected driver's licence expires before the assignment starts.");
    if (vehicle && ["insuranceExpiry", "fitnessExpiry", "pollutionExpiry"].some((field) => {
      const expiry = dateValue(transportValue(vehicle, field));
      return expiry && expiry < (dateValue(values.effectiveFrom) || new Date());
    })) add("vehicleId", "The selected vehicle has an expired insurance, fitness or pollution certificate and cannot be assigned.");
    checkDate("effectiveFrom", "Effective start", true);
    checkDate("effectiveTo", "Effective end");
    if (dateValue(values.effectiveFrom) && dateValue(values.effectiveTo) && dateValue(values.effectiveTo) < dateValue(values.effectiveFrom)) add("effectiveTo", "Effective To date cannot be earlier than Effective From date.");
    const activeAssignments = records.vehicleAssignments || records.assignments || [];
    for (const [field, property, label] of [["vehicleId", "vehicleId", "vehicle"], ["driverId", "driverId", "driver"]]) {
      const conflict = activeAssignments.find((item) => !same(recordId(item), currentId) && isActive(item)
        && (field === "driverId"
          ? assignmentHasDriver(item, driver)
          : same(transportValue(item, property), values[field]))
        && dateOverlaps(values.effectiveFrom, values.effectiveTo, transportValue(item, "effectiveFrom", "assignmentDate"), transportValue(item, "effectiveTo")));
      if (conflict) add(field, `This ${label} already has an overlapping active assignment.`);
    }
  }

  if (key === "studentAssignments") {
    checkText("studentName", "Student name", 150, true);
    checkText("admissionNo", "Admission number", 50, true);
    checkDate("effectiveFrom", "Effective start", false);
    checkDate("effectiveTo", "Effective end");
    if (dateValue(values.effectiveFrom) && dateValue(values.effectiveTo) && dateValue(values.effectiveTo) < dateValue(values.effectiveFrom)) add("effectiveTo", "Effective To date cannot be earlier than Effective From date.");
    const student = (records.students || []).find((row) => same(transportValue(row, "admissionNo", "admissionNumber"), values.admissionNo));
    if (!student || !isActive(student)) add("admissionNo", "Admission number must belong to an active registered student.");
    const route = (records.routes || []).find((row) => same(recordId(row), values.routeId));
    if (!route || !isActive(route)) add("routeId", "Select an active route.");
    const point = (records.pickupPoints || records.pickups || []).find((row) => same(recordId(row), values.pickupPointId) || (same(transportValue(row, "routeId"), values.routeId) && same(transportValue(row, "pickupPointName", "pickupName"), values.pickupPointName)));
    if (!point || !same(transportValue(point, "routeId"), values.routeId)) add("pickupPointName", "Select a pickup point belonging to the selected route.");
    const vehicle = (records.vehicles || []).find((row) => same(recordId(row), values.vehicleId));
    if (!vehicle || !isActive(vehicle)) add("vehicleId", "Select an active vehicle.");
    const fare = number("monthlyFee");
    if (text(values.monthlyFee) && (!Number.isFinite(fare) || fare < 0)) add("monthlyFee", "Monthly fee cannot be negative.");
    if (vehicle) {
      const assignment = (records.vehicleAssignments || records.assignments || []).find((row) => same(transportValue(row, "vehicleId"), values.vehicleId) && same(transportValue(row, "routeId"), values.routeId) && isActive(row));
      if (!assignment) add("vehicleId", "No active vehicle assignment exists for the selected route.");
      const used = (records.studentAssignments || []).filter((row) => !same(recordId(row), currentId)
        && isActive(row) && same(transportValue(row, "vehicleId"), values.vehicleId)
        && dateOverlaps(values.effectiveFrom, values.effectiveTo, transportValue(row, "effectiveFrom", "assignmentDate"), transportValue(row, "effectiveTo"))).length;
      if (used >= Number(transportValue(vehicle, "capacity", "seatingCapacity"))) add("vehicleId", `Vehicle capacity reached (${used}/${transportValue(vehicle, "capacity", "seatingCapacity")} seats).`);
    }
    const conflict = (records.studentAssignments || []).find((row) => !same(recordId(row), currentId) && isActive(row)
      && same(transportValue(row, "admissionNo", "admissionNumber"), values.admissionNo)
      && dateOverlaps(values.effectiveFrom, values.effectiveTo, transportValue(row, "effectiveFrom", "assignmentDate"), transportValue(row, "effectiveTo")));
    if (conflict) add("admissionNo", "The selected student already has an overlapping active transport assignment.");
  }

  if (key === "trips") {
    const vehicle = (records.vehicles || []).find((row) => same(recordId(row), values.vehicleId));
    if (!vehicle || !isActive(vehicle)) add("vehicleId", "Select an active vehicle.");
    const route = (records.routes || []).find((row) => same(recordId(row), values.routeId));
    if (!route || !isActive(route)) add("routeId", "Select an active route.");
    const driver = findDriver(records.drivers, values.driverId);
    if (!driver || !isActive(driver)) add("driverId", "Select an active driver.");
    const count = number("studentsPresent"), capacity = Number(transportValue(vehicle, "capacity", "seatingCapacity"));
    if (text(values.studentsPresent) && (!Number.isInteger(count) || count < 0)) add("studentsPresent", "Student count must be a non-negative whole number.");
    else if (Number.isFinite(capacity) && count > capacity) add("studentsPresent", `Student count cannot exceed the vehicle capacity of ${capacity}.`);
    const start = text(values.startTime), end = text(values.endTime);
    if (start && end && start >= end) add("endTime", "Trip end time must be later than trip start time.");
    const current = (records.trips || []).find((row) => same(recordId(row), currentId));
    const nextStatus = text(values.status).toLowerCase(), currentStatus = text(transportValue(current, "status")).toLowerCase();
    if (["completed", "cancelled"].includes(currentStatus) && nextStatus !== currentStatus) add("status", "A completed or cancelled trip cannot be reopened or changed to another status.");
    const today = new Date().toISOString().slice(0, 10);
    const duplicateTrip = (records.trips || []).find((row) => !same(recordId(row), currentId) && isActive(row)
      && same(transportValue(row, "vehicleId"), values.vehicleId)
      && same(transportValue(row, "routeId"), values.routeId)
      && String(transportValue(row, "tripDate") || today).slice(0, 10) === today
      && (!start || same(transportValue(row, "morningTripTime", "startTime"), values.startTime)
        || same(transportValue(row, "eveningTripTime", "endTime"), values.startTime)));
    if (duplicateTrip) add("startTime", "A trip already exists for this vehicle and route at that time.");
  }

  if (key === "maintenance") {
    const base = validateBaseMaintenanceForm(values);
    Object.entries(base.errors).forEach(([field, message]) => { if (!errors[field]) add(field, message); });
    checkText("category", "Service type", 150, true);
    checkDate("serviceDate", "Service", true);
    checkDate("nextDueDate", "Next service due");
    if (dateValue(values.serviceDate) && dateValue(values.nextDueDate) && dateValue(values.nextDueDate) < dateValue(values.serviceDate)) add("nextDueDate", "Next service due date cannot be before the service date.");
    if (dateValue(values.serviceDate) && dateValue(values.serviceDate) > new Date(Date.now() + 86400000)) add("serviceDate", "Service date cannot be in the future.");
    const cost = number("cost");
    if (text(values.cost) && (!Number.isFinite(cost) || cost < 0)) add("cost", "Cost cannot be negative.");
    if (text(values.cost) && !/^\d+(?:\.\d{1,2})?$/.test(text(values.cost))) add("cost", "Cost can have no more than 2 decimal places.");
  }
  return errors;
}

export function transportBackendFieldErrors(error) {
  const payload = error?.response?.data || {};
  const source = payload.errors ?? payload.Errors ?? payload.details ?? payload.Details;
  if (source && typeof source === "object" && !Array.isArray(source)) {
    const aliases = {
      startLocation: "routeStart", endLocation: "routeEnd", distanceKm: "totalDistanceKm",
      estimatedDurationMinutes: "estimatedTimeMinutes", pickupPointName: "pickupName", sequenceNo: "sequenceNumber",
      serviceType: "category", nextServiceDue: "nextDueDate", licenceNumber: "licenseNumber",
      drivingLicenseNumber: "licenseNumber", drivingLicenseExpiryDate: "licenseExpiryDate",
      admissionNumber: "admissionNo", seatingCapacity: "capacity", campusId: "campusId",
    };
    return Object.fromEntries(Object.entries(source).map(([key, value]) => {
      const normalized = key.charAt(0).toLowerCase() + key.slice(1);
      return [aliases[normalized] || normalized, Array.isArray(value) ? value.join(" ") : String(value)];
    }));
  }
  const message = String(payload.message || payload.Message || error?.message || "");
  if (/vehicle number.*registration number|registration number.*vehicle number/i.test(message)) return { vehicleNumber: message, registrationNumber: message };
  const pairs = [
    ["vehicleNumber", /vehicle number/i], ["registrationNumber", /registration number/i], ["capacity", /capacity|seating/i],
    ["routeId", /route/i], ["pickupName", /pickup point/i], ["sequenceNumber", /sequence number/i],
    ["driverId", /driver|licence|license/i], ["attendantId", /attendant/i], ["admissionNo", /admission|student/i],
    ["serviceDate", /service date/i], ["nextDueDate", /next service due/i], ["category", /service type/i], ["cost", /cost/i],
    ["effectiveFrom", /effective from|assignment starts/i], ["vehicleId", /vehicle/i],
  ];
  const matched = pairs.find(([, pattern]) => pattern.test(message));
  return matched ? { [matched[0]]: message } : {};
}

const id = (value) => String(value ?? '').trim();
const ids = (rows, ...keys) => new Set(rows.map((row) => id(transportValue(row, ...keys))).filter(Boolean));
const contains = (set, row, ...keys) => set.has(id(transportValue(row, ...keys)));
export function scopeTransportRecords(records, context) {
  const campus = id(context.campusId);
  if (!campus) {
    return {
      routes: [],
      vehicles: [],
      staff: [],
      drivers: [],
      attendants: [],
      pickups: [],
      assignments: [],
      students: [],
      studentAssignments: [],
      trips: [],
      gps: [],
      maintenance: [],
    };
  }

  const exactCampus = (row) => campus && id(transportValue(row, 'campusId')) === campus;
  const compatible = (row, fields) => fields.every((key) => {
    const actual = transportValue(row, key);
    return !context[key] || actual == null || id(actual) === id(context[key]);
  });

  // Routes are strictly scoped to the active campus
  const routes = records.routes.filter((row) => exactCampus(row) || compatible(row, ['campusId']));
  const routeCampuses = new Map(routes.map((route) => [
    id(transportValue(route, 'routeId', 'id')), id(transportValue(route, 'campusId')),
  ]));

  const routeIds = ids(routes, 'routeId', 'id');

  const linkedCampuses = new Map();
  for (const assignment of records.assignments) {
    const status = transportValue(assignment, 'status', 'isActive');
    if (status != null && ![true, 1, 'true', '1', 'active', 'assigned'].includes(typeof status === 'string' ? status.toLowerCase() : status)) continue;
    const vehicle = id(transportValue(assignment, 'vehicleId'));
    const owner = id(transportValue(assignment, 'campusId')) || routeCampuses.get(id(transportValue(assignment, 'routeId')));
    if (!vehicle || !owner) continue;
    if (!linkedCampuses.has(vehicle)) linkedCampuses.set(vehicle, new Set());
    linkedCampuses.get(vehicle).add(owner);
  }

  // Vehicles must belong to this campus explicitly or through linked route
  const vehicles = records.vehicles.filter((row) => {
    const explicit = transportValue(row, 'campusId') ?? transportValue(transportValue(row, 'campus'), 'campusId', 'id');
    if (explicit != null) return id(explicit) === campus;
    const owners = new Set(linkedCampuses.get(id(transportValue(row, 'vehicleId', 'id'))) || []);
    const routeCampus = routeCampuses.get(id(transportValue(row, 'routeId', 'assignedRouteId')));
    if (routeCampus) owners.add(routeCampus);
    if (explicit == null && (owners.size === 0 || owners.has(campus))) return true;
    return owners.has(campus);
  });

  const vehicleIds = ids(vehicles, 'vehicleId', 'id');

  const staff = records.staff.filter((row) => {
    if (row?.isGlobal || row?.employmentScope === 'global' || row?.scope === 'Global') return true;
    const assignments = transportValue(row, 'assignedCampuses', 'staffCampusAssignments');
    if (Array.isArray(assignments) && assignments.length) return assignments.some((assignment) =>
      assignment.isActive !== false && !['Inactive', 'Transferred'].includes(assignment.status)
      && id(transportValue(assignment, 'campusId', 'id')) === campus);
    const campusIds = transportValue(row, 'assignedCampusIds');
    if (Array.isArray(campusIds) && campusIds.length) return campusIds.some((value) => id(value) === campus);
    if (row?.campusBoardAssignmentsJson) {
      try {
        const parsed = typeof row.campusBoardAssignmentsJson === 'string' ? JSON.parse(row.campusBoardAssignmentsJson) : row.campusBoardAssignmentsJson;
        if (Array.isArray(parsed) && parsed.some((a) => id(a?.campusId ?? a?.id) === campus)) return true;
      } catch {
        // Ignore malformed optional assignment metadata and use campus fields below.
      }
    }
    const campusesArr = transportValue(row, 'campuses');
    if (Array.isArray(campusesArr) && campusesArr.length) {
      return campusesArr.some((c) => id(typeof c === 'object' ? transportValue(c, 'campusId', 'id') : c) === campus);
    }
    return exactCampus(row) || compatible(row, ['campusId']);
  });

  const staffIds = ids(staff, 'staffId', 'id', 'facultyId'), employees = ids(staff, 'employeeId');
  const drivers = records.drivers.filter((row) => exactCampus(row) || (contains(staffIds, row, 'staffId') || contains(employees, row, 'employeeId')));
  const attendants = records.attendants.filter((row) => exactCampus(row) || (contains(staffIds, row, 'staffId') || contains(employees, row, 'employeeId')));
  const pickups = records.pickups.filter((row) => exactCampus(row) || (routeIds.size > 0 && contains(routeIds, row, 'routeId')));

  // Assignments, trips, maintenance, and student transport MUST strictly belong to this campus's routes or vehicles.
  // If the campus has 0 routes and 0 vehicles, they MUST be empty, never leaking other campuses' data.
  const hasFleet = routeIds.size > 0 || vehicleIds.size > 0;

  const assignments = hasFleet
    ? records.assignments.filter((row) => (routeIds.has(id(transportValue(row, 'routeId'))) || vehicleIds.has(id(transportValue(row, 'vehicleId')))))
    : [];

  const trips = hasFleet
    ? records.trips.filter((row) => (routeIds.has(id(transportValue(row, 'routeId'))) || vehicleIds.has(id(transportValue(row, 'vehicleId')))))
    : [];

  const maintenance = vehicleIds.size > 0
    ? records.maintenance.filter((row) => vehicleIds.has(id(transportValue(row, 'vehicleId'))))
    : [];

  const studentAssignments = hasFleet
    ? (records.studentAssignments || []).filter((row) => {
        const rowCampus = id(transportValue(row, 'campusId'));
        if (rowCampus && rowCampus === campus) return true;
        const rowRoute = id(transportValue(row, 'routeId'));
        return rowRoute && routeIds.has(rowRoute);
      }).map((row) => ({
        ...row,
        studentName: transportValue(row, 'studentName') || '',
        admissionNo: transportValue(row, 'admissionNo', 'admissionNumber') || '',
      }))
    : [];

  const students = (records.students || []).filter((row) => {
    const status = transportValue(row, "status", "studentStatus", "isActive");
    const active = status == null || status === true || status === 1 || ["active", "enrolled", "current"].includes(String(status).trim().toLowerCase());
    const rowCampus = transportValue(row, "campusId", "campusID");
    const rowBoard = transportValue(row, "boardId", "boardID");
    const rowYear = transportValue(row, "academicYearId", "yearId");
    return active
      && (!rowCampus || id(rowCampus) === campus)
      && (!context.boardId || !rowBoard || id(rowBoard) === id(context.boardId))
      && (!context.academicYearId || !rowYear || id(rowYear) === id(context.academicYearId));
  });

  return {
    routes,
    vehicles,
    staff,
    drivers,
    attendants,
    pickups,
    assignments,
    students,
    studentAssignments,
    trips,
    gps: records.gps.filter((row) => exactCampus(row)),
    maintenance,
  };
}

export async function getAllTransportPages(client, url, params = {}, signal) {
  const all = []; let previous = '';
  const pageSize = Number(params.PageSize) || 100;
  for (let page = 1; page <= 1000; page++) {
    if (signal?.aborted) throw new DOMException('Transport request cancelled.', 'AbortError');
    const response = await client.get(url, { params: { ...params, PageNumber: page, PageSize: pageSize }, signal });
    if (signal?.aborted) throw new DOMException('Transport request cancelled.', 'AbortError');
    let data = response.data;
    if (data?.success === false) throw new Error(data.message || 'Transport request failed.');
    for (let depth = 0; depth < 5 && data?.data && !Array.isArray(data); depth++) data = data.data;
    const batch = Array.isArray(data) ? data : data?.items ?? data?.Items ?? data?.records ?? data?.Records;
    if (!Array.isArray(batch)) throw new Error('The server returned an invalid transport list.');
    const fingerprint = JSON.stringify(batch);
    if (batch.length && fingerprint === previous) throw new Error('The server repeated a transport page.');
    all.push(...batch);
    const total = data?.totalCount ?? data?.TotalCount ?? data?.total ?? response.data?.totalCount;
    const totalPages = data?.totalPages ?? data?.TotalPages ?? response.data?.totalPages;
    const hasNextPage = data?.hasNextPage ?? data?.HasNextPage ?? response.data?.hasNextPage ?? response.data?.HasNextPage;
    const hasMorePages = hasNextPage != null
      ? Boolean(hasNextPage)
      : totalPages != null
        ? page < Number(totalPages)
        : batch.length > 0 && (total != null ? all.length < Number(total) : batch.length >= pageSize);

    if (hasMorePages && batch.length > 0) previous = fingerprint;
    if (hasMorePages && batch.length === 0) {
      previous = '';
      continue;
    }

    if (!hasMorePages || !batch.length) {
      // Preserve any rows fetched when the backend's totals exceed the actual
      // rows it returned, while still following explicit next-page metadata.
      if (total != null && all.length < Number(total)) {
        return { ...response, data: all, paginationIncomplete: true, reportedTotal: Number(total) };
      }
      return { ...response, data: all };
    }
  }
  throw new Error('Transport data exceeds the supported pagination limit.');
}

export function scopeTransportReport(tab, rows, records, filters = {}) {
  if (!Array.isArray(rows)) return [];
  return rows;
}
