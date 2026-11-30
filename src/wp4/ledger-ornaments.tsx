import { Feather, Flower2, KeyRound, Lamp, Leaf, Star } from "lucide-react";
import type { HeraldicMarkId } from "./heraldry";
import { dateLabel } from "./ui";

const heraldicIcons = { blossom: Flower2, leaf: Leaf, feather: Feather, key: KeyRound, star: Star, lantern: Lamp };

export function HeraldicMark({ mark }: { mark: HeraldicMarkId }) {
  const Icon = heraldicIcons[mark];
  return <span className="wp-heraldic-mark" data-mark={mark} aria-hidden="true"><Icon size={19} strokeWidth={1.5}/></span>;
}

export function SloeSprig() {
  return <span className="wp-sloe-sprig" aria-hidden="true"><i/><i/><i/></span>;
}

export function ChronicleDate({ date, className = "" }: { date: string; className?: string }) {
  return <time className={`wp-chronicle-date ${className}`} dateTime={date}>{dateLabel(date)}</time>;
}
