// Public JSON events — live public events (PUBLISHED, LIVE, COMPLETED) from
// DynamoDB (`sbg-events`), the same events the /events page shows. Exists so
// the chatbot's knowledge-base generator (scripts/generate-knowledge-base.ts)
// can read events without AWS credentials of its own: this runs on the deployed
// server, which already has them.
//
// Only public fields are returned — internal fields like createdBy, updatedBy,
// messageToCR, and non-public statuses (DRAFT, CANCELLED, ARCHIVED) are excluded.

import { getSbgEvents } from "@/lib/events-data";

export const revalidate = 3600; // cache for 1 hour

export async function GET() {
  const events = await getSbgEvents();

  return Response.json(
    {
      events: events.map(
        ({ id, title, dateTime, eventUrl, eventType, eventMode, venue, description, status }) => ({
          id,
          title,
          dateTime,
          eventUrl,
          eventType,
          eventMode,
          venue,
          description,
          status,
        })
      ),
    },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } }
  );
}
