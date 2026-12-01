import { useEffect, useState } from "react";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { getHostelBlocks, getRoomTypes } from "@/api/hostelApi.js";
import { SkeletonTable } from "@/shared/components/Ui.jsx";
import { feeStatusTone, formatCurrency, formatDate } from "@/data/feeManagementData.js";
import "@/modules/admin/AdminFees/FeeManagementPage.css";
import "@/cms.css";
import "../AdminAdmissions/StudentAdmissionPage.css";

const COURSE_PAYMENT_PLANS = ["Full Payment", "Installment Payment"];

const getObject = (payload) => {
  const data = payload?.data ?? payload?.Data ?? payload;
  if (data?.data && !Array.isArray(data.data)) return data.data;
  if (data?.Data && !Array.isArray(data.Data)) return data.Data;
  if (data && !Array.isArray(data)) return data;
  return {};
};

const read = (item, ...keys) => {
  const key = keys.find(
    (candidate) =>
      item?.[candidate] !== undefined && item?.[candidate] !== null && item?.[candidate] !== "",
  );
  return key ? item[key] : undefined;
};

const isSchemaPlaceholder = (value) => {
  if (typeof value !== "string") return false;
  return ["string", "number", "integer", "object", "array", "boolean"].includes(
    value.trim().toLowerCase(),
  );
};

const readText = (item, ...keys) => {
  const value = read(item, ...keys);
  if (value === undefined || value === null || value === "" || isSchemaPlaceholder(value))
    return "";
  if (typeof value === "object") return "";
  return String(value);
};

const readNumber = (item, ...keys) => {
  const value = read(item, ...keys);
  if (value === undefined || value === null || value === "" || isSchemaPlaceholder(value))
    return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
};

const getFeeTypeName = (item) => {
  const directName = readText(
    item,
    "feeTypeName",
    "FeeTypeName",
    "feeName",
    "FeeName",
    "name",
    "Name",
    "displayName",
    "DisplayName",
    "label",
    "Label",
  );
  if (directName) return directName;

  const feeType = read(item, "feeType", "FeeType", "type", "Type");
  if (typeof feeType === "string") return isSchemaPlaceholder(feeType) ? "" : feeType;
  if (!feeType || typeof feeType !== "object") return "";

  return readText(
    feeType,
    "feeTypeName",
    "FeeTypeName",
    "name",
    "Name",
    "displayName",
    "DisplayName",
    "label",
    "Label",
    "title",
    "Title",
  );
};

const getNestedRows = (item, ...keys) => {
  const value = read(item, ...keys);
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.$values)) return value.$values;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.Data)) return value.Data;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.Items)) return value.Items;
  return [];
};

const feeTypeIdentity = (item) => {
  const feeType = read(item, "feeType", "FeeType", "type", "Type");
  return [
    getFeeTypeName(item),
    readText(item, "feeTypeCode", "FeeTypeCode", "code", "Code"),
    readText(feeType, "feeTypeCode", "FeeTypeCode", "code", "Code"),
  ]
    .join(" ")
    .toLowerCase();
};

const isFacilityFeeItem = (item) => {
  const identity = feeTypeIdentity(item);
  return identity.includes("hostel") || identity.includes("transport");
};

const normalizeCoursePaymentPlan = (source, hasInstallments = false) => {
  const value =
    typeof source === "object" && source !== null
      ? read(
          source,
          "planName",
          "PlanName",
          "name",
          "Name",
          "paymentPlanName",
          "PaymentPlanName",
          "paymentPlan",
          "PaymentPlan",
        )
      : source;
  const text = typeof value === "object" ? "" : String(value || "").trim();
  const normalized = text.toLowerCase();
  if (normalized.includes("installment") || normalized.includes("schedule"))
    return "Installment Payment";
  if (normalized.includes("full")) return "Full Payment";
  if (COURSE_PAYMENT_PLANS.includes(text)) return text;
  return hasInstallments ? "Installment Payment" : "";
};

const persistedFeeSources = (payload) => {
  const root = getObject(payload);
  return [
    root,
    read(
      root,
      "studentFee",
      "StudentFee",
      "feeDetails",
      "FeeDetails",
      "feeAccount",
      "FeeAccount",
      "admissionFeeSelection",
      "AdmissionFeeSelection",
      "feeSelection",
      "FeeSelection",
      "assignment",
      "Assignment",
    ),
  ].filter((source) => source && typeof source === "object");
};

const STUDENT_FEE_COMPONENT_KEYS = [
  "feeItems",
  "FeeItems",
  "selectedFeeItems",
  "SelectedFeeItems",
  "admissionFeeItems",
  "AdmissionFeeItems",
  "selectedFeeComponents",
  "SelectedFeeComponents",
  "selectedComponents",
  "SelectedComponents",
  "selectedFeeStructureComponents",
  "SelectedFeeStructureComponents",
  "feeBreakdown",
  "FeeBreakdown",
  "breakdown",
  "Breakdown",
  "lineItems",
  "LineItems",
  "feeDetails",
  "FeeDetails",
  "feeComponents",
  "FeeComponents",
  "components",
  "Components",
];
const STUDENT_FEE_SCHEDULE_KEYS = [
  "installments",
  "Installments",
  "schedules",
  "Schedules",
  "scheduledFees",
  "ScheduledFees",
  "courseSchedules",
  "CourseSchedules",
  "feeSchedules",
  "FeeSchedules",
  "paymentSchedules",
  "PaymentSchedules",
];

const componentKeys = [...STUDENT_FEE_COMPONENT_KEYS, "items", "Items"];
const scheduleKeys = STUDENT_FEE_SCHEDULE_KEYS;
const money = (row, ...keys) => {
  const amount = readNumber(row, ...keys);
  return amount === null ? "—" : formatCurrency(amount);
};
const amountColumns = [
  [
    "Original Amount",
    [
      "originalAmount",
      "OriginalAmount",
      "amount",
      "Amount",
      "feeAmount",
      "FeeAmount",
      "totalAmount",
      "TotalAmount",
      "baseAmount",
      "BaseAmount",
    ],
  ],
  [
    "Concession",
    [
      "concessionAmount",
      "ConcessionAmount",
      "discountAmount",
      "DiscountAmount",
      "concession",
      "Concession",
      "discount",
      "Discount",
      "scholarshipAmount",
      "ScholarshipAmount",
    ],
  ],
  [
    "Payable Amount",
    [
      "payableAmount",
      "PayableAmount",
      "netPayable",
      "NetPayable",
      "netAmount",
      "NetAmount",
      "payable",
      "Payable",
      "finalAmount",
      "FinalAmount",
    ],
  ],
  [
    "Paid Amount",
    [
      "paidAmount",
      "PaidAmount",
      "amountPaid",
      "AmountPaid",
      "totalPaid",
      "TotalPaid",
      "paid",
      "Paid",
    ],
  ],
  [
    "Balance",
    [
      "balanceAmount",
      "BalanceAmount",
      "remainingBalance",
      "RemainingBalance",
      "balance",
      "Balance",
      "outstandingBalance",
      "OutstandingBalance",
      "outstandingAmount",
      "OutstandingAmount",
      "dueAmount",
      "DueAmount",
      "pendingAmount",
      "PendingAmount",
    ],
  ],
];
const status = (row) => readText(row, "paymentStatus", "PaymentStatus", "status", "Status") || "—";

const getScheduleLabel = (row, index) => {
  const direct = readText(
    row,
    "feeSchedule",
    "FeeSchedule",
    "label",
    "Label",
    "installmentName",
    "InstallmentName",
    "scheduleName",
    "ScheduleName",
    "name",
    "Name",
  );
  if (direct && !/^\d+$/.test(direct.trim())) return direct;
  const no =
    direct?.trim() ||
    readText(
      row,
      "installmentNumber",
      "InstallmentNumber",
      "installmentNo",
      "InstallmentNo",
      "scheduleNo",
      "ScheduleNo",
      "no",
      "No",
    ) ||
    String(index + 1);
  return `Installment ${no}`;
};

const resolveStatusTone = (statusValue) => {
  const norm = String(statusValue || "").trim().toLowerCase();
  if (["paid", "success", "completed", "active"].includes(norm)) return "cms-badge-active";
  if (["partiallypaid", "partial", "partially paid"].includes(norm)) return "cms-badge-info";
  if (["pending", "due", "unpaid"].includes(norm)) return "cms-badge-warn";
  if (["overdue", "failed", "cancelled"].includes(norm)) return "cms-badge-danger";
  return feeStatusTone(statusValue) || "cms-badge-inactive";
};

function StatusBadge({ status: statusValue }) {
  const val = String(statusValue || "").trim();
  if (!val || val === "—" || val === "-") return <span>—</span>;
  return <span className={`cms-badge ${resolveStatusTone(val)}`}>{val}</span>;
}
function ComponentsTable({ title, rows }) {
  if (!rows.length) return null;
  return (
    <section className="cms-fee-block">
      <h3>{title}</h3>
      <div className="cms-fee-scroll">
        <table className="cms-fee-table">
          <thead>
            <tr>
              <th>Fee Type</th>
              {amountColumns.map(([label]) => (
                <th className="num" key={label}>
                  {label}
                </th>
              ))}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <td>{getFeeTypeName(row) || "—"}</td>
                {amountColumns.map(([label, keys]) => (
                  <td className="num" key={label}>
                    {money(row, ...keys)}
                  </td>
                ))}
                <td>{status(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const facilityRows = (payload) => {
  const data = payload?.data ?? payload?.Data ?? payload;
  return Array.isArray(data)
    ? data
    : getNestedRows(data, "items", "Items", "$values", "data", "Data", "results", "Results");
};
const facilityActive = (row) =>
  ![false, 0, "false", "0", "inactive", "disabled"].includes(
    typeof (row.isActive ?? row.IsActive ?? row.status ?? row.Status) === "string"
      ? String(row.isActive ?? row.IsActive ?? row.status ?? row.Status).toLowerCase()
      : (row.isActive ?? row.IsActive ?? row.status ?? row.Status),
  );
const facilityMatches = (selected, ...candidates) =>
  Boolean(selected) &&
  candidates.some(
    (value) =>
      String(value ?? "")
        .trim()
        .toLowerCase() === String(selected).trim().toLowerCase(),
  );
async function loadFacilityFee(studentId) {
  const response = await apiClient.get(apiEndpoints.students.getById(studentId), {
    skipGlobalLoader: true,
  });
  const record = getObject(response.data);
  const nested = record.student ?? record.Student ?? record;
  const allocation = nested.allocation ?? nested.Allocation ?? nested.residentialAllocation ?? {};
  const transport = nested.transport ?? nested.Transport ?? nested.transportDetails ?? {};
  const hostel = nested.hostel ?? nested.Hostel ?? nested.hostelDetails ?? {};
  const sources = [nested, record, allocation, transport, hostel,
    nested.route ?? nested.Route ?? transport.route ?? transport.Route,
    nested.pickupPoint ?? nested.PickupPoint ?? transport.pickupPoint ?? transport.PickupPoint,
    nested.hostelBlock ?? nested.HostelBlock ?? hostel.block ?? hostel.Block,
    nested.hostelRoom ?? nested.HostelRoom ?? hostel.room ?? hostel.Room,
  ].filter((row) => row && typeof row === "object");
  const text = (...keys) => sources.map((row) => readText(row, ...keys)).find(Boolean) || "";
  const type = text(
    "studentType",
    "StudentType",
    "residentialType",
    "ResidentialType",
    "isResidential",
    "IsResidential",
  ).toLowerCase();
  if (["residential", "hostel", "hosteller", "true", "2"].includes(type)) {
    const [feeResult, blocksResult, typesResult] = await Promise.allSettled([
      apiClient.get(apiEndpoints.hostel.fees, { skipGlobalLoader: true }),
      getHostelBlocks(),
      getRoomTypes(),
    ]);
    const selectedValues = (...keys) => sources.flatMap((row) => keys.map((key) => readText(row, key))).filter((value) => value && value !== "0");
    const blockValues = selectedValues("hostelId", "HostelId", "hostelBlock", "HostelBlock", "hostelName", "HostelName", "hostelBlockName", "HostelBlockName");
    const roomValues = selectedValues("roomTypeId", "RoomTypeId", "hostelRoomTypeId", "HostelRoomTypeId", "hostelRoom", "HostelRoom", "roomTypeName", "RoomTypeName", "hostelRoomName", "HostelRoomName");
    const fee = facilityRows(feeResult.status === "fulfilled" ? feeResult.value.data : []).find(
      (row) =>
        facilityActive(row) &&
        blockValues.some((value) => facilityMatches(value, row.hostelId, row.HostelId, row.hostelName, row.HostelName)) &&
        roomValues.some((value) => facilityMatches(
          value,
          row.roomTypeId,
          row.RoomTypeId,
          row.roomTypeName,
          row.RoomTypeName,
          row.roomTypeSpecification,
          row.RoomTypeSpecification,
        )),
    );
    if (!fee) {
      const blocks = blocksResult.status === "fulfilled" ? facilityRows(blocksResult.value.data) : [];
      const blockRecord = blocks.find((row) => facilityActive(row) && blockValues.some((value) => facilityMatches(value, row.hostelId, row.HostelId, row.id, row.Id, row.hostelCode, row.HostelCode, row.code, row.hostelName, row.HostelName, row.name)));
      const blockRefs = blockRecord ? [readText(blockRecord, "hostelId", "HostelId", "id", "Id"), readText(blockRecord, "hostelCode", "HostelCode", "code", "Code"), readText(blockRecord, "hostelName", "HostelName", "name", "Name")].filter(Boolean) : [];
      const types = typesResult.status === "fulfilled" ? facilityRows(typesResult.value.data) : [];
      const category = types.find((row) => {
        if (!facilityActive(row) || !roomValues.some((value) => facilityMatches(value, row.roomTypeId, row.RoomTypeId, row.id, row.Id, row.roomTypeName, row.RoomTypeName, row.roomTypeSpecification, row.RoomTypeSpecification, row.name, row.Name))) return false;
        const mapping = read(row, "hostelIds", "HostelIds", "blockIds", "BlockIds", "hostelId", "HostelId", "blocks", "Blocks", "hostelBlocks", "HostelBlocks");
        const refs = (Array.isArray(mapping) ? mapping : String(mapping || "").split(",")).flatMap((entry) => entry && typeof entry === "object" ? [readText(entry, "hostelId", "HostelId", "id", "Id"), readText(entry, "hostelCode", "HostelCode", "code", "Code"), readText(entry, "hostelName", "HostelName", "name", "Name")] : [entry]);
        return refs.some((ref) => blockRefs.some((value) => facilityMatches(value, ref)));
      });
      const rawFee = read(category, "hostelFeeAmount", "HostelFeeAmount", "feeAmount", "FeeAmount", "fee", "Fee");
      const match = String(rawFee ?? "").trim().match(/^(?:₹|INR|Rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/\s*(mo|month|monthly|yr|year|yearly))?$/i);
      const amount = match ? Number(match[1].replace(/,/g, "")) : null;
      if (category && amount !== null && Number.isFinite(amount)) return { fee: {
        type: "Hostel Fee", amount,
        plan: readText(category, "feeFrequency", "FeeFrequency") || (/^(mo|month|monthly)$/i.test(match[2] || "") ? "Monthly" : /^(yr|year|yearly)$/i.test(match[2] || "") ? "Yearly" : "Configured Rate"),
        detail: [readText(blockRecord, "hostelName", "HostelName", "name", "Name"), readText(category, "roomTypeName", "RoomTypeName", "roomTypeSpecification", "RoomTypeSpecification", "name", "Name"), "Configured accommodation rate; payments and dues follow the student fee account."].filter(Boolean).join(" | "),
      } };
      if (feeResult.status === "rejected") throw feeResult.reason;
      return { error: "No hostel fee is configured for this student's hostel and room type." };
    }
    const amount = readNumber(fee, "hostelFeeAmount", "HostelFeeAmount", "feeAmount", "FeeAmount");
    const deposit = readNumber(fee, "securityDeposit", "SecurityDeposit");
    const total =
      readNumber(fee, "totalFee", "TotalFee") ||
      (amount !== null || deposit !== null ? (amount ?? 0) + (deposit ?? 0) : null);
    return {
      fee: {
        type: "Hostel Fee",
        amount: total,
        plan: readText(fee, "feeFrequency", "FeeFrequency") || "Monthly",
        detail: [
          readText(fee, "hostelName", "HostelName"),
          readText(fee, "roomTypeName", "RoomTypeName"),
          amount !== null ? "Hostel Fee: " + formatCurrency(amount) : "",
          deposit !== null ? "Security Deposit: " + formatCurrency(deposit) : "",
        ]
          .filter(Boolean)
          .join(" | "),
      },
    };
  }
  if (
    ![
      "non-residential",
      "non residential",
      "day scholar",
      "dayscholar",
      "false",
      "1",
      "0",
    ].includes(type) ||
    !["yes", "true", "1"].includes(
      text(
        "transportRequired",
        "TransportRequired",
        "isTransportRequired",
        "IsTransportRequired",
      ).toLowerCase(),
    )
  )
    return {};
  const campusId = text("campusId", "CampusId");
  const result = await apiClient.get(apiEndpoints.transport.pickupPoints, {
    params: { ...(campusId ? { CampusId: campusId } : {}), PageNumber: 1, PageSize: 1000 },
    skipGlobalLoader: true,
  });
  const pickup = text(
    "pickupPointId",
    "PickupPointId",
    "pickupPoint",
    "PickupPoint",
    "pickupPointName",
    "PickupPointName",
  );
  const route = text(
    "routeId",
    "RouteId",
    "busRouteId",
    "BusRouteId",
    "busRoute",
    "BusRoute",
    "routeName",
    "RouteName",
    "busRouteName",
    "BusRouteName",
  );
  let point = facilityRows(result.data).find(
    (row) =>
      facilityActive(row) &&
      facilityMatches(
        pickup,
        row.pickupPointId,
        row.PickupPointId,
        row.id,
        row.Id,
        row.stopName,
        row.StopName,
        row.pickupPointName,
        row.PickupPointName,
      ) &&
      (!route ||
        !(row.routeId ?? row.RouteId ?? row.routeName ?? row.RouteName) ||
        facilityMatches(route, row.routeId, row.RouteId, row.routeName, row.RouteName)),
  );
  // The list can contain lookup-only records; the detail endpoint includes the fare.
  const pickupId = readText(point, "pickupPointId", "PickupPointId", "id", "Id") ||
    text("pickupPointId", "PickupPointId");
  if (pickupId) {
    const detailResponse = await apiClient.get(apiEndpoints.transport.pickupPointById(pickupId), {
      skipGlobalLoader: true,
    });
    const detail = getObject(detailResponse.data);
    point = { ...point, ...(detail.pickupPoint ?? detail.PickupPoint ?? detail) };
  }
  if (!point)
    return { error: "No transport fee is configured for this student's route and pickup point." };
  const amount = readNumber(point, "monthlyFee", "MonthlyFee", "monthlyFare", "MonthlyFare", "fare", "Fare");
  if (amount === null)
    return { error: "No transport fare is configured for this student's assigned pickup point." };
  return {
    fee: {
      type: "Transport Fee",
      amount,
      plan: "Monthly",
      detail: readText(point, "stopName", "StopName", "pickupPointName", "PickupPointName"),
    },
  };
}

export default function StudentFeeTab({ student, compactContext = false, hideCourseFeeSchedule = false }) {
  const studentId = student.studentId;
  const [state, setState] = useState({ loading: true, payload: null, error: "" });
  const [retry, setRetry] = useState(0);
  const [facility, setFacility] = useState({ loading: true });
  useEffect(() => {
    let active = true;
    setFacility({ loading: true });
    loadFacilityFee(studentId)
      .then((result) => {
        if (active) setFacility(result);
      })
      .catch((error) => {
        if (active)
          setFacility({ error: getApiErrorMessage(error, "Unable to load facility fees.") });
      });
    return () => {
      active = false;
    };
  }, [studentId, retry]);
  useEffect(() => {
    let active = true;
    setState({ loading: true, payload: null, error: "" });
    apiClient
      .get(apiEndpoints.fee.studentFeeDetailsByStudent(studentId), { skipGlobalLoader: true })
      .then(({ data }) => {
        if (active) setState({ loading: false, payload: data, error: "" });
      })
      .catch((error) => {
        if (active)
          setState({
            loading: false,
            payload: null,
            error:
              error?.response?.status === 404
                ? ""
                : getApiErrorMessage(error, "Unable to load student fee details."),
          });
      });
    return () => {
      active = false;
    };
  }, [studentId, retry]);
  const sources = persistedFeeSources(state.payload);
  const account = Object.assign({}, ...sources.slice().reverse());
  const components =
    sources.map((source) => getNestedRows(source, ...componentKeys)).find((rows) => rows.length) ||
    [];
  const planSource =
    account.paymentPlan ??
    account.PaymentPlan ??
    account.planName ??
    account.PlanName ??
    account.paymentPlanName ??
    account.PaymentPlanName ??
    account.feePaymentPlan ??
    account.FeePaymentPlan ??
    account.plan ??
    account.Plan;
  const schedules =
    [planSource, ...sources]
      .map((source) => getNestedRows(source, ...scheduleKeys))
      .find((rows) => rows.length) || [];
  const plan = normalizeCoursePaymentPlan(planSource, schedules.length > 0);
  const scholarship =
    account.scholarship ??
    account.Scholarship ??
    account.concessionDetails ??
    account.ConcessionDetails ??
    account.concession ??
    account.Concession;
  const concession = {
    ...account,
    ...(scholarship && typeof scholarship === "object" ? scholarship : {}),
  };
  const scholarshipName = readText(
    concession,
    "scholarshipName",
    "ScholarshipName",
    "concessionName",
    "ConcessionName",
    "schemeName",
    "SchemeName",
  );
  const concessionAmount = readNumber(
    concession,
    "concessionAmount",
    "ConcessionAmount",
    "discountAmount",
    "DiscountAmount",
  );
  const componentAmount = (row) => readNumber(row, "originalAmount", "OriginalAmount", "amount", "Amount", "feeAmount", "FeeAmount", "totalAmount", "TotalAmount", "baseAmount", "BaseAmount") ?? 0;
  const sumComponents = (predicate) => components.filter(predicate).reduce((sum, row) => sum + componentAmount(row), 0);
  const admissionComponents = components.filter((row) => getFeeTypeName(row).toLowerCase().includes("admission"));
  const courseComponents = components.filter((row) => getFeeTypeName(row).toLowerCase().includes("course"));
  const facilityComponents = components.filter(isFacilityFeeItem);
  const admissionFee = readNumber(account, "admissionFee", "AdmissionFee") ?? sumComponents((row) => admissionComponents.includes(row));
  const courseFeeBeforeScholarship = readNumber(account, "courseFeeBeforeScholarship", "CourseFeeBeforeScholarship", "courseFee", "CourseFee", "courseFeeAmount", "CourseFeeAmount") ?? sumComponents((row) => courseComponents.includes(row));
  const feeConcession = concessionAmount ?? 0;
  const courseFeePayable = readNumber(account, "courseFeePayable", "CourseFeePayable") ?? Math.max(courseFeeBeforeScholarship - feeConcession, 0);
  const optionalFees = readNumber(account, "optionalFeesTotal", "OptionalFeesTotal", "optionalFees", "OptionalFees") ?? sumComponents((row) => !admissionComponents.includes(row) && !courseComponents.includes(row) && !isFacilityFeeItem(row));
  const facilityFees = sumComponents((row) => facilityComponents.includes(row)) || (!facilityComponents.length && facility.fee ? Number(facility.fee.amount || 0) : 0);
  const transportItem = facilityComponents.find((row) => feeTypeIdentity(row).includes("transport"));
  const transportFee = transportItem ? componentAmount(transportItem) : facility.fee?.type?.toLowerCase().includes("transport") ? Number(facility.fee.amount || 0) : 0;
  const transportDescription = transportItem ? readText(transportItem, "routeName", "RouteName", "pickupPointName", "PickupPointName", "stopName", "StopName") : facility.fee?.type?.toLowerCase().includes("transport") ? facility.fee.detail : "";
  const totalFeeCommitment = readNumber(account, "totalFeeCommitment", "TotalFeeCommitment", "totalPayable", "TotalPayable") ?? admissionFee + courseFeePayable + optionalFees + facilityFees;
  const amountPaidNow = readNumber(account, "amountPaidNow", "AmountPaidNow", "amountPaid", "AmountPaid", "paidAmount", "PaidAmount", "totalPaid", "TotalPaid") ?? 0;
  const futureScheduledCourseFee = schedules.reduce((sum, row) => {
    const amount = readNumber(row, "amount", "Amount", "installmentAmount", "InstallmentAmount", "scheduledAmount", "ScheduledAmount", "dueAmount", "DueAmount") ?? 0;
    const paid = readNumber(row, "paidAmount", "PaidAmount", "amountPaid", "AmountPaid", "totalPaid", "TotalPaid") ?? 0;
    const balance = readNumber(row, "balance", "Balance", "balanceAmount", "BalanceAmount", "remainingBalance", "RemainingBalance");
    return sum + Math.max(balance ?? amount - paid, 0);
  }, 0) || (plan === "Installment Payment" ? Math.max(courseFeePayable - amountPaidNow, 0) : 0);
  const remainingBalance = readNumber(account, "remainingBalance", "RemainingBalance", "balanceAmount", "BalanceAmount", "outstandingBalance", "OutstandingBalance", "balance", "Balance") ?? Math.max(totalFeeCommitment - amountPaidNow, 0);
  const hasAccount =
    components.length ||
    schedules.length ||
    readText(
      account,
      "studentFeeAssignmentId",
      "StudentFeeAssignmentId",
      "studentFeeId",
      "StudentFeeId",
      "feeAccountId",
      "FeeAccountId",
      "assignmentId",
      "AssignmentId",
    ) ||
    amountColumns.some(([, keys]) => readNumber(account, ...keys) !== null) ||
    readNumber(
      account,
      "totalPayable",
      "TotalPayable",
      "originalFee",
      "OriginalFee",
      "totalFee",
      "TotalFee",
    ) !== null;

  const nonFacilityComponents = components.filter((item) => !isFacilityFeeItem(item));
  const breakdownRows =
    nonFacilityComponents.length > 0
      ? nonFacilityComponents.map((item, index) => {
          const type =
            getFeeTypeName(item) ||
            readText(item, "feeType", "FeeType", "type", "Type", "name", "Name") ||
            `Fee Item ${index + 1}`;
          const amount =
            readNumber(
              item,
              "originalAmount",
              "OriginalAmount",
              "amount",
              "Amount",
              "feeAmount",
              "FeeAmount",
              "totalAmount",
              "TotalAmount",
              "baseAmount",
              "BaseAmount",
            ) ?? 0;
          const isCourse = type.toLowerCase().includes("course");
          const concessionText =
            readText(
              item,
              "concessionName",
              "ConcessionName",
              "scholarshipName",
              "ScholarshipName",
              "schemeName",
              "SchemeName",
            ) ||
            (isCourse && scholarshipName ? scholarshipName : "") ||
            "-";
          const discount =
            readNumber(
              item,
              "concessionAmount",
              "ConcessionAmount",
              "discountAmount",
              "DiscountAmount",
              "concession",
              "Concession",
              "discount",
              "Discount",
              "scholarshipAmount",
              "ScholarshipAmount",
            ) ?? (isCourse ? (concessionAmount ?? 0) : 0);
          const payable =
            readNumber(
              item,
              "payableAmount",
              "PayableAmount",
              "netPayable",
              "NetPayable",
              "netAmount",
              "NetAmount",
              "payable",
              "Payable",
              "finalAmount",
              "FinalAmount",
            ) ?? Math.max(amount - discount, 0);
          return {
            id: item.id || item.feeItemId || item.feeTypeId || index,
            type,
            amount,
            concessionName: concessionText,
            discount,
            payable,
          };
        })
      : [
          admissionFee > 0
            ? {
                id: "admission",
                type: "Admission",
                amount: admissionFee,
                concessionName: "-",
                discount: 0,
                payable: admissionFee,
              }
            : null,
          courseFeeBeforeScholarship > 0
            ? {
                id: "course",
                type: "Course Fee",
                amount: courseFeeBeforeScholarship,
                concessionName: scholarshipName || "-",
                discount: feeConcession,
                payable: courseFeePayable,
              }
            : null,
        ].filter(Boolean);

  const breakdownTotals = breakdownRows.reduce(
    (acc, row) => ({
      amount: acc.amount + (Number(row.amount) || 0),
      discount: acc.discount + (Number(row.discount) || 0),
      payable: acc.payable + (Number(row.payable) || 0),
    }),
    { amount: 0, discount: 0, payable: 0 },
  );

  const context = [
    ["Student", student.name],
    ["Admission No", student.admissionNo],
    ["Academic Year", student.academicYear],
    ["Board", readText(student, "boardName", "BoardName", "board")],
    ["Academic Level", student.level],
    ["Group", student.group],
    ["Program", student.programme],
    ["Section", student.section],
  ];
  return (
    <div
      className="cms-fee-step student-profile-fee"
      role="tabpanel"
      id="student-fee-panel"
      aria-labelledby="student-fee-tab"
    >
      {!compactContext && <div className="cms-fee-context">
        {context.map(([label, text]) => (
          <div className="cms-fee-context-item" key={label}>
            <span>{label}</span>
            <strong>
              {typeof text === "string" || typeof text === "number" ? text || "—" : "—"}
            </strong>
          </div>
        ))}
      </div>}
      {facility.loading ? (
        <SkeletonTable columns={4} rows={1} />
      ) : facility.error ? (
        <section className="cms-fee-block" role="alert">
          <p>{facility.error}</p>
          <button
            type="button"
            className="cms-btn cms-btn-secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </section>
      ) : facility.fee &&
        !components.some(
          (row) =>
            isFacilityFeeItem(row) &&
            getFeeTypeName(row)
              .toLowerCase()
              .includes(facility.fee.type.toLowerCase().split(" ")[0]),
        ) ? (
        <section className="cms-fee-block">
          <h3>Applicable Facility Fees</h3>
          <div className="cms-fee-scroll">
            <table className="cms-fee-table student-profile-facility-table">
              <thead>
                <tr>
                  <th>Fee Type</th>
                  <th>Plan</th>
                  <th>Details</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{facility.fee.type}</td>
                  <td>{facility.fee.plan}</td>
                  <td>{compactContext ? (facility.fee.detail || "?").split(" | ").map((line, index) => <div className="student-profile-facility-detail" key={index}>{line}</div>) : facility.fee.detail || "?"}</td>
                  <td className="num">
                    {facility.fee.amount === null ? "?" : formatCurrency(facility.fee.amount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {state.loading ? (
        <SkeletonTable columns={7} rows={4} />
      ) : state.error ? (
        <section className="cms-fee-block" role="alert">
          <p>{state.error}</p>
          <button
            className="cms-btn cms-btn-secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </section>
      ) : !hasAccount ? (
        <section className="cms-fee-block">
          <p className="cms-fee-empty">No fee details are assigned to this student.</p>
        </section>
      ) : (
        <>
          <section className="cms-fee-block">
            <h3>Applicable Fee Breakdown</h3>
            <div className="cms-table-wrap cms-fee-scroll">
              <table className="cms-table cms-fee-table cms-fee-breakdown-table">
                <colgroup>
                  <col className="cms-fee-breakdown-type-col" />
                  <col className="cms-fee-breakdown-money-col" />
                  <col className="cms-fee-breakdown-concession-col" />
                  <col className="cms-fee-breakdown-money-col" />
                  <col className="cms-fee-breakdown-money-col" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Fee Type</th>
                    <th className="num">Amount</th>
                    <th>Concession / Scheme</th>
                    <th className="num">Discount</th>
                    <th className="num">Payable</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdownRows.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.type}</strong></td>
                      <td className="num">{formatCurrency(item.amount)}</td>
                      <td>{item.concessionName || "-"}</td>
                      <td className="num">{formatCurrency(item.discount)}</td>
                      <td className="num"><strong>{formatCurrency(item.payable)}</strong></td>
                    </tr>
                  ))}
                  {!breakdownRows.length ? (
                    <tr>
                      <td colSpan={5} className="cms-fee-empty-row">
                        No saved fee breakdown was returned for this account.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
                <tfoot>
                  <tr>
                    <td><strong>Total Fee</strong></td>
                    <td className="num"><strong>{formatCurrency(breakdownTotals.amount)}</strong></td>
                    <td />
                    <td className="num"><strong>{formatCurrency(breakdownTotals.discount)}</strong></td>
                    <td className="num"><strong>{formatCurrency(breakdownTotals.payable)}</strong></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
          <ComponentsTable
            title="Applicable Facility Fees"
            rows={components.filter(isFacilityFeeItem)}
          />
          {scholarshipName ||
          concessionAmount > 0 ||
          readText(concession, "discountType", "DiscountType") ? (
            <section className="cms-fee-block">
              <h3>Scholarship / Concession</h3>
              <div className="cms-fee-kv-grid">
                <div>
                  <span>Name</span>
                  <strong>{scholarshipName || "—"}</strong>
                </div>
                <div>
                  <span>Discount Type</span>
                  <strong>{readText(concession, "discountType", "DiscountType") || "—"}</strong>
                </div>
                <div>
                  <span>Discount Value</span>
                  <strong>
                    {readText(concession, "discountType", "DiscountType")
                      .toLowerCase()
                      .includes("percent")
                      ? `${readNumber(concession, "discountValue", "DiscountValue") ?? "—"}%`
                      : money(concession, "discountValue", "DiscountValue")}
                  </strong>
                </div>
                <div>
                  <span>Concession Amount</span>
                  <strong>
                    {money(
                      concession,
                      "concessionAmount",
                      "ConcessionAmount",
                      "discountAmount",
                      "DiscountAmount",
                    )}
                  </strong>
                </div>
                <div>
                  <span>Fee After Concession</span>
                  <strong>
                    {money(
                      account,
                      "payableAmount",
                      "PayableAmount",
                      "netPayable",
                      "NetPayable",
                      "totalPayable",
                      "TotalPayable",
                    )}
                  </strong>
                </div>
              </div>
            </section>
          ) : null}
          {!hideCourseFeeSchedule && plan === "Installment Payment" && schedules.length > 0 ? (
            <section className="cms-fee-block">
              <h3>Course Fee Schedule</h3>
              <div className="cms-table-wrap cms-fee-scroll">
                <table className="cms-table cms-fee-table student-profile-fee-schedule">
                  <colgroup>
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "15%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Fee Schedule</th>
                      <th>Due Date</th>
                      <th className="num">Amount</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedules.map((row, index) => {
                      const scheduleAmount =
                        readNumber(
                          row,
                          "amount",
                          "Amount",
                          "installmentAmount",
                          "InstallmentAmount",
                          "scheduledAmount",
                          "ScheduledAmount",
                          "dueAmount",
                          "DueAmount",
                        ) ?? 0;
                      const schedulePaid =
                        readNumber(
                          row,
                          "paidAmount",
                          "PaidAmount",
                          "amountPaid",
                          "AmountPaid",
                          "totalPaid",
                          "TotalPaid",
                          "paid",
                          "Paid",
                        ) ?? 0;
                      const rawBalance = readNumber(
                        row,
                        "balanceAmount",
                        "BalanceAmount",
                        "remainingBalance",
                        "RemainingBalance",
                        "balance",
                        "Balance",
                        "outstandingBalance",
                        "OutstandingBalance",
                        "dueAmount",
                        "DueAmount",
                        "pendingAmount",
                        "PendingAmount",
                      );
                      const scheduleBalance =
                        rawBalance !== null
                          ? rawBalance
                          : Math.max(scheduleAmount - schedulePaid, 0);
                      const rawStatus = readText(
                        row,
                        "paymentStatus",
                        "PaymentStatus",
                        "status",
                        "Status",
                      );
                      const scheduleStatus =
                        rawStatus ||
                        (scheduleBalance <= 0 && scheduleAmount > 0
                          ? "Paid"
                          : schedulePaid > 0
                          ? "PartiallyPaid"
                          : "Pending");

                      return (
                        <tr key={index}>
                          <td>
                            <strong>{getScheduleLabel(row, index)}</strong>
                          </td>
                          <td>
                            {formatDate(readText(row, "dueDate", "DueDate", "date", "Date")) || "—"}
                          </td>
                          <td className="num">{formatCurrency(scheduleAmount)}</td>
                          <td className="num">{formatCurrency(schedulePaid)}</td>
                          <td className="num">{formatCurrency(scheduleBalance)}</td>
                          <td>
                            <StatusBadge status={scheduleStatus} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
          <section className="cms-fee-block">
            <h3>Final Fee Summary</h3>
            <div className="cms-fee-summary">
              <div><span>Admission Fee</span><strong>{formatCurrency(admissionFee)}</strong></div>
              <div><span>Course Fee Before Scholarship</span><strong>{formatCurrency(courseFeeBeforeScholarship)}</strong></div>
              <div><span>Scholarship / Concession</span><strong>{formatCurrency(-feeConcession)}</strong></div>
              <div><span>Course Fee Payable</span><strong>{formatCurrency(courseFeePayable)}</strong></div>
              <div><span>Optional Selected Fees</span><strong>{formatCurrency(optionalFees)}</strong></div>
              {transportFee > 0 ? <div><span>Transport Fee{transportDescription ? ` (${transportDescription})` : ""}</span><strong>{formatCurrency(transportFee)}</strong></div> : null}
              <div className="is-total"><span>Total Fee Commitment</span><strong>{formatCurrency(totalFeeCommitment)}</strong></div>
              <div><span>Amount Paid Now</span><strong>{formatCurrency(amountPaidNow)}</strong></div>
              <div><span>Future Scheduled Course Fee</span><strong>{formatCurrency(futureScheduledCourseFee)}</strong></div>
              <div className="is-total"><span>Remaining Balance</span><strong>{formatCurrency(remainingBalance)}</strong></div>
              <div><span>Payment Plan</span><strong>{plan === "Full Payment" ? "Full Course Payment" : plan === "Installment Payment" ? "Course Fee Schedule" : "Not provided"}</strong></div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
