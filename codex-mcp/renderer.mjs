import { exportMaintenanceReport } from "../src/features/maintenance/report";
import { exportWarehouseReport } from "../src/features/maintenance/warehouseReport";

export async function render({ devices, events, kind, title }) {
  if (kind === "timeline" || kind === "summary") {
    await exportMaintenanceReport(devices, { events, includeTimeline: kind === "timeline" });
  } else {
    await exportWarehouseReport(devices, kind === "custom" ? { customTitle: title } : kind);
  }
}
