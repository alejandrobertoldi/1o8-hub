import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { hasHoursReportsAccess } from "@/lib/roles";
import { isValidDateString } from "@/lib/hours/validation";
import { adminExportEntries } from "@/lib/hours/analytics-queries";
import { hoursTeamScope, withinScope } from "@/lib/hours/team-scope";
import {
  adminHoursExportFilename,
  generateAdminHoursXlsx,
  toAdminHoursExportEntry,
} from "@/lib/hours/export";
import { driveClient, sharedDriveId } from "@/lib/drive-client";
import { teamWhoLogsTime } from "@/lib/hours/team-loggers";

export const runtime = "nodejs";
export const maxDuration = 60;

// Team-wide sheets aren't tied to one client, so they live in one shared-drive folder.
const SHEETS_FOLDER_NAME = "1o8_Hours_Exports";

type Filters = {
  from: string;
  to: string;
  userIds?: string[];
  clientIdCodes: string[];
  categories: string[];
};

/** Admin gate + filter parsing shared by the download and the Sheets save. */
async function authorizeAndParse(req: NextRequest): Promise<Filters | NextResponse> {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasHoursReportsAccess(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  if (!from || !to || !isValidDateString(from) || !isValidDateString(to)) {
    return NextResponse.json(
      { error: "from and to are required (YYYY-MM-DD)" },
      { status: 400 }
    );
  }
  if (from > to) {
    return NextResponse.json(
      { error: "from must be on or before to" },
      { status: 400 }
    );
  }

  return {
    from,
    to,
    // Admins export only their team (owners / super admins: anyone).
    userIds: withinScope(await hoursTeamScope(session.user), sp.getAll("userId")),
    clientIdCodes: sp.getAll("client"),
    categories: sp.getAll("category"),
  };
}

/** The people listed with 0 h when they logged nothing: only with no client or department filter. */
async function teamFor(f: Filters) {
  if (f.clientIdCodes.length || f.categories.length) return [];
  return teamWhoLogsTime(f.userIds);
}

async function loadEntries(f: Filters) {
  const rows = await adminExportEntries(f);
  return rows.map(toAdminHoursExportEntry);
}

async function resolveSheetsFolder(): Promise<string> {
  const root = sharedDriveId();
  const existing = await driveClient.findChildFolder(root, SHEETS_FOLDER_NAME);
  if (existing) return existing.id;
  const created = await driveClient.createFolder(SHEETS_FOLDER_NAME, root);
  return created.id;
}

/** Download the filtered team hours as .xlsx. */
export async function GET(req: NextRequest) {
  const parsed = await authorizeAndParse(req);
  if (parsed instanceof NextResponse) return parsed;

  const [entries, team] = await Promise.all([loadEntries(parsed), teamFor(parsed)]);
  const buffer = generateAdminHoursXlsx(entries, team);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${adminHoursExportFilename(parsed.from, parsed.to)}"`,
    },
  });
}

/** Save the filtered team hours as a Google Sheet in the shared drive. */
export async function POST(req: NextRequest) {
  const parsed = await authorizeAndParse(req);
  if (parsed instanceof NextResponse) return parsed;

  if (!process.env.GOOGLE_SHARED_DRIVE_ID?.trim()) {
    return NextResponse.json(
      {
        error:
          "Saving to Google Sheets isn't set up yet: the hub needs access to the 1o8 Team Drive. Use Export (Excel) for now; it has the same data plus a By person sheet.",
      },
      { status: 503 },
    );
  }
  const [entries, team] = await Promise.all([loadEntries(parsed), teamFor(parsed)]);
  if (entries.length === 0) {
    return NextResponse.json({ error: "No hours match the current filters" }, { status: 400 });
  }

  let folderId: string;
  try {
    folderId = await resolveSheetsFolder();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to locate the 1o8_Hours_Exports Drive folder" },
      { status: 500 }
    );
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const sheetName = `${adminHoursExportFilename(parsed.from, parsed.to).replace(/\.xlsx$/, "")}_${stamp}`;
  const driveFile = await driveClient.uploadAsSheet(sheetName, folderId, generateAdminHoursXlsx(entries, team));

  return NextResponse.json({
    fileId: driveFile.id,
    sheetUrl: `https://docs.google.com/spreadsheets/d/${driveFile.id}/edit`,
    folderId,
    count: entries.length,
    name: driveFile.name,
  });
}
