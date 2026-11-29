import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import {
  createSessionForActivityCore,
  getPlatformStatsCore,
  getSessionDivisionsCore,
  listWorkshopsCore,
  quickCreateWorkshopCore,
  registerParticipantsCore,
  updateSessionDocumentCore,
} from "@/lib/automation/operations";
import type {
  DocParticipantSource,
  ReportStatus,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";

export const dynamic = "force-dynamic";

const PROTOCOL_VERSION = "2025-03-26";
const SERVER_INFO = {
  name: "end-and-beginning-platform",
  version: "1.0.0",
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, Mcp-Session-Id",
};

const MCP_TOOLS = [
  {
    name: "list_workshops",
    description:
      "List recent workshops, courses, and events along with their sessions, registration counts, external registration links, and report status.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of activities to return (1-50, default 20).",
        },
      },
    },
  },
  {
    name: "create_workshop_quick",
    description:
      "Create a complete workshop/course + its first session + an isolated external registration link in one step.",
    inputSchema: {
      type: "object",
      required: ["title", "startsAt"],
      properties: {
        title: { type: "string", description: "Workshop or activity title." },
        startsAt: {
          type: "string",
          description: "ISO-8601 start datetime (e.g. '2026-12-05T14:00:00+02:00').",
        },
        endsAt: {
          type: "string",
          description: "Optional ISO-8601 end datetime (defaults to +2 hours).",
        },
        location: { type: "string", description: "Venue / room / online link label." },
        seats: {
          type: "number",
          description: "Seat capacity (0 = unlimited).",
        },
        presenter: { type: "string", description: "Instructor or speaker name." },
        description: { type: "string", description: "Workshop description." },
        type: {
          type: "string",
          enum: ["WORKSHOP", "COURSE", "EVENT"],
          description: "Activity category (default WORKSHOP).",
        },
        publish: {
          type: "string",
          enum: ["PUBLISHED", "UNLISTED", "DRAFT"],
          description: "Publication visibility (default PUBLISHED).",
        },
        sessionTitle: { type: "string", description: "Optional custom first-session title." },
        whatsappUrl: { type: "string", description: "Optional WhatsApp group URL." },
        telegramUrl: { type: "string", description: "Optional Telegram group URL." },
        generateExternalLink: {
          type: "boolean",
          description: "Generate isolated external registration URL (default true).",
        },
      },
    },
  },
  {
    name: "create_session",
    description: "Add a new lecture or session inside an existing activity/course.",
    inputSchema: {
      type: "object",
      required: ["activityId", "title", "startsAt"],
      properties: {
        activityId: { type: "string", description: "Parent activity ID." },
        title: { type: "string", description: "Session or lecture title." },
        startsAt: { type: "string", description: "ISO-8601 start datetime." },
        endsAt: { type: "string", description: "Optional ISO-8601 end datetime." },
        location: { type: "string", description: "Session location." },
        seats: { type: "number", description: "Seat capacity (0 = unlimited)." },
        presenter: { type: "string", description: "Instructor name." },
        description: { type: "string", description: "Session description." },
        generateExternalLink: {
          type: "boolean",
          description: "Generate isolated external registration URL (default true).",
        },
      },
    },
  },
  {
    name: "register_participants",
    description:
      "Register one or more participants (up to 100) into a session, auto-linking existing student accounts by phone or email and optionally marking attendance.",
    inputSchema: {
      type: "object",
      required: ["sessionId", "participants"],
      properties: {
        sessionId: { type: "string", description: "Target session ID." },
        participants: {
          type: "array",
          description: "List of participants to register.",
          items: {
            type: "object",
            required: ["fullName", "phone"],
            properties: {
              fullName: { type: "string" },
              phone: { type: "string" },
              grade: {
                type: "string",
                description: "FIRST, SECOND, THIRD, FOURTH (or Arabic grade name).",
              },
              section: {
                type: "string",
                description: "IS, COMMERCIAL, TOURISM, LANGS (or Arabic division name).",
              },
              gender: { type: "string", description: "MALE or FEMALE." },
              email: { type: "string" },
              studentCode: { type: "string" },
              markPresent: {
                type: "boolean",
                description: "Also record attendance as present.",
              },
            },
          },
        },
      },
    },
  },
  {
    name: "get_session_participants_by_division",
    description:
      "Return session participants grouped into the 4 academic divisions (IS, Commercial, Tourism, Languages) ready for official activity request PDFs.",
    inputSchema: {
      type: "object",
      required: ["sessionId"],
      properties: {
        sessionId: { type: "string", description: "Session ID." },
        mode: {
          type: "string",
          enum: ["REGISTERED", "ATTENDED"],
          description: "Filter mode (default REGISTERED).",
        },
      },
    },
  },
  {
    name: "update_session_report",
    description:
      "Update official workshop request metadata, post-workshop report text/summary, or mark reportStatus as COMPLETED/DRAFT/PENDING.",
    inputSchema: {
      type: "object",
      required: ["sessionId"],
      properties: {
        sessionId: { type: "string", description: "Session ID." },
        reportStatus: {
          type: "string",
          enum: ["PENDING", "DRAFT", "COMPLETED"],
        },
        requestOverrides: {
          type: "object",
          description: "Optional fields overriding the activity request PDF header/metadata.",
        },
        reportOverrides: {
          type: "object",
          description: "Optional fields overriding the workshop report text/summary/recommendations.",
        },
      },
    },
  },
  {
    name: "get_platform_stats",
    description:
      "Get instant platform metrics: total students, activities, active registrations, and completed sessions still awaiting their workshop report.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "send_push_notification",
    description:
      "Send a free instant push notification to subscribed student phones (Android APK / iPhone PWA / Web).",
    inputSchema: {
      type: "object",
      required: ["title", "body"],
      properties: {
        title: { type: "string", description: "Short notification title." },
        body: { type: "string", description: "Notification body message." },
        url: { type: "string", description: "Optional in-app path to open (default '/activities')." },
      },
    },
  },
] as const;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    result,
  };
}

function rpcError(
  id: string | number | null | undefined,
  code: number,
  message: string
) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message },
  };
}

async function executeTool(
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  switch (name) {
    case "list_workshops":
      return listWorkshopsCore({
        limit: args.limit !== undefined ? Number(args.limit) : 20,
      });

    case "create_workshop_quick":
      return quickCreateWorkshopCore({
        title: String(args.title ?? ""),
        startsAt: String(args.startsAt ?? ""),
        endsAt: args.endsAt ? String(args.endsAt) : null,
        location: args.location ? String(args.location) : null,
        seats: args.seats !== undefined ? Number(args.seats) : 0,
        presenter: args.presenter ? String(args.presenter) : null,
        description: args.description ? String(args.description) : null,
        type:
          args.type === "COURSE" || args.type === "EVENT" || args.type === "WORKSHOP"
            ? args.type
            : "WORKSHOP",
        publish:
          args.publish === "UNLISTED" || args.publish === "DRAFT" || args.publish === "PUBLISHED"
            ? args.publish
            : "PUBLISHED",
        sessionTitle: args.sessionTitle ? String(args.sessionTitle) : null,
        whatsappUrl: args.whatsappUrl ? String(args.whatsappUrl) : null,
        telegramUrl: args.telegramUrl ? String(args.telegramUrl) : null,
        generateExternalLink: args.generateExternalLink !== false,
      });

    case "create_session":
      return createSessionForActivityCore({
        activityId: String(args.activityId ?? ""),
        title: String(args.title ?? ""),
        startsAt: String(args.startsAt ?? ""),
        endsAt: args.endsAt ? String(args.endsAt) : null,
        location: args.location ? String(args.location) : null,
        seats: args.seats !== undefined ? Number(args.seats) : 0,
        presenter: args.presenter ? String(args.presenter) : null,
        description: args.description ? String(args.description) : null,
        generateExternalLink: args.generateExternalLink !== false,
      });

    case "register_participants":
      return registerParticipantsCore({
        sessionId: String(args.sessionId ?? ""),
        participants: Array.isArray(args.participants)
          ? (args.participants as Array<{
              fullName: string;
              phone: string;
              grade?: string;
              section?: string;
              gender?: string;
              email?: string;
              studentCode?: string;
              markPresent?: boolean;
            }>)
          : [],
      });

    case "get_session_participants_by_division": {
      const rawMode = String(args.mode || "REGISTERED").toUpperCase();
      const mode: DocParticipantSource = rawMode === "ATTENDED" ? "ATTENDED" : "REGISTERED";
      return getSessionDivisionsCore(String(args.sessionId ?? ""), mode);
    }

    case "update_session_report":
      return updateSessionDocumentCore({
        sessionId: String(args.sessionId ?? ""),
        reportStatus: args.reportStatus as ReportStatus | undefined,
        requestOverrides: args.requestOverrides as WorkshopRequestOverrides | undefined,
        reportOverrides: args.reportOverrides as WorkshopReportOverrides | undefined,
      });

    case "get_platform_stats":
      return getPlatformStatsCore();

    case "send_push_notification": {
      const { sendPushBroadcast } = await import("@/lib/push/web-push-server");
      return sendPushBroadcast({
        title: String(args.title ?? ""),
        body: String(args.body ?? ""),
        url: args.url ? String(args.url) : "/activities",
      });
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

async function handleRpcMessage(msg: JsonRpcRequest): Promise<unknown | null> {
  const { id, method, params } = msg;
  const isNotification = id === undefined;

  if (!method) {
    return rpcError(id, -32600, "Invalid JSON-RPC request: missing method");
  }

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "ping") {
    return rpcOk(id, {});
  }

  if (method === "initialize") {
    const clientVersion =
      typeof params?.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION;
    return rpcOk(id, {
      protocolVersion: clientVersion || PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: SERVER_INFO,
    });
  }

  if (method === "tools/list") {
    return rpcOk(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const toolArgs =
      params?.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};

    if (!toolName) {
      return rpcError(id, -32602, "Missing tool name");
    }

    try {
      const data = await executeTool(toolName, toolArgs);
      return rpcOk(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify(data, null, 2),
          },
        ],
      });
    } catch (err) {
      return rpcOk(id, {
        isError: true,
        content: [
          {
            type: "text",
            text: err instanceof Error ? err.message : "Tool execution failed",
          },
        ],
      });
    }
  }

  if (isNotification) return null;
  return rpcError(id, -32601, `Method not found: ${method}`);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      name: SERVER_INFO.name,
      version: SERVER_INFO.version,
      protocol: "MCP Streamable HTTP (JSON-RPC 2.0)",
      protocolVersion: PROTOCOL_VERSION,
      endpoint: "/api/mcp",
      auth: "Authorization: Bearer <API_KEY>",
      tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  const auth = await authenticateAutomationRequest(req);
  if (!auth.ok) {
    return NextResponse.json(rpcError(null, -32001, auth.error), {
      status: 401,
      headers: CORS_HEADERS,
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error: invalid JSON"), {
      status: 400,
      headers: CORS_HEADERS,
    });
  }

  if (Array.isArray(body)) {
    const responses = (
      await Promise.all(body.map((item) => handleRpcMessage(item as JsonRpcRequest)))
    ).filter((r) => r !== null);

    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
    }
    return NextResponse.json(responses, { headers: CORS_HEADERS });
  }

  const response = await handleRpcMessage(body as JsonRpcRequest);
  if (response === null) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }
  return NextResponse.json(response, { headers: CORS_HEADERS });
}
