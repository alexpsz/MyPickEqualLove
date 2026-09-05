"use client";

import { useState, type CSSProperties } from "react";

import type { PublicAtlasSiteId } from "../../contracts/identity";
import type { EventListItemViewModel } from "../../features/events/event-presentation";
import {
  getEventsMessages,
  type EventsLocale,
} from "../../i18n/events/messages";
import { SHELL_ROUTES } from "../../i18n/shell/shell-routes";
import { historyMessages } from "../../i18n/events/history-messages";
import type { PublicAtlasProjectionV1 } from "../../contracts/public-atlas-projection";
import { formatEventStatus } from "../../i18n/events/status-messages";

interface EventsDiscoveryProps {
  readonly events: readonly EventListItemViewModel[];
  readonly locale: EventsLocale;
  readonly coverage?: PublicAtlasProjectionV1["catalogCoverage"];
}

export function EventsDiscovery({
  events,
  locale,
  coverage,
}: EventsDiscoveryProps) {
  const messages = getEventsMessages(locale);
  const [siteId, setSiteId] = useState<"all" | PublicAtlasSiteId>("all");
  const copy = historyMessages[locale];
  const [year, setYear] = useState("all");
  const [eventType, setEventType] = useState("all");
  const [query, setQuery] = useState("");
  const [upcoming, setUpcoming] = useState(false);
  const years = [...new Set(events.flatMap((event) => event.years))]
    .sort()
    .reverse();
  const visible = events
    .filter(
      (event) =>
        (siteId === "all" || event.participatingSiteIds.includes(siteId)) &&
        (year === "all" || event.years.includes(year)) &&
        (eventType === "all" || event.eventType === eventType) &&
        (!upcoming || event.hasUpcoming) &&
        `${event.eventName} ${event.venues.join(" ")}`
          .normalize("NFKC")
          .toLowerCase()
          .includes(query.normalize("NFKC").trim().toLowerCase()),
    )
    .sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  const groups = [
    ["all", messages.allGroups],
    ["equal-love", "=LOVE"],
    ["nearly-equal-joy", "≒JOY"],
    ["not-equal-me", "≠ME"],
  ] as const;

  return (
    <div className="atlas-events atlas-events--discovery">
      <header className="atlas-events__hero">
        <h1>{messages.discoveryTitle}</h1>
        <p>{messages.discoveryDescription}</p>
        <p>{copy.note}</p>
      </header>
      {coverage ? (
        <details className="atlas-events__evidence">
          <summary>{copy.coverage}</summary>
          <ul>
            {coverage
              .filter((item) => siteId === "all" || item.siteId === siteId)
              .map((item) => (
                <li key={`${item.siteId}:${item.year}`}>
                  {groups.find(([id]) => id === item.siteId)?.[1]} · {item.year}{" "}
                  ·{" "}
                  {item.status === "partial"
                    ? messages.partial
                    : messages.verified}
                  {" · "}
                  {
                    events.filter(
                      (event) =>
                        event.participatingSiteIds.includes(item.siteId) &&
                        event.years.includes(String(item.year)),
                    ).length
                  }{" "}
                  {messages.events}
                  {item.sourceUrls.map((url, index) => (
                    <span key={url}>
                      {" "}
                      ·{" "}
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {messages.sources} {index + 1}
                      </a>
                    </span>
                  ))}
                </li>
              ))}
          </ul>
        </details>
      ) : null}
      <div
        aria-label={messages.group}
        className="atlas-events__filters"
        role="group"
      >
        {groups.map(([value, label]) => (
          <button
            aria-pressed={siteId === value}
            key={value}
            onClick={() => setSiteId(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="atlas-events__filters atlas-events__filters--wrap"
        role="group"
        aria-label={copy.year}
      >
        {["all", ...years].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={year === value}
            onClick={() => setYear(value)}
          >
            {value === "all" ? `${copy.year}: ${copy.all}` : value}
          </button>
        ))}
      </div>
      <div
        className="atlas-events__filters atlas-events__filters--wrap"
        role="group"
        aria-label={copy.type}
      >
        <button
          type="button"
          aria-pressed={eventType === "all"}
          onClick={() => setEventType("all")}
        >
          {copy.type}: {copy.all}
        </button>
        {Object.entries(copy.types).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={eventType === value}
            onClick={() => setEventType(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="atlas-events__filters atlas-events__filters--search">
        <label>
          {copy.venue}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          type="button"
          aria-pressed={upcoming}
          onClick={() => setUpcoming(!upcoming)}
        >
          {copy.upcoming}
        </button>
        <p role="status">
          {visible.length} / {events.length}
        </p>
      </div>
      {visible.length === 0 ? (
        <p className="atlas-events__empty" role="status">
          {messages.noEvents}
        </p>
      ) : (
        <ol className="atlas-events__list">
          {visible.map((event) => (
            <li key={event.eventId}>
              <article
                className="atlas-events__card"
                style={{ "--event-accent": event.accentColor } as CSSProperties}
              >
                <span aria-hidden="true" className="atlas-events__marker" />
                <div className="atlas-events__card-main">
                  <p className="atlas-events__group">{event.groupName}</p>
                  <h2>{event.eventName}</h2>
                  <p className="atlas-events__meta">
                    <span>
                      <EventDiscoveryIcon name="calendar" />
                      <span>{event.dateRange}</span>
                    </span>
                    <span>
                      <EventDiscoveryIcon name="location" />
                      <span>{event.venues.join(" / ")}</span>
                    </span>
                  </p>
                  <p className="atlas-events__status">
                    {copy.types[event.eventType]} ·{" "}
                    {formatEventStatus(event.statusSummary, locale).label}
                    <br />
                    {formatEventStatus(event.statusSummary, locale).detail}
                  </p>
                </div>
                <div className="atlas-events__links">
                  <a
                    className="atlas-events__primary-link"
                    href={event.detailHref}
                  >
                    {messages.eventDetails}
                  </a>
                  {event.canonicalEventHref ? (
                    <a
                      className="atlas-events__secondary-link"
                      href={event.canonicalEventHref}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <span>{messages.openEventOnMyPick}</span>
                      <EventDiscoveryIcon name="external" />
                    </a>
                  ) : null}
                </div>
                <a
                  aria-label={`${messages.eventDetails}: ${event.eventName}`}
                  className="atlas-events__chevron"
                  href={event.detailHref}
                >
                  <EventDiscoveryIcon name="chevron" />
                </a>
              </article>
            </li>
          ))}
        </ol>
      )}
      <a className="atlas-events__local-event" href={SHELL_ROUTES.localEvent}>
        <span aria-hidden="true" className="atlas-events__local-event-icon">
          <EventDiscoveryIcon name="plus" />
        </span>
        <span className="atlas-events__local-event-copy">
          <span>{messages.localEventPrompt}</span>
          <strong>{messages.createLocalEvent}</strong>
        </span>
        <EventDiscoveryIcon name="chevron" />
      </a>
    </div>
  );
}

type EventDiscoveryIconName =
  | "calendar"
  | "chevron"
  | "external"
  | "location"
  | "plus";

function EventDiscoveryIcon({
  name,
}: {
  readonly name: EventDiscoveryIconName;
}) {
  return (
    <svg
      aria-hidden="true"
      className="atlas-events__icon"
      fill="none"
      viewBox="0 0 24 24"
    >
      {name === "calendar" ? (
        <>
          <rect height="15" rx="2.25" width="17" x="3.5" y="5.5" />
          <path d="M7.5 3.5v4M16.5 3.5v4M3.5 10h17" />
        </>
      ) : null}
      {name === "chevron" ? <path d="m9 6 6 6-6 6" /> : null}
      {name === "external" ? (
        <>
          <path d="M8.25 15.75 16.5 7.5" />
          <path d="M10.25 7.5h6.25v6.25" />
        </>
      ) : null}
      {name === "location" ? (
        <>
          <path d="M19 10c0 5.25-7 10.5-7 10.5S5 15.25 5 10a7 7 0 1 1 14 0Z" />
          <circle cx="12" cy="10" r="2.25" />
        </>
      ) : null}
      {name === "plus" ? <path d="M12 5v14M5 12h14" /> : null}
    </svg>
  );
}
