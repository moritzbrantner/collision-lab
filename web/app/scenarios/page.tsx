import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LabPage } from "../../components/lab-page";

export const metadata: Metadata = {
  title: "Scenarios",
  description: "Three small games that need collision detection all the time.",
};

const scenarios: { path: string; title: string; text: string; preview: ReactNode }[] = [
  {
    path: "/scenarios/zombie-arena/",
    title: "Zombie Arena",
    text: "Seen from above. Shoot, build walls and watch which boxes each algorithm tests.",
    preview: <ArenaPreview />,
  },
  {
    path: "/scenarios/zombie-arena-3d/",
    title: "Zombie Arena 3D",
    text: "Jump through a 3D arena while the zombies search a path around your walls.",
    preview: <Arena3dPreview />,
  },
  {
    path: "/scenarios/blue-noise-terrain/",
    title: "Blue-noise terrain",
    text: "Walk on uneven ground and see the triangle and the normal under your feet.",
    preview: <TerrainPreview />,
  },
];

export default function ScenariosPage() {
  return (
    <LabPage
      title="Collision detection in small games"
      description="Each game asks several collision questions in every frame and shows the answers."
    >
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {scenarios.map(({ path, title, text, preview }) => (
          <li key={path}>
            <Link
              href={path}
              className="grid h-full content-start overflow-hidden rounded-md border border-border bg-card outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <div className="h-52 overflow-hidden border-b border-border bg-[#09090b]">
                {preview}
              </div>
              <div className="grid gap-1.5 p-4">
                <h2 className="font-semibold">{title}</h2>
                <p className="text-sm leading-6 text-muted-foreground">{text}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </LabPage>
  );
}

function ArenaPreview() {
  return (
    <svg
      viewBox="0 0 720 300"
      className="h-full w-full"
      role="img"
      aria-label="Stylized preview of the Zombie Arena"
    >
      <rect width="720" height="300" fill="#09090b" />
      <g stroke="#27272a" strokeWidth="1" opacity="0.8">
        {Array.from({ length: 13 }, (_, index) => (
          <line key={`v-${index}`} x1={60 + index * 50} x2={60 + index * 50} y1="0" y2="300" />
        ))}
        {Array.from({ length: 6 }, (_, index) => (
          <line key={`h-${index}`} x1="0" x2="720" y1={25 + index * 50} y2={25 + index * 50} />
        ))}
      </g>
      <g fill="#27272a" stroke="#52525b" strokeWidth="2">
        <rect x="86" y="45" width="16" height="115" />
        <rect x="515" y="135" width="16" height="115" />
        <rect x="275" y="48" width="125" height="16" />
      </g>
      <g fill="#92400e" stroke="#f59e0b" strokeWidth="2">
        <rect x="330" y="205" width="30" height="30" />
        <rect x="360" y="205" width="30" height="30" />
        <rect x="390" y="205" width="30" height="30" />
      </g>
      <circle cx="355" cy="135" r="13" fill="#0e7490" stroke="#67e8f9" strokeWidth="3" />
      <path d="M367 133 L405 120" stroke="#a5f3fc" strokeWidth="4" strokeLinecap="round" />
      <g fill="#3f6212" stroke="#84cc16" strokeWidth="2">
        <circle cx="182" cy="210" r="13" />
        <circle cx="220" cy="180" r="13" />
        <circle cx="555" cy="88" r="13" />
        <circle cx="590" cy="118" r="13" />
        <circle cx="465" cy="245" r="13" />
      </g>
      <path d="M405 120 L475 98" stroke="#fde68a" strokeWidth="2" strokeDasharray="7 5" />
      <circle cx="475" cy="98" r="4" fill="#fb7185" />
    </svg>
  );
}

function TerrainPreview() {
  return (
    <svg
      viewBox="0 0 720 300"
      className="h-full w-full"
      role="img"
      aria-label="Triangulated blue-noise terrain preview"
    >
      <rect width="720" height="300" fill="#09090b" />
      <defs>
        <linearGradient id="terrain-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7c8b5d" />
          <stop offset="1" stopColor="#183b38" />
        </linearGradient>
      </defs>
      <path
        d="M0 244 L0 192 L72 160 L144 181 L216 108 L288 139 L360 67 L432 122 L504 91 L576 150 L648 119 L720 162 L720 300 L0 300 Z"
        fill="url(#terrain-fill)"
      />
      <g fill="none" stroke="#94a3b8" strokeWidth="1" opacity="0.45">
        <path d="M0 244 L72 160 L144 181 L216 108 L288 139 L360 67 L432 122 L504 91 L576 150 L648 119 L720 162" />
        <path d="M0 244 L144 181 L288 139 L432 122 L576 150 L720 162" />
        <path d="M72 160 L216 108 L360 67 L504 91 L648 119" />
        <path d="M72 160 L144 300 M216 108 L288 300 M360 67 L432 300 M504 91 L576 300 M648 119 L720 300" />
      </g>
      <g fill="#fbbf24">
        <circle cx="104" cy="176" r="5" />
        <circle cx="235" cy="124" r="5" />
        <circle cx="381" cy="83" r="5" />
        <circle cx="521" cy="105" r="5" />
        <circle cx="634" cy="135" r="5" />
      </g>
      <path
        d="M360 67 L432 122 L360 154 Z"
        fill="#22d3ee"
        fillOpacity="0.5"
        stroke="#67e8f9"
        strokeWidth="3"
      />
      <circle cx="390" cy="67" r="13" fill="#0891b2" stroke="#cffafe" strokeWidth="3" />
    </svg>
  );
}

function Arena3dPreview() {
  return (
    <svg
      viewBox="0 0 720 300"
      className="h-full w-full"
      role="img"
      aria-label="Stylized perspective preview of Zombie Arena 3D"
    >
      <rect width="720" height="300" fill="#09090b" />
      <path
        d="M40 256 L358 75 L690 250 L358 298 Z"
        fill="#18181b"
        stroke="#3f3f46"
        strokeWidth="2"
      />
      <g stroke="#27272a" strokeWidth="1" opacity="0.9">
        <path d="M118 256 L380 104" />
        <path d="M198 275 L420 124" />
        <path d="M285 292 L465 148" />
        <path d="M600 256 L336 104" />
        <path d="M520 277 L295 127" />
        <path d="M438 294 L252 151" />
      </g>
      <g fill="#3f3f46" stroke="#71717a" strokeWidth="2">
        <path d="M205 210 L250 184 L250 120 L205 146 Z" />
        <path d="M250 184 L300 210 L300 146 L250 120 Z" />
        <path d="M452 226 L494 201 L494 135 L452 161 Z" />
        <path d="M494 201 L540 225 L540 160 L494 135 Z" />
      </g>
      <g fill="none" stroke="#22d3ee" strokeWidth="3" strokeDasharray="8 6" opacity="0.85">
        <path d="M150 235 L235 250 L330 215 L393 185" />
        <path d="M590 228 L525 250 L438 238 L393 185" />
      </g>
      <g fill="#4d7c0f" stroke="#84cc16" strokeWidth="2">
        <circle cx="150" cy="230" r="13" />
        <circle cx="590" cy="222" r="13" />
        <circle cx="535" cy="165" r="12" />
      </g>
      <g>
        <circle cx="393" cy="176" r="15" fill="#0e7490" stroke="#67e8f9" strokeWidth="3" />
        <path d="M403 173 L448 154" stroke="#a5f3fc" strokeWidth="5" strokeLinecap="round" />
        <path d="M448 154 L522 122" stroke="#fde68a" strokeWidth="2" strokeDasharray="8 6" />
      </g>
    </svg>
  );
}
