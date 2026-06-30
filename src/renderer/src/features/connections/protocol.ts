import type { Protocol } from "@shared/types";

export interface ProtocolMeta {
  label: string;
  badgeBg: string;
  badgeText: string;
}

export const PROTOCOL_META: Record<Protocol, ProtocolMeta> = {
  rdp: { label: "RDP", badgeBg: "bg-accent/12", badgeText: "text-accent" },
  ssh: { label: "SSH", badgeBg: "bg-ssh/12", badgeText: "text-ssh" },
};

/** Tempo relativo curto em pt-BR (ex.: "há 3 dias", "agora"). */
export function relativeTime(iso?: string): string {
  if (!iso) return "nunca";
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `há ${d} d`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `há ${mo} mês${mo > 1 ? "es" : ""}`;
  return `há ${Math.floor(mo / 12)} a`;
}
