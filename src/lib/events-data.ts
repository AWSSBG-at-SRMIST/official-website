import "server-only";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddbDocClient } from "./dynamodb";

export type EventStatus =
  | "DRAFT"
  | "PUBLISHED"
  | "LIVE"
  | "COMPLETED"
  | "CANCELLED"
  | "ARCHIVED";

export type EventMode = "IN_PERSON" | "ONLINE" | "HYBRID";

export interface RawSbgEvent {
  eventId: string;
  name: string;
  description?: string | null;
  eventType?: string | null;
  customEventType?: string | null;
  date?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  eventMode?: EventMode | null;
  venue?: string | null;
  meetingLink?: string | null;
  meetupLink?: string | null;
  registrationLink?: string | null;
  registrationRequired?: boolean | null;
  registrationDeadline?: string | null;
  banner?: string | null;
  status?: EventStatus | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface EventCardNode {
  id: string;
  title: string;
  dateTime?: string;
  eventUrl?: string;
  linkLabel?: string;
  eventType: string;
  eventMode?: string;
  venue?: string;
  meetingLink?: string;
  description: string;
  status: EventStatus;
  displayPhoto?: {
    highResUrl: string;
  };
}

const PUBLIC_STATUSES = new Set<EventStatus>(["PUBLISHED", "LIVE", "COMPLETED"]);

/**
 * Converts a Google Drive share/view URL into our local `/api/team-photo/[fileId]`
 * proxy path so images render reliably without hitting Drive directly.
 */
function resolveBannerUrl(banner?: string | null): string | undefined {
  if (!banner) return undefined;
  const trimmed = banner.trim();
  if (!trimmed) return undefined;

  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) {
    return `/api/team-photo/${fileMatch[1]}`;
  }

  const idMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    return `/api/team-photo/${idMatch[1]}`;
  }

  return trimmed;
}

function toIstIso(date?: string | null, startTime?: string | null): string | undefined {
  if (!date) return undefined;
  const time = startTime && /^\d{2}:\d{2}$/.test(startTime) ? startTime : "00:00";
  return `${date}T${time}:00+05:30`;
}

function toEventCardNode(item: RawSbgEvent): EventCardNode {
  const bannerUrl = resolveBannerUrl(item.banner);
  const eventType =
    item.eventType === "OTHER" && item.customEventType
      ? item.customEventType
      : (item.eventType ?? "Event");

  const meetupUrl = item.meetupLink?.trim() || undefined;
  const regUrl = item.registrationLink?.trim() || undefined;
  const eventUrl = meetupUrl ?? regUrl;
  const linkLabel = meetupUrl ? "View on Meetup" : regUrl ? "Register" : undefined;
  const isOnlineCapable = item.eventMode === "ONLINE" || item.eventMode === "HYBRID";
  const meetingLink =
    isOnlineCapable && item.status !== "COMPLETED"
      ? item.meetingLink?.trim() || undefined
      : undefined;

  return {
    id: item.eventId,
    title: item.name,
    dateTime: toIstIso(item.date, item.startTime),
    eventUrl,
    linkLabel,
    eventType,
    eventMode: item.eventMode ?? undefined,
    venue: item.venue ?? undefined,
    meetingLink,
    description: item.description ?? "",
    status: (item.status ?? "COMPLETED") as EventStatus,
    displayPhoto: bannerUrl ? { highResUrl: bannerUrl } : undefined,
  };
}

/**
 * Scans the `sbg-events` DynamoDB table for public events (`PUBLISHED`, `LIVE`,
 * `COMPLETED`), sorted newest-first by date.
 * Never throws — returns `[]` on AWS failure so the Events page renders its empty state.
 */
export async function getSbgEvents(): Promise<EventCardNode[]> {
  try {
    const result = await ddbDocClient.send(
      new ScanCommand({
        TableName: "sbg-events",
        FilterExpression: "#st IN (:published, :live, :completed)",
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":published": "PUBLISHED",
          ":live": "LIVE",
          ":completed": "COMPLETED",
        },
      })
    );

    const items = (result.Items ?? []) as RawSbgEvent[];

    return items
      .filter((item) => item.name && item.status && PUBLIC_STATUSES.has(item.status))
      .map(toEventCardNode)
      .sort((a, b) => {
        const ta = a.dateTime ? Date.parse(a.dateTime) : 0;
        const tb = b.dateTime ? Date.parse(b.dateTime) : 0;
        return tb - ta;
      });
  } catch (error) {
    console.error("Failed to fetch events from DynamoDB.", error);
    return [];
  }
}
