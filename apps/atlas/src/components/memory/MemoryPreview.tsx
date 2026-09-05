"use client";

import { useEffect, useState } from "react";
import {
  layoutMemoryPlan,
  type MemoryDrawPlan,
  type MemoryDrawCommand,
} from "../../share/memory-draw-plan.js";

interface MemoryPreviewProps {
  readonly plan: MemoryDrawPlan;
  readonly className?: string;
  readonly errorMessage?: string;
  readonly loadingMessage?: string;
}

/** The DOM preview receives the same draw plan as Canvas, never Journey data. */
export function MemoryPreview({
  className,
  plan,
  errorMessage = "",
  loadingMessage = "",
}: MemoryPreviewProps) {
  const [layout, setLayout] = useState<{
    plan: MemoryDrawPlan;
    commands: readonly MemoryDrawCommand[] | null;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void document.fonts.ready
      .then(() => {
        if (!active) return;
        const canvas = document.createElement("canvas");
        try {
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas unavailable");
          setLayout({ plan, commands: layoutMemoryPlan(context, plan) });
        } catch {
          setLayout({ plan, commands: null });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      })
      .catch(() => {
        if (active) setLayout({ plan, commands: null });
      });
    return () => {
      active = false;
    };
  }, [plan]);
  const commands = layout?.plan === plan ? layout.commands : [];
  const accessibleText = [
    `ATLAS × ${plan.groupName}`,
    plan.eventName,
    plan.dateLabel,
    plan.date,
    plan.nicknameLine,
    ...plan.sections.flatMap((section) => [section.label, ...section.values]),
    plan.sections.length ? null : plan.noOptionalDetails,
    "ATLAS MEMORY",
  ]
    .filter(Boolean)
    .join(" · ");
  if (commands === null)
    return <p role="alert">{errorMessage || accessibleText}</p>;
  return (
    <article
      className={className}
      data-memory-preview
      data-memory-template={plan.templateId}
      aria-busy={layout?.plan !== plan}
      style={{ aspectRatio: `${plan.width} / ${plan.height}` }}
    >
      {layout?.plan !== plan && loadingMessage ? (
        <p role="status">{loadingMessage}</p>
      ) : null}
      <svg
        viewBox={`0 0 ${plan.width} ${plan.height}`}
        width="100%"
        height="100%"
        role="img"
        aria-label={accessibleText}
        data-memory-layout
      >
        {commands.map((command, index) =>
          command.kind === "rect" ? (
            <rect
              key={index}
              x={command.x}
              y={command.y}
              width={command.width}
              height={command.height}
              fill={command.color}
            />
          ) : (
            <text
              key={index}
              x={command.x}
              y={command.y}
              fill={command.color}
              style={{ font: command.font }}
              dominantBaseline="text-before-edge"
              xmlSpace="preserve"
            >
              {command.text}
            </text>
          ),
        )}
      </svg>
    </article>
  );
}
