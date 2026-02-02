import fs from "node:fs";
import Papa from "papaparse";
import { sendSlackMessage } from "./slack.js";
import { updateJob } from "./jobStore.js";
import { getISOWeek, getMonth, getYear } from "./weekInsights.js";

const REQUIRED_COLUMNS = [
  "patient_id",
  "event_type",
  "event_date",
  "department",
  "provider",
  "notes",
];

const VALID_EVENT_TYPES = [
  "admission",
  "discharge",
  "procedure",
  "lab_result",
  "consult",
  "transfer",
  "followup",
];

function validateHeaderFields(fields) {
  if (!fields || fields.length === 0) {
    return "No header row found";
  }

  const normalizedFields = fields.map((f) => f?.trim()?.toLowerCase() || "");
  const missing = REQUIRED_COLUMNS.filter(
    (col) => !normalizedFields.includes(col.toLowerCase()),
  );

  if (missing.length > 0) {
    return `Missing required columns: ${missing.join(", ")}`;
  }

  return null;
}

function isValidISODate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return false;

  // Check ISO format first (YYYY-MM-DD)
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoRegex.test(dateStr)) return false;

  const date = new Date(dateStr);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().startsWith(dateStr)
  );
}

function validateRow(row, rowNumber) {
  const errors = [];

  if (!row.patient_id || row.patient_id.trim() === "") {
    errors.push("Missing patient_id");
  }

  if (
    !row.event_type ||
    !VALID_EVENT_TYPES.includes(row.event_type.toLowerCase().trim())
  ) {
    errors.push("Invalid or missing event_type");
  }

  if (!row.event_date || !isValidISODate(row.event_date)) {
    errors.push("Invalid event_date format (use YYYY-MM-DD)");
  }

  if (!row.department || row.department.trim() === "") {
    errors.push("Missing department");
  }

  if (!row.provider || row.provider.trim() === "") {
    errors.push("Missing provider");
  }

  return {
    isValid: errors.length === 0,
    errors,
    rowNumber,
  };
}

//  HELPER FUNCTIONS (keep your existing ones)

function buildSummary(aggregates) {
  const sortedWeeks = Object.keys(aggregates.weekly || {})
    .map((w) => Number.parseInt(w, 10))
    .sort((a, b) => a - b)
    .slice(-8); // Last 8 weeks only

  let summary = `📊 Top Trends (${sortedWeeks.length} weeks):\n`;

  sortedWeeks.forEach((w, i) => {
    const current = aggregates.weekly?.[w] || 0;
    const prev = i > 0 ? aggregates.weekly?.[sortedWeeks[i - 1]] || 0 : 0;
    const change =
      prev > 0 ? (((current - prev) / prev) * 100).toFixed(1) : "N/A";
    summary += `Week ${w}: ${current} (${change}%)\n`;
  });

  return summary;
}

export async function processCSVStream(filePath, jobId) {
  let rowCount = 0;
  let validRows = 0;
  let validationErrors = 0;

  //  MULTI-TIMEFRAME AGGREGATES
  const aggregates = {
    weekly: {},
    monthly: {},
    yearly: {},
  };

  const lastUpdate = { time: Date.now() };
  let headersValidated = false;

  // Start job
  updateJob(jobId, {
    status: "processing",
    startedAt: new Date().toISOString(),
    message: "Validating CSV structure...",
  });

  await sendSlackMessage(` Started processing ${filePath}`);

  const stream = fs.createReadStream(filePath);

  return new Promise((resolve, reject) => {
    Papa.parse(stream, {
      header: true,
      skipEmptyLines: true,
      trimHeaders: true,
      dynamicTyping: false,

      step: (result, parser) => {
        rowCount++;

        //  HEADER VALIDATION (first row only)
        if (!headersValidated && result.meta?.fields) {
          const headerError = validateHeaderFields(result.meta.fields);
          if (headerError) {
            updateJob(jobId, {
              status: "error",
              message: `CSV Header Error: ${headerError}`,
              rowsProcessed: 0,
              errors: 1,
            });
            sendSlackMessage(`❌ CSV Header Error: ${headerError}`);
            parser.abort();
            return;
          }
          headersValidated = true;
          updateJob(jobId, {
            message: "Headers validated. Processing rows...",
          });
        }

        // Skip header row and empty results
        if (rowCount === 1 || Object.keys(result.data).length === 0) {
          return;
        }

        //  ROW-LEVEL VALIDATION
        const validation = validateRow(result.data, rowCount);
        if (validation.isValid) {
          validRows++;

          try {
            const eventDate = new Date(result.data.event_date);

            // Weekly aggregation
            const week = getISOWeek(eventDate);
            aggregates.weekly[week] = (aggregates.weekly[week] || 0) + 1;

            // Monthly aggregation
            const month = getMonth(eventDate);
            aggregates.monthly[month] = (aggregates.monthly[month] || 0) + 1;

            // Yearly aggregation
            const year = getYear(eventDate);
            aggregates.yearly[year] = (aggregates.yearly[year] || 0) + 1;
          } catch (dateError) {
            validationErrors++;
          }
        } else {
          validationErrors++;
        }

        // Live progress updates
        const now = Date.now();
        if (now - lastUpdate.time > 1000) {
          const allAggregates = {
            weekly: Object.entries(aggregates.weekly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
            monthly: Object.entries(aggregates.monthly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
            yearly: Object.entries(aggregates.yearly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
          };

          updateJob(jobId, {
            rowsProcessed: rowCount,
            errors: validationErrors,
            validRows,
            message: `Processing… ${rowCount} rows (${validRows} valid, ${validationErrors} errors)`,
            aggregates: allAggregates,
          });

          sendSlackMessage(
            `📊 Live Update: ${rowCount} rows processed (${validRows} valid, ${validationErrors} errors)`,
          );

          lastUpdate.time = now;
        }
      },

      complete: async () => {
        // Final validation check
        if (rowCount === 0) {
          updateJob(jobId, {
            status: "error",
            message: "No rows found in CSV file.",
            rowsProcessed: 0,
            errors: 1,
          });
          await sendSlackMessage("❌ No rows found in CSV file.");
          return resolve();
        }

        if (validRows === 0) {
          updateJob(jobId, {
            status: "error",
            message: "No valid rows found. Check your CSV format.",
            rowsProcessed: rowCount,
            errors: validationErrors,
          });
          await sendSlackMessage("❌ No valid rows found after validation.");
          return resolve();
        }
        try {
          // Build final summary
          const summary = buildSummary(aggregates);

          const finalAggregates = {
            weekly: Object.entries(aggregates.weekly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
            monthly: Object.entries(aggregates.monthly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
            yearly: Object.entries(aggregates.yearly)
              .map(([period, count]) => ({ period: Number(period), count }))
              .sort((a, b) => a.period - b.period),
          };

          await sendSlackMessage(
            ` Processing complete!\n` +
              `📈 ${rowCount} total rows | ${validRows} valid | ${validationErrors} errors\n` +
              `${summary}`,
          );

          updateJob(jobId, {
            status: "finished",
            rowsProcessed: rowCount,
            errors: validationErrors,
            validRows,
            finishedAt: new Date().toISOString(),
            message: `Completed: ${validRows}/${rowCount} rows valid (${((validRows / rowCount) * 100).toFixed(1)}%)`,
            aggregates: finalAggregates,
          });

          // Delete File (after processing)
          fs.unlinkSync(filePath);

          resolve({ validRows, totalRows: rowCount, errors: validationErrors });
        } catch (unlinkError) {
          console.error(` Failed to delete ${filePath}:`, unlinkError);
          resolve({ validRows, totalRows: rowCount, errors: validationErrors });
        }
      },

      error: async (error) => {
        const errorMsg = `Stream error: ${error.message}`;
        updateJob(jobId, {
          status: "error",
          message: errorMsg,
          rowsProcessed: rowCount,
          errors: 1,
        });
        await sendSlackMessage(`❌ ${errorMsg}`);
        reject(error);
      },
    });
  });
}
